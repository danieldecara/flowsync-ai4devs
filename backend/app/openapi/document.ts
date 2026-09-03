import app from '@adonisjs/core/services/app'

/**
 * El documento OpenAPI, visto como fichero.
 *
 * `@foadonis/openapi` construye el documento en memoria en cada petición y lo
 * sirve por HTTP, así que la única forma de leerlo era tener el servidor
 * arriba. Este módulo es lo que convierte ese documento en un fichero: dice
 * dónde vive el versionado, dónde se deja el regenerado y —lo importante— cómo
 * se serializa.
 *
 * La serialización vive aquí y solo aquí a propósito. `openapi:generate` y
 * `openapi:check` tienen que producir exactamente los mismos bytes para el
 * mismo código; si cada comando decidiera por su cuenta la indentación o el
 * salto final, la comprobación fallaría por diferencias que no son del
 * contrato.
 *
 * Un aviso sobre el documento servido: `@foadonis/openapi` vuelve a cargar las
 * rutas en cada `buildDocument()` y acumula los parámetros de ruta en la
 * metadata de la clase, así que fuera de producción `/api.json` repite el `id`
 * una vez más en cada petición. Aquí no pasa —cada comando construye el
 * documento una sola vez y muere—, de modo que el fichero versionado lleva cada
 * parámetro una vez. Si alguna vez difieren en eso, el bueno es el fichero.
 */

/**
 * Ruta del documento versionado, relativa a la raíz del backend.
 *
 * `app.makePath()` resuelve desde `backend/`, de modo que el `..` sale del
 * backend y aterriza en el `docs/` del monorepo, junto al resto de la
 * documentación del proyecto. El documento describe la API, no el backend como
 * paquete, y por eso no se queda dentro de `backend/`.
 */
export const VERSIONED_DOCUMENT_PATH = '../docs/api/openapi.json'

/**
 * El fichero versionado, en absoluto. Es el que se commitea y el único que
 * `openapi:generate` escribe.
 */
export function versionedDocumentPath(): string {
  return app.makePath(VERSIONED_DOCUMENT_PATH)
}

/**
 * La ubicación temporal donde `openapi:check` deja el documento que acaba de
 * construir. Cuelga de `backend/tmp/`, que está en el `.gitignore`, así que lo
 * regenerado nunca puede colarse en un commit — y como la ruta es fija, queda a
 * mano para abrirlo o pasarle un `diff` cuando la comprobación falla.
 */
export function regeneratedDocumentPath(): string {
  return app.tmpPath('openapi/openapi.json')
}

/**
 * Construye el documento desde el router y los decoradores de los
 * controladores —la misma fuente que alimenta `/api.json`— y lo devuelve ya
 * serializado.
 *
 * Va indentado a dos espacios y con salto de línea final para que el fichero
 * versionado se lea y se revise en un diff como cualquier otro fuente del
 * repositorio, en vez de como una sola línea de miles de caracteres.
 */
export async function buildOpenApiDocument(): Promise<string> {
  const router = await app.container.make('router')

  /**
   * El documento se construye a partir de `router.toJSON()`, y ese listado no
   * existe hasta que las rutas se vuelcan al store. En una petición HTTP eso ya
   * ha pasado al arrancar el servidor; en un comando de ace no, y sin este
   * `commit()` el documento saldría con `paths: {}`. Es idempotente, así que no
   * estorba si alguien ya lo ha llamado.
   */
  router.commit()

  const openapi = await app.container.make('openapi')
  const document = await openapi.buildDocument()

  return `${JSON.stringify(document, null, 2)}\n`
}
