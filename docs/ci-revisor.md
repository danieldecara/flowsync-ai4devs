# El revisor de CI: qué falta para que funcione y qué cuesta

El trabajo vive en [`.github/workflows/revisor.yml`](../.github/workflows/revisor.yml) y lanza la
acción oficial [`anthropics/claude-code-action@v1`](https://github.com/anthropics/claude-code-action)
sobre cada pull request. Commitear el fichero **no** lo pone en marcha: faltan dos cosas que solo se
pueden hacer desde fuera del repositorio, y las dos las tiene que hacer alguien con permisos de
administración.

## Pasos manuales pendientes

### 1. Instalar la GitHub App de Claude

La acción publica los comentarios en línea autenticándose como la
[GitHub App de Claude](https://github.com/apps/claude), no con el token del workflow. Sin la App
instalada en el repositorio, el trabajo corre pero no aparece ni un comentario.

Se instala desde el enlace de arriba, o desde una sesión local de Claude Code con
`/install-github-app`, que además crea el secreto y propone el workflow (aquí el workflow ya está
escrito, así que basta con la App y el secreto).

### 2. Guardar la credencial como secreto del repositorio

Hay **dos caminos, y no son intercambiables**. Cada uno tiene su entrada en la acción y su nombre de
secreto, y cruzarlos —una clave de API guardada donde va el token de suscripción, o al revés— falla
en la primera llamada con un error de autenticación que **no dice** que el problema sea ese. Si el
primer run muere autenticando, esto es lo primero que hay que mirar.

**Camino A — suscripción (el que usa el workflow tal y como está commiteado).**

Disponible en los planes Pro, Max, Team y Enterprise. En local, con Claude Code ya autenticado:

```bash
claude setup-token
```

Genera un token de larga duración. Se guarda en el repositorio como secreto
**`CLAUDE_CODE_OAUTH_TOKEN`** (Settings → Secrets and variables → Actions → New repository secret), y
lo consume la entrada **`claude_code_oauth_token`**, que es la que ya está en el workflow. El token
va atado a la suscripción de quien ejecutó el comando: si esa persona deja el equipo o cambia de
plan, el revisor deja de funcionar.

**Camino B — clave de API de la consola.**

Se crea en la [consola de Claude](https://platform.claude.com). Se guarda como secreto
**`ANTHROPIC_API_KEY`** y lo consume la entrada **`anthropic_api_key`**. Para usarlo hay que cambiar
una línea del workflow:

```yaml
# de esto
claude_code_oauth_token: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}
# a esto
anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}
```

Es el camino que conviene si el secreto se va a compartir entre varios repositorios de una
organización, precisamente porque no depende de la suscripción de una persona concreta.

### 3. Comprobar el primer run

Dos cosas que solo se ven ejecutándolo de verdad, y que conviene mirar en el primer pull request:

- Que los hallazgos aparecen **como comentarios en línea** del PR y no solo en el registro. Si están
  en el registro pero no en el PR, casi siempre es la App sin instalar (paso 1) o
  `mcp__github_inline_comment__create_inline_comment` fuera de `--allowedTools`.
- Que el revisor consigue leer `${{ runner.temp }}/cambio.diff`, el fichero con el diff que le
  prepara el paso anterior. Está fuera del directorio del repositorio; si Read no llegara ahí, el
  arreglo es escribirlo dentro del workspace y cambiar la ruta del prompt.

## Cambios propuestos desde un fork

En un repositorio público, **GitHub no entrega los secretos a un pull request que viene de un fork**.
El revisor se quedaría sin credencial y moriría autenticando, así que el trabajo lleva una condición
que lo salta cuando la rama del PR no pertenece a este repositorio:

```yaml
if: github.event.pull_request.head.repo.full_name == github.repository
```

Consecuencia, dicha claramente: **las contribuciones externas no se revisan automáticamente.** El
trabajo aparece como saltado, no como fallido, que es la diferencia entre «esto no aplica» y «esto
está roto». Revisar código de un fork con una credencial de por medio es un problema de seguridad con
trampas propias —`pull_request_target` ejecuta el workflow de la rama base con los secretos
disponibles y es la vía habitual de robarlos—; si algún día hace falta, el camino está en la
[documentación de seguridad de la acción](https://github.com/anthropics/claude-code-action/blob/main/docs/security.md),
no en quitar la condición.

## En qué se va el dinero

Cada ejecución gasta por dos sitios a la vez:

| Concepto | Qué se paga | Dónde se mira |
|---|---|---|
| Tokens del modelo | La revisión en sí: leer el diff, abrir ficheros y escribir los comentarios | [Precios de la API](https://claude.com/pricing#api) |
| Minutos de GitHub Actions | El runner encendido mientras dura el trabajo | [Facturación de Actions](https://docs.github.com/en/billing/managing-billing-for-your-products/managing-billing-for-github-actions/about-billing-for-github-actions) |

No hay cifras escritas en este documento a propósito: los precios cambian y una cifra copiada aquí
envejece sin que nadie se entere. El enlace siempre dice la verdad; esta tabla, no.

**Con el camino A (suscripción) no hay factura por tokens**: las ejecuciones consumen los límites de
uso de la suscripción a la que pertenece el token, no crédito de API. Los minutos de Actions se pagan
igual en los dos caminos.

### Qué modelo usa y por qué ese

El workflow fija estos cuatro valores en `claude_args`:

```yaml
--model sonnet
--effort medium
--max-turns 40
--allowedTools "Read,Grep,Glob,mcp__github_inline_comment__create_inline_comment"
```

- **`--model sonnet`** es la gama intermedia, y es la elección económica deliberada: en la tabla de
  precios enlazada arriba, Sonnet cuesta bastante menos por millón de tokens que Opus. Una revisión
  es sobre todo lectura —abrir ficheros, comparar contra la spec— y en esa clase de trabajo la gama
  intermedia rinde bien. Es además el mismo modelo que ya declara la calibración del revisor en
  [`.claude/agents/adversarial-reviewer.md`](../.claude/agents/adversarial-reviewer.md), así que el
  revisor de CI y el que se lanza en local no son dos revisores distintos.
- **`--effort medium`** baja el esfuerzo de razonamiento por debajo del que trae por defecto. Menos
  tokens de pensamiento por turno, que es la otra mitad del gasto.
- **`--max-turns 40`** es el tope de vueltas del bucle. Es lo que impide que una revisión se
  enrosque abriendo ficheros hasta agotar el reloj. Cada llamada a una herramienta gasta un turno,
  y por eso importa que Read, Grep y Glob estén permitidas: **una herramienta denegada consume el
  turno igual que una concedida**, sin devolver nada.
- **`timeout-minutes: 10`** (en el trabajo, no en `claude_args`) es el tope de reloj, y es el que
  corta de verdad si algo se cuelga.

### Cómo cambiarlo

Todo se cambia en `claude_args`, dentro de `.github/workflows/revisor.yml`:

- **Más profundidad, más caro**: `--model opus`, o subir a `--effort high`. Tiene sentido si los
  hallazgos que importan se están escapando; conviene cambiar **una** cosa cada vez para saber cuál
  fue la que ayudó.
- **Más barato**: `--model haiku`, o bajar a `--effort low`. Con la gama pequeña se nota antes en los
  falsos positivos que en el ahorro.
- **Acotar el gasto máximo**: bajar `--max-turns` recorta el peor caso; bajar `timeout-minutes`
  recorta los minutos de runner. Un límite alcanzado corta la revisión a medias, así que se bajan
  mirando cuánto tarda de verdad un run normal, no a ojo.

Los alias `sonnet`, `opus` y `haiku` apuntan siempre a la versión vigente de cada gama; para clavar
una versión concreta se escribe el identificador completo del modelo. La lista de argumentos que
acepta `claude_args` está en la
[referencia de la CLI](https://code.claude.com/docs/en/cli-reference), y las entradas de la acción en
su [referencia de configuración](https://github.com/anthropics/claude-code-action/blob/main/docs/usage.md#inputs).
