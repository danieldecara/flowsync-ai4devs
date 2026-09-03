import { BaseCommand } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, relative } from 'node:path'
import {
  buildOpenApiDocument,
  VERSIONED_DOCUMENT_PATH,
  versionedDocumentPath,
} from '#openapi/document'

/**
 * Escribe el documento OpenAPI en `docs/api/openapi.json`.
 *
 * Este comando es el único que toca el fichero versionado: se ejecuta cuando el
 * contrato cambia —una ruta nueva, un decorador, un esquema— y su diff se
 * commitea junto al cambio que lo provocó. `openapi:check` solo lo lee.
 */
export default class OpenApiGenerate extends BaseCommand {
  static commandName = 'openapi:generate'
  static description = 'Genera el documento OpenAPI y lo escribe en docs/api/openapi.json'

  /**
   * El documento sale del router y de los decoradores de los controladores, así
   * que hace falta la aplicación arrancada: sin los preloads de `adonisrc.ts`
   * no hay rutas registradas y el documento saldría vacío.
   */
  static options: CommandOptions = {
    startApp: true,
  }

  async run() {
    const document = await buildOpenApiDocument()
    const path = versionedDocumentPath()

    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, document, 'utf-8')

    this.logger.success(`Documento OpenAPI escrito en ${VERSIONED_DOCUMENT_PATH}`)
    this.logger.info(
      `${relative(process.cwd(), path)} · ${Buffer.byteLength(document, 'utf-8')} bytes. Commitea el diff junto al cambio que lo provoca.`
    )
  }
}
