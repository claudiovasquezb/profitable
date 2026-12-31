# AGENTS.md - Plataforma de Backtesting

## Descripción del proyecto
Plataforma full-stack de backtesting con interacción sobre el gráfico similar a TradingView. Proyecto nuevo (greenfield) en fase de planificación (cambio de OpenSpec: `backtesting-platform`).

## Stack (planificado)
- **Monorepo**: pnpm workspaces + Turbo
- **Frontend**: React 18 + TypeScript + Vite + Tailwind + Zustand + Lightweight Charts v4
- **Backend**: Fastify + TypeScript + pg (SQL puro)
- **Base de datos**: PostgreSQL 16
- **Datos de mercado**: Polygon.io mediante el MCP de Massive.com (HTTP + OAuth)
- **Contenedores**: Docker Compose (desarrollo + producción)

## Comandos principales

```bash
# Levantar el stack de desarrollo (API:3001, Web:5173, PG:5432)
docker compose -f docker/docker-compose.dev.yml up -d

# Ver logs
docker compose -f docker/docker-compose.dev.yml logs -f api
docker compose -f docker/docker-compose.dev.yml logs -f web

# Ejecutar migraciones (automáticas al iniciar la API, o manuales)
docker exec profitable-api pnpm --filter db migrate

# Construir las imágenes de producción
docker compose -f docker/docker-compose.yml build

# Levantar el stack de producción
docker compose -f docker/docker-compose.yml up -d

# Autenticación MCP (necesaria para los datos de mercado)
opencode mcp auth massive

# Flujo de OpenSpec
openspec status --change backtesting-platform
openspec apply --change backtesting-platform  # después de implementar
openspec archive --change backtesting-platform
```

## Estructura del proyecto (planificada)
```
profitable/
├── apps/
│   ├── web/          # Frontend React (Docker: estáticos con nginx)
│   └── api/          # Backend Fastify (Docker: imagen de node)
├── packages/
│   ├── shared/       # Tipos, contratos (MYM, MNQ, ES, NQ, RTY), constantes
│   ├── mcp-client/   # Cliente HTTP del MCP de Massive + renovación automática de OAuth
│   └── db/           # Migraciones + repositorios
├── docker/
│   ├── Dockerfile.api
│   ├── Dockerfile.web
│   ├── docker-compose.yml
│   └── docker-compose.dev.yml
└── openspec/         # Especificaciones, diseño, tareas
```

## Contexto crítico

1. **Autenticación MCP**: el MCP de Massive requiere OAuth. Ejecutar `opencode mcp auth massive` una vez; los tokens se guardan en el volumen del contenedor de la API. Volver a autenticar si expiran.

2. **Restricción de posición única**: el motor de posiciones permite solo una posición abierta por sesión. Las órdenes nuevas se rechazan mientras exista una posición.

3. **Temporalidades soportadas**: 1s, 5s, 15s, 30s, 1m, 5m, 15m, 30m, 1h, 4h, 1d. Los datos por segundo provienen de Polygon.io.

4. **UX de trading sobre el gráfico**: Lightweight Charts v4 (versión standalone, no un wrapper de React). Arrastrar y soltar las líneas de TP/SL actualiza las órdenes vía API. El estado vive en Zustand; el gráfico es solo vista.

5. **Base de datos**: SQL puro + pg, sin ORM. Migraciones en `packages/db/migrations/`. Tablas: `sessions`, `trades`, `market_data_cache`.

6. **Multiplicadores de contratos**: configuración estática en `packages/shared/src/contracts.ts` (MYM=$0.50, MNQ=$2, ES=$12.50, NQ=$20, RTY=$10 por tick).
   > **PENDIENTE DE VERIFICAR**: estos valores mezclan "por tick" y "por punto". No implementar el cálculo de PnL hasta confirmarlos.

7. **AutoSkills**: después de crear el scaffolding, ejecutar `npx autoskills --dry-run` y luego `npx autoskills -y` para instalar las skills recomendadas.

## Artefactos de OpenSpec
Toda la planificación está en `openspec/changes/backtesting-platform/`:
- `proposal.md` - Por qué / Qué / Capacidades
- `specs/*/spec.md` - 6 capacidades (session-management, market-data, chart-trading, position-engine, mcp-massive, database)
- `design.md` - Decisiones de arquitectura, configuración de Docker, riesgos
- `tasks.md` - 36 tareas de implementación con seguimiento

## Control de versiones (obligatorio)

Toda tarea que modifique archivos del repositorio (funcionalidad, actualización, corrección, refactor, etc.) debe terminar registrada en commits que sigan Conventional Commits. Una tarea no está terminada mientras sus cambios no estén commiteados.

### Antes de empezar
1. Ejecuta `git status`. Si no existe un repositorio, ejecuta `git init` y crea el `.gitignore` antes del primer commit.
2. Si hay cambios que no son tuyos, no los incluyas, modifiques ni descartes; avísame.
3. Si estás en `main`, `master` o `develop`, crea una rama: `<tipo>/<descripcion-corta>` (ej. `feat/motor-posiciones`).

### Durante el trabajo
- Haz un commit por cada cambio lógico completo, no uno gigante al final ni uno por archivo.
- Antes de cada commit, ejecuta los tests, el lint y el build que existan en el proyecto. Si fallan por tu cambio, corrígelo antes de commitear. Si ya fallaban antes, infórmalo.
- Al completar una tarea de `tasks.md`, márcala e incluye esa actualización en el commit.
- Agrega archivos explícitamente; no uses `git add .` ni `git add -A`. Revisa `git diff --staged` antes de commitear.
- Nunca commitees secretos, tokens OAuth, `.env`, credenciales, builds ni dependencias.

### Formato
```
<tipo>(<scope opcional>): <descripción>

<cuerpo opcional: qué cambió y por qué>

<footer opcional>
```

Tipos permitidos:
- `feat`: nueva funcionalidad
- `fix`: corrección de error
- `refactor`: cambio de código sin alterar el comportamiento
- `perf`: mejora de rendimiento
- `test`: pruebas
- `docs`: documentación
- `style`: formato, sin cambios de lógica
- `build`: build o dependencias
- `ci`: integración continua
- `chore`: mantenimiento
- `revert`: reversión de un commit

Scopes sugeridos: `web`, `api`, `shared`, `mcp-client`, `db`, `docker`, `openspec`.

Reglas:
- Descripción en español, en imperativo, con minúscula inicial y sin punto final. La primera línea tiene un máximo de 72 caracteres.
- Si rompe compatibilidad, usa `!` después del tipo o scope y agrega el footer `BREAKING CHANGE: <detalle>`.
- Si no puedes describir el commit en una frase, probablemente debas dividirlo.

Ejemplos:
- `feat(api): agrega motor de posición única`
- `fix(web): corrige arrastre de la línea de stop loss`

### Prohibido sin mi autorización explícita
`git push`, merge, rebase, `commit --amend`, `reset --hard`, `clean`, force push y `--no-verify`.

### Al terminar
Muéstrame los commits creados (hash y mensaje), qué verificaciones ejecutaste y qué quedó pendiente.

## Avance del proyecto en el README (obligatorio)

El `README.md` debe mostrar el porcentaje de avance, calculado desde `openspec/changes/backtesting-platform/tasks.md`. Nunca lo estimes ni lo escribas a mano.

### Configuración inicial (una sola vez)
Crea `scripts/progreso.mjs` (solo Node, sin dependencias) que:
- Cuente las casillas `- [x]` y `- [ ]` de `tasks.md`.
- Calcule `completadas / total`, redondeado hacia abajo.
- Reemplace únicamente el contenido entre `<!-- progreso:inicio -->` y `<!-- progreso:fin -->` del `README.md`. Si el README o los marcadores no existen, créalos.
- Muestre el porcentaje, una barra de 20 caracteres y el conteo. Ejemplo: `█████░░░░░░░░░░░░░░░ 25 % (9/36 tareas)`
- Termine con error, sin modificar el README, si no encuentra `tasks.md` o no hay tareas.

### Al completar una tarea
1. Márcala en `tasks.md` solo si está implementada y verificada.
2. Ejecuta `node scripts/progreso.mjs`.
3. Incluye `tasks.md` y `README.md` en el mismo commit de la tarea.

Si una tarea queda a medias, no la marques. Si agregas o eliminas tareas, avísame, porque cambia el porcentaje.

## Versionado del proyecto (obligatorio)

El proyecto usa SemVer (`MAYOR.MENOR.PARCHE`). La única fuente de verdad es el campo `version` del `package.json` de la raíz. Si no existe, créalo con `0.1.0`. No versiones por separado las apps ni los packages.

### Qué número subir
Según el tipo de Conventional Commit:

| Cambio | Desde 1.0.0 | Mientras sea 0.x.y |
|---|---|---|
| Rompe compatibilidad (`!` o `BREAKING CHANGE`) | MAYOR | MENOR |
| `feat` | MENOR | MENOR |
| `fix`, `perf` | PARCHE | PARCHE |
| `revert` | PARCHE | PARCHE |
| `docs`, `style`, `refactor`, `test`, `build`, `ci`, `chore` | no cambia | no cambia |

Al subir MENOR, PARCHE vuelve a 0. Al subir MAYOR, MENOR y PARCHE vuelven a 0.

### Cómo aplicarlo
- Actualiza `version` en el mismo commit del cambio que la origina, no en un commit aparte.
- Sube la versión una sola vez por commit.
- Agrega una línea en `CHANGELOG.md` bajo la nueva versión, con la fecha y una descripción del cambio.
- No pases a `1.0.0` ni crees tags de Git sin mi autorización.
- Al terminar, indícame la versión anterior y la nueva.


## Pruebas y gestión de bugs (obligatorio)

Ninguna tarea se considera completada sin haberla probado. Que compile no basta.

### Auditoría (cuando te pida "audita la app")
En esta fase detectas y registras. **No corrijas código de la aplicación.**
1. Levanta el stack de desarrollo y revisa los logs de `api`, `web` y la base de datos.
2. Ejecuta tipos, lint, build y todos los tests existentes.
3. Si faltan tests, créalos a partir de las especificaciones de `openspec/`: Vitest para lógica y API, y Playwright para los flujos en el navegador.
4. Prioriza: motor de posiciones y cálculo de PnL, órdenes y TP/SL, datos de mercado, sesiones y luego la interfaz. Revisa también la consola del navegador y las peticiones fallidas.
5. Si algo no se puede probar (por ejemplo, falta la autenticación MCP), repórtalo como "no verificado". Nunca lo des por aprobado.

### Registro de bugs
Agrega cada bug a la sección `## Bugs` de `openspec/changes/backtesting-platform/tasks.md`:

```
- [ ] BUG-001 [crítica|alta|media|baja] Título corto
  - Pasos para reproducir:
  - Resultado esperado:
  - Resultado actual:
  - Evidencia: test, log o mensaje de error
```

- Registra una tarea por causa, no por cada mensaje de error. No dupliques bugs ya registrados.
- Registra solo fallos que hayas reproducido. Las sospechas van en el informe, aparte.
- Si una tarea marcada como completada falla, desmárcala y referencia el bug.
- Actualiza el porcentaje de avance, haz commit y muéstrame un resumen ordenado por severidad.

### Corrección (cuando te pida corregir)
1. Toma un bug a la vez, del más grave al menos grave.
2. Escribe primero un test que falle por ese bug.
3. Corrige la causa y ejecuta toda la suite.
4. Marca el bug solo si los tests pasan y haz un commit `fix:` que incluya su ID.

Nunca borres, omitas ni debilites un test para que pase. Si crees que el test está mal, explícame por qué.