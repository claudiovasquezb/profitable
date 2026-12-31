# Proposal

## Why

Traders need a realistic backtesting environment to validate strategies before risking real capital. Existing solutions are either too simplistic (no visual chart interaction) or too expensive/complex (institutional platforms). This platform provides a TradingView-like experience with historical Polygon.io data via Massive.com MCP, enabling drag-and-drop order placement with TP/SL lines for realistic simulation.

## What Changes

- **New Capability: `backtesting/session-management`** - Create, configure, and persist backtest sessions with asset selection, date range, and initial capital
- **New Capability: `backtesting/market-data`** - Fetch historical OHLCV data from Polygon.io via Massive MCP for multiple timeframes (1s to 1d)
- **New Capability: `backtesting/chart-trading`** - Interactive TradingView Lightweight Charts with drag-and-drop order entry (market, limit, stop) and visual TP/SL lines
- **New Capability: `backtesting/position-engine`** - Single-position simulation engine with P&L calculation, trade history, and session metrics
- **New Capability: `infrastructure/mcp-massive`** - Integration layer for Massive.com MCP providing authenticated access to Polygon.io market data
- **New Capability: `infrastructure/database`** - PostgreSQL schema and data access layer for sessions, trades, and market data caching

## Capabilities

### New Capabilities

- `backtesting/session-management`: Session CRUD, configuration (symbol, timeframe, date range, capital), and listing
- `backtesting/market-data`: Historical data fetching, caching, and timeframe aggregation from Polygon.io via Massive MCP
- `backtesting/chart-trading`: Interactive chart with candlesticks, order entry UI, draggable TP/SL lines, position visualization
- `backtesting/position-engine`: Order execution simulation, position tracking, P&L calculation (realized + unrealized), trade history per session
- `infrastructure/mcp-massive`: MCP client integration, authentication, and data transformation for Massive.com Polygon.io endpoint
- `infrastructure/database`: PostgreSQL schema, migrations, repositories for sessions/trades/market-data

### Modified Capabilities

- None (new project)

## Impact

- **New Dependencies**: `@massive/mcp-client` (or HTTP client for MCP), `lightweight-charts` (TradingView), `pg` (PostgreSQL), `zod` (validation)
- **New Services**: PostgreSQL database, Massive MCP connection (requires API key)
- **Frontend**: React + TypeScript + Vite single-page application
- **Backend**: Node.js + Express/TypeScript API server (or unified full-stack with Next.js)
- **Authentication**: Massive MCP OAuth flow for Polygon.io data access