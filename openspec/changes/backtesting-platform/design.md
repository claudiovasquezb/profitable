# Design

## Context

New project (greenfield). No existing codebase. Building a full-stack backtesting platform with:
- Frontend: React + TypeScript + Vite
- Backend: Node.js + Fastify + TypeScript (API server)
- Database: PostgreSQL 16
- Charts: TradingView Lightweight Charts v4
- Market Data: Polygon.io via Massive.com MCP (HTTP transport, OAuth)
- Package Manager: pnpm (monorepo with workspace)

Project structure:
```
profitable/
├── apps/
│   ├── web/          # React frontend (Docker: nginx static)
│   └── api/          # Fastify backend (Docker: node image)
├── packages/
│   ├── shared/       # Shared types, constants, utilities
│   ├── mcp-client/   # Massive MCP integration
│   └── db/           # Database layer (migrations, repositories)
├── docker/
│   ├── Dockerfile.api
│   ├── Dockerfile.web
│   ├── docker-compose.yml
│   └── docker-compose.dev.yml
└── openspec/         # OpenSpec artifacts (this change)
```

## Goals / Non-Goals

**Goals:**
- Monorepo with clear separation of concerns (apps vs packages)
- Type-safe API contracts shared between frontend/backend via `packages/shared`
- MCP client as isolated package for testability and reuse
- Database migrations versioned, runnable in CI/CD
- Chart trading UX matching TradingView patterns (drag TP/SL, visual orders)
- Single-position simulation engine with accurate P&L

**Non-Goals:**
- Real-time data streaming (v2)
- Multi-position / portfolio mode (v2)
- User authentication/accounts (single-user local tool)
- Strategy automation/backtest runner (manual trading only for MVP)
- Commission/slippage modeling (configurable later)

## Decisions

### 1. Monorepo with pnpm workspaces
**Rationale:** Shared types between frontend/backend, single dependency graph, atomic commits across packages.
**Alternative:** Separate repos - rejected due to type sharing friction and deployment complexity.

### 2. Fastify over Express for API
**Rationale:** Better performance, built-in validation (JSON Schema), TypeScript-first, plugin ecosystem.
**Alternative:** Express - rejected (slower, requires middleware for validation). Next.js API routes - rejected (couples frontend/backend deployment).

### 3. TradingView Lightweight Charts v4 (standalone)
**Rationale:** No React wrapper needed, direct canvas rendering = 60fps with 100k+ bars, official TradingView library.
**Alternative:** `lightweight-charts-react` wrapper - rejected (adds indirection, harder to customize drag interactions).

### 4. Massive MCP via HTTP + OAuth (not stdio)
**Rationale:** Massive MCP exposes HTTP endpoint; stdio would require Node child process management. HTTP fits server architecture.
**Alternative:** stdio transport - rejected (complex process lifecycle, harder to scale).

### 5. PostgreSQL with raw SQL + pg (not ORM)
**Rationale:** Full control over queries for time-series data, migrations as SQL files, no ORM overhead for simple CRUD.
**Alternative:** Prisma/Drizzle - rejected (adds abstraction layer, migration DSL less transparent for time-series indexes).

### 6. Chart state managed in React (not chart internals)
**Rationale:** Order/position state lives in React (Zustand store), chart is pure view. Drag events update store, store drives chart series.
**Alternative:** Chart-managed state - rejected (hard to sync with side panel, persist, test).

### 7. Timezone handling: UTC everywhere, display in user TZ
**Rationale:** Polygon.io returns UTC. Store UTC in DB. Convert to browser TZ only at display layer (chart timeScale, side panel).
**Alternative:** Store in exchange TZ - rejected (DST complexity, futures trade 23h).

### 8. Contract multipliers per symbol (config file)
**Rationale:** MYM=$0.50/tick, MNQ=$2/tick, ES=$12.50/tick. Store in `packages/shared/src/contracts.ts` as lookup table.
**Alternative:** DB table - rejected (static data, no admin UI needed).

### 9. Full Docker Compose for local dev and prod
**Rationale:** Single command (`docker compose up`) spins up API, Web, PostgreSQL with correct networking, volumes, and env vars. Dev override adds hot-reload volumes.
**Alternative:** Manual `pnpm dev` + separate Postgres - rejected (onboarding friction, environment drift).

## Risks / Trade-offs

| Risk | Mitigation |
|------|------------|
| MCP OAuth token expiry during long backtest session | Auto-refresh with retry queue; persist tokens encrypted in local file |
| Large dataset chart performance (100k+ bars) | Lightweight Charts handles this natively; implement virtualized loading if needed |
| Polygon.io rate limits on historical backfill | Cache aggressively in PostgreSQL; respect `X-RateLimit-*` headers; queue requests |
| Drag-and-drop precision on high-DPI screens | Use `devicePixelRatio` for coordinate conversion; test on 4K monitors |
| Timeframe aggregation edge cases (market open/close) | Unit test aggregation with known Polygon sample data; log mismatches |
| Single-position constraint enforcement | Enforce at API + UI level; position engine validates on every order |
| No real-time data yet | Design market-data package with `RealtimeProvider` interface; implement mock for now |

## Migration Plan

1. **Setup**: `docker compose -f docker/docker-compose.dev.yml up -d` (PostgreSQL + API + Web with hot-reload)
2. **Database**: Migrations run automatically on API container start (`packages/db/migrations/`)
3. **MCP Auth**: Run `opencode mcp auth massive` once, tokens stored in API container volume
4. **Dev**: Already running via step 1. Access Web at `http://localhost:5173`, API at `http://localhost:3001`
5. **Build**: `docker compose -f docker/docker-compose.yml build` creates production images
6. **Deploy**: `docker compose -f docker/docker-compose.yml up -d` (prod: nginx for web, node for api)

Rollback: `docker compose down -v` removes volumes. Database migrations are reversible. Frontend is static - redeploy previous image tag.

## Open Questions

1. **Symbol universe**: Start with CME futures (MYM, MNQ, ES, NQ, RTY) or include stocks/forex/crypto from day one? → Start with futures only, expand via config.
2. **Session persistence format**: Export/import as JSON file for sharing? → Defer to v2.
3. **Keyboard shortcuts for trading** (Buy/Sell hotkeys)? → Defer, mouse-only for MVP.
4. **Chart theme customization** (dark/light, color blind)? → Use Lightweight Charts built-in themes, defer custom.