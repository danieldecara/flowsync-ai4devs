import { BaseCommand } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, relative } from 'node:path'
import {
  buildOpenApiDocument,
  regeneratedDocumentPath,
  VERSIONED_DOCUMENT_PATH,
  versionedDocumentPath,
} from '#openapi/document'

/**
 * Cuántas diferencias se enseñan antes de resumir el resto. Un renombrado en un
 * esquema compartido puede mover cientos de nodos; la lista completa no ayuda a
 * nadie y el fichero regenerado queda en `tmp/` para quien quiera el diff
 * entero.
 */
const MAX_DIFFERENCES_SHOWN = 20

/**
 * Tope de diferencias que se recogen. Más allá de esto el documento versionado
 * no es que esté desactualizado: es que es otro documento.
 */
const MAX_DIFFERENCES_COLLECTED = 200

type Difference = {
  path: string
  detail: string
}

/**
 * Comprueba que `docs/api/openapi.json` sigue describiendo la API que el código
 * expone hoy.
 *
 * Regenera el documento en una ubicación temporal, lo compara con el versionado
 * y termina con código distinto de cero si no coinciden, diciendo en qué punto
 * del documento está la diferencia.
 *
 * **Solo compara.** No escribe en el fichero versionado ni toca las rutas: si
 * el documento está desactualizado, arreglarlo es ejecutar `openapi:generate` y
 * commitear el diff, y eso es una decisión de quien hace el cambio, no de una
 * comprobación que se ejecuta en CI.
 */
export default class OpenApiCheck extends BaseCommand {
  static commandName = 'openapi:check'
  static description =
    'Comprueba que docs/api/openapi.json coincide con el documento que genera el código'

  /**
   * Igual que `openapi:generate`: sin la aplicación arrancada no hay rutas
   * registradas y la comparación se haría contra un documento vacío.
   */
  static options: CommandOptions = {
    startApp: true,
  }

  async run() {
    const regenerated = await buildOpenApiDocument()
    const regeneratedPath = regeneratedDocumentPath()

    await mkdir(dirname(regeneratedPath), { recursive: true })
    await writeFile(regeneratedPath, regenerated, 'utf-8')

    const versionedPath = versionedDocumentPath()
    const versioned = await readFile(versionedPath, 'utf-8').catch(() => null)

    if (versioned === null) {
      this.#fail([
        `No existe ${VERSIONED_DOCUMENT_PATH}.`,
        `El documento recién construido está en ${this.#shortPath(regeneratedPath)}.`,
        'Ejecuta `npm run openapi:generate` y commitea el fichero.',
      ])
      return
    }

    if (versioned === regenerated) {
      this.logger.success(
        `${VERSIONED_DOCUMENT_PATH} coincide con el documento que genera el código`
      )
      return
    }

    this.#reportDifference(versioned, regenerated, regeneratedPath)
  }

  /**
   * Explica en qué se diferencian los dos documentos.
   *
   * Compara las estructuras, no los textos: lo que le importa a quien lee el
   * fallo es qué operación, qué respuesta o qué esquema ha cambiado, no en qué
   * línea del JSON aparece. El caso en el que las estructuras son iguales
   * existe y no es un falso positivo: significa que el fichero versionado se
   * editó a mano o se guardó con otro formato, y el fichero es el contrato
   * entero, bytes incluidos.
   */
  #reportDifference(versioned: string, regenerated: string, regeneratedPath: string) {
    const lines = [`${VERSIONED_DOCUMENT_PATH} no coincide con el documento que genera el código.`]

    let versionedDocument: unknown
    try {
      versionedDocument = JSON.parse(versioned)
    } catch (error) {
      this.#fail([
        ...lines,
        `Además, no es JSON válido: ${error instanceof Error ? error.message : String(error)}`,
        ...this.#howToFix(regeneratedPath),
      ])
      return
    }

    const differences = diffDocuments(versionedDocument, JSON.parse(regenerated))

    if (differences.length === 0) {
      lines.push(
        'El contenido es el mismo, pero la serialización no: el fichero está guardado con otro formato.'
      )
    } else {
      const shown = differences.slice(0, MAX_DIFFERENCES_SHOWN)
      const rest = differences.length - shown.length

      lines.push(
        differences.length >= MAX_DIFFERENCES_COLLECTED
          ? `Al menos ${differences.length} diferencias (la comparación para de contar aquí):`
          : `${differences.length} ${differences.length === 1 ? 'diferencia' : 'diferencias'}:`
      )
      lines.push(...shown.map(({ path, detail }) => `  ${path}: ${detail}`))

      if (rest > 0) {
        lines.push(`  … y ${rest} más.`)
      }
    }

    this.#fail([...lines, ...this.#howToFix(regeneratedPath)])
  }

  #howToFix(regeneratedPath: string) {
    return [
      `El documento recién construido está en ${this.#shortPath(regeneratedPath)}.`,
      'Si el cambio en la API es intencionado, ejecuta `npm run openapi:generate` y commitea el diff.',
    ]
  }

  /**
   * Deja el comando en rojo y con código de salida distinto de cero, que es lo
   * único que un CI mira.
   */
  #fail(lines: string[]) {
    const [summary, ...rest] = lines

    this.logger.error(summary)
    for (const line of rest) {
      this.logger.info(line)
    }

    this.exitCode = 1
  }

  #shortPath(path: string) {
    return relative(process.cwd(), path)
  }
}

/**
 * Recorre los dos documentos en paralelo y devuelve dónde dejan de parecerse,
 * con la ruta del nodo dentro del documento (`paths./api/v1/tasks.get.responses`).
 *
 * Está escrito desde el punto de vista del fichero versionado: «falta» es lo que
 * el código genera y el fichero no tiene, y «sobra» lo contrario. Así el mensaje
 * de error dice qué le pasa al fichero, que es lo que hay que arreglar.
 */
function diffDocuments(versioned: unknown, regenerated: unknown): Difference[] {
  const differences: Difference[] = []

  const walk = (left: unknown, right: unknown, path: string) => {
    if (differences.length >= MAX_DIFFERENCES_COLLECTED) {
      return
    }

    if (left === right) {
      return
    }

    const bothObjects = isRecord(left) && isRecord(right)
    const bothArrays = Array.isArray(left) && Array.isArray(right)

    if (!bothObjects && !bothArrays) {
      differences.push({
        path,
        detail: `el fichero dice ${describe(left)} y el código genera ${describe(right)}`,
      })
      return
    }

    if (bothArrays) {
      const length = Math.max(left.length, right.length)
      for (let index = 0; index < length; index++) {
        if (index >= left.length) {
          differences.push({ path: `${path}[${index}]`, detail: `falta ${describe(right[index])}` })
        } else if (index >= right.length) {
          differences.push({ path: `${path}[${index}]`, detail: `sobra ${describe(left[index])}` })
        } else {
          walk(left[index], right[index], `${path}[${index}]`)
        }
      }
      return
    }

    const leftRecord = left as Record<string, unknown>
    const rightRecord = right as Record<string, unknown>

    for (const key of new Set([...Object.keys(leftRecord), ...Object.keys(rightRecord)])) {
      const childPath = path === '' ? key : `${path}.${key}`

      if (!(key in leftRecord)) {
        differences.push({ path: childPath, detail: `falta en el fichero versionado` })
      } else if (!(key in rightRecord)) {
        differences.push({ path: childPath, detail: `sobra en el fichero versionado` })
      } else {
        walk(leftRecord[key], rightRecord[key], childPath)
      }
    }
  }

  walk(versioned, regenerated, '')

  return differences
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Resume un valor para caber en una línea. Las descripciones de este documento
 * son párrafos enteros y volcarlas taparía la diferencia en vez de enseñarla.
 */
function describe(value: unknown): string {
  if (value === undefined) {
    return 'nada'
  }

  if (Array.isArray(value)) {
    return `una lista de ${value.length} ${value.length === 1 ? 'elemento' : 'elementos'}`
  }

  if (isRecord(value)) {
    const keys = Object.keys(value)
    return `un objeto con ${keys.length} ${keys.length === 1 ? 'clave' : 'claves'}`
  }

  const serialized = JSON.stringify(value)

  return serialized.length > 80 ? `${serialized.slice(0, 79)}…` : serialized
}
