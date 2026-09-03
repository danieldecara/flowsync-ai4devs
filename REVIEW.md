# Cómo se revisa en FlowSync

Instrucciones para quien revisa un cambio, persona o agente. **El árbitro son los scenarios de
`openspec/specs/`.** La suite no los cubre casi (3 de 124), así que un test en verde no prueba que el
cambio cumpla: hay que leer la spec.

## Qué es un hallazgo grave

Solo estas cinco cosas. Cada una se reporta con el requisito que rompe:

1. **Contradice un scenario.** El código hace algo que un `SHALL` o un `NO SHALL` de
   `openspec/specs/` prohíbe o exige al contrario.
2. **Sale un dato que la spec no autoriza.** Un transformer que expone un campo de más; el precedente
   es el email del responsable en la lista.
3. **El código contradice lo que afirma su propio comentario, el README de la capability o el
   documento OpenAPI.** Uno de los dos miente y hay que decir cuál. Precedente:
   `Task.isOverdueOn()`, cuyo JSDoc declaraba tres condiciones mientras el código comprobaba dos.
4. **Se cae la sesión.** Una ruta del grupo protegido sin `middleware.auth()`, o que deja de exigirla.
5. **Una regla de dominio se reimplementa.** Si ya tiene una única casa —`Task.isOverdueOn()`,
   `TASK_STATUSES`, `toCalendarDay()`—, escribirla otra vez es grave aunque las dos copias coincidan
   hoy. En el frontend, cualquier comparación de fechas propia entra aquí.

## Qué no pasa de sugerencia

Nombres, orden de miembros, redacción de comentarios, títulos de test, y cualquier estructura
alternativa que sea equivalente. También las inconsistencias entre ficheros que ningún scenario
arbitra: que `TasksController.show()` valide antes de buscar y los otros dos al revés es una
sugerencia, no un fallo, porque la spec no fija qué gana entre un `404` y un `422`.

Si para que algo sea «un fallo» habría que cambiar la spec, no es un fallo: es una propuesta de
cambio de spec, y se dice así.

## Tope de sugerencias

**Máximo 5 sugerencias menores por revisión**, las más útiles. El resto no se enumera: se resume
contado por categoría, por ejemplo *«otras 7 menores: 4 de nomenclatura, 2 de comentarios, 1 de orden
de imports»*. Una lista de veinte sugerencias entierra el hallazgo grave que va arriba.

## Dónde no se reporta

- **Código generado**: `backend/.adonisjs/**`, `backend/database/schema.ts`, `docs/api/openapi.json`,
  `frontend/src/components/ui/**` (shadcn) y los `package-lock.json`. Si el generado está mal, el
  hallazgo es sobre su fuente —la migración, el decorador, la ruta—, nunca sobre el fichero generado.
- **Lo que ya vigila otra comprobación**, porque si falla lo dice ella y antes:
  formato (Prettier, y el hook `PostToolUse` del frontend), reglas de lint (`npm run lint`: eslint en
  backend, oxlint en frontend), errores de tipos (`npm run typecheck`, y `npm run build` en frontend),
  y el documento OpenAPI desactualizado (`npm run openapi:check`, que corre en CI en cada PR).
- **Huecos ya documentados como tales** en el README de una capability o en un ADR. El filtro
  `?status=` que acepta cualquier texto ya está anotado: no se vuelve a reportar salvo que el cambio
  lo empeore o lo toque.
- Fuera del cambio, salvo que el cambio lo rompa.

## Citar, no deducir

Para afirmar que algo se comporta de una manera, **cita `archivo:línea` donde lo has leído.** Un
nombre no es evidencia y un comentario tampoco: `isOverdueOn` suena a que contempla el estado `done`,
su JSDoc dice que lo contempla, y `backend/app/models/task.ts:52-56` demuestra que no.

Sin cita, un hallazgo no se publica. Lo que no hayas podido comprobar leyendo el código va aparte,
como sospecha, y se dice qué falta para confirmarla.
