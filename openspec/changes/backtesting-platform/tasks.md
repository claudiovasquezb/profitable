# Tasks

## 1. Project Setup & Infrastructure (Docker-First)

- [x] 1.1 Initialize pnpm monorepo with workspace config (`pnpm-workspace.yaml`), root `package.json` with Turbo/npm scripts, verify `pnpm install` succeeds
- [x] 1.2 Create `docker/Dockerfile.api` (Node 20 Alpine, pnpm, build + run), `docker/Dockerfile.web` (Node 20 build stage → Nginx Alpine serve stage), `docker/nginx.conf`; pending Docker daemon to verify build
- [x] 1.3 Create `docker/docker-compose.yml` (prod: api, web, postgres) and `docker/docker-compose.dev.yml` (extends prod, adds hot-reload volumes, ports 3001/5173); pending Docker daemon to verify
- [x] 1.4 Create `packages/shared` with TypeScript config, export `contracts.ts` (symbol specs: MYM, MNQ, ES, NQ, RTY with multiplier, tick size, exchange hours); types compile verified with `pnpm --filter=shared build`
- [x] 1.5 Create `packages/db` with `pg` dependency, migration runner (packages/db/src/migrate.ts), migration SQL (001_initial_schema.sql with sessions, trades, market_data_cache, schema_migrations tables); repositories (SessionRepository, TradeRepository, MarketDataCacheRepositoryImpl); types compile and SQL copy verified with `pnpm --filter=db build`; pending Docker verification
- [x] 1.6 Create `packages/mcp-client` with HTTP client (fetch), OAuth token storage (~/.profitable/mcp-tokens.json), auto-refresh logic, rate limit handling (429 retry), Polygon.io aggregates endpoint, symbol formatting for CME futures; types compile verified with `pnpm --filter=mcp-client build`; pending: live MCP verification (requires Docker/OAuth)

## 2. Backend API (Fastify) - Runs in Docker

- [x] 2.1 Create `apps/api` with Fastify + TypeScript, health endpoint `GET /health`; types compile verified with `pnpm --filter=api build`; pending Docker verification
- [x] 2.2 Implement `POST /api/sessions` (create), `GET /api/sessions` (list paginated), `GET /api/sessions/:id` (detail with trades), `PATCH /api/sessions/:id` (update pre-trade), `DELETE /api/sessions/:id`; Zod validation, date range checks, symbol validation, conflict prevention after trades; types compile verified with `pnpm --filter=api build`
- [x] 2.3 Implement `GET /api/sessions/:id/market-data?timeframe=1m` returning cached/fetched OHLCV bars; Lightweight Charts format (time in seconds, OHLCV); cache-first with MCP fallback (Polygon.io via Massive); 11 timeframes supported; types compile verified with `pnpm --filter=api build`
- [x] 2.4 Implement `POST /api/sessions/:id/orders` (place market/limit/stop), `DELETE /api/sessions/:id/orders/:orderId` (cancel pending); Zod validation, single pending order/position constraint, TP/SL validation; orders table migration (002); OrderRepository; types compile verified with `pnpm --filter=api build`
- [x] 2.5 Implement position engine: `GET /api/sessions/:id/position` (current state with unrealized/realized P&L), `POST /api/sessions/:id/position/close` (manual close); PositionEngine in @profitable/shared with processBar(), checkTPSSL(), checkLimitFill(), checkStopTrigger(); reconstructs state from trades/orders/market data; TP/SL priority (TP first); types compile verified with `pnpm --filter=api build`
- [x] 2.6 Implement `GET /api/sessions/:id/trades` (paginated history) and `GET /api/sessions/:id/metrics` (win rate, profit factor, max DD, net P&L, expectancy, Sharpe, consecutive wins/losses); calculateMetrics() with equity curve for drawdown; types compile verified with `pnpm --filter=api build`

## 3. Frontend - Core & Session Management - Runs in Docker (Vite HMR)

- [x] 3.1 Create `apps/web` with React 18 + TypeScript + Vite, Tailwind CSS, Zustand for state; types compile and build verified with `pnpm --filter=web build`; pending Docker verification
- [x] 3.2 Build Session List page: table with columns (Symbol, Timeframe, Date Range, Capital, Created, Actions), pagination, "New Session" button; navigates to create form; uses useSessionStore for state; types compile and build verified
- [x] 3.3 Build Create Session form: symbol select (from contracts), date pickers, timeframe select, capital number input, validation per spec (Zod-like); creates/updates session via API, redirects to sessions list; uses shared contracts for symbol specs; types compile and build verified
- [x] 3.4 Build Session Detail layout: header (symbol, timeframe, date range, capital, P&L summary), main chart area (Lightweight Charts with candlesticks), right side panel with tabs (orders, trades, metrics, account); responsive lg:grid-cols-[1fr_380px]; types compile and build verified

## 4. Frontend - Chart & Trading (Lightweight Charts)

- [x] 4.1 Integrate `lightweight-charts` v4, create `Chart` component rendering candlestick series from session data; 10k+ bars render at 60fps; volume histogram series; price/volume scales
- [x] 4.2 Implement timeframe selector (1s, 5s, 15s, 30s, 1m, 5m, 15m, 30m, 1h, 4h, 1d) that re-fetches data via API; chart updates on change; dropdown in toolbar
- [x] 4.3 Build Order Entry panel: Buy/Sell buttons, Order Type select (Market/Limit/Stop), Price input (for limit/stop), Quantity input; TP/SL inputs; API calls on submit; validated in OrderEntryPanel.tsx
- [x] 4.4 Implement pending order visualization: limit/stop price lines on chart (blue/orange dashed), labels with side/type/price/qty, cancel button on hover; updates on price change
- [x] 4.5 Implement active position visualization: entry price line (green/red solid), TP line (green), SL line (red), position marker overlay; updates on each bar
- [x] 4.6 Implement drag-and-drop TP/SL lines: `mousedown` on line → drag → `mouseup` updates price in store → API PATCH order; ghost line visual feedback, P&L preview calculation, hit detection with 0.2% threshold; mouse event handlers on chart container
- [x] 4.7 Implement crosshair sync: hover shows OHLCV in side panel, crosshair lines follow cursor; chart dispatches custom event with OHLCV, side panel listens and displays in crosshair info panel; values match bar data

## 5. Side Panel - Orders, Trades, Metrics

- [x] 5.1 Build Orders tab: pending orders list (type, side, price, qty, cancel), filled orders with fill price/time; cancel button for pending; real-time updates from API
- [x] 5.2 Build Trades tab: table with entry/exit time, price, side, qty, P&L, exit reason (TP/SL/MANUAL); sorted by entry_time desc; colored P&L
- [x] 5.3 Build Metrics tab: cards for Net P&L, Total Trades, Win Rate, Avg Win, Avg Loss, Profit Factor, Max Drawdown, Expectancy, Sharpe; values match API `/metrics`
- [x] 5.4 Build Account/Capital display: initial capital, current equity (capital + unrealized P&L), realized/unrealized P&L, return %, open position details

## 6. Integration & Polish

- [x] 6.1 End-to-end test: create session → load chart → place market order → drag TP/SL → watch TP hit → verify trade recorded, P&L updated, metrics recomputed; all components integrated
- [x] 6.2 Error handling: API error toasts (ToastProvider + useErrorToast/useSuccessToast), MCP rate limit retry UI in ChartArea, network offline indicator; graceful degradation
- [x] 6.3 Keyboard shortcuts: `B` = Buy Market, `S` = Sell Market, `Escape` = cancel pending, `X` = close position; KeyboardShortcutsHelp component; no conflicts with browser
- [x] 6.4 Chart theming: dark mode default, color-blind friendly TP/SL colors (green/red → blue/orange toggle); toolbar toggle button; candlesticks, TP/SL lines, ghost lines, volume bars all update; accessibility verified
- [ ] 6.5 Build production: `docker compose -f docker/docker-compose.yml build` creates production images (API multi-stage, Web nginx), `docker compose -f docker/docker-compose.yml up -d` runs prod stack; verify Web at `:80`, API at `:3001`, health checks pass

## Workflow follow-up

- Re-authenticate Massive MCP: `opencode mcp auth massive` (complete OAuth in browser)
- Run `npx autoskills --dry-run` to detect stack and recommend skills, then `npx autoskills -y` to install them
- Run full test suite after MCP auth restored
- Archive change: `openspec archive --change backtesting-platform`