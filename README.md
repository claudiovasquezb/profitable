# Profitable - Backtesting Platform

Plataforma de backtesting con interacción sobre el gráfico estilo TradingView.

## Stack
- **Monorepo**: pnpm + Turbo
- **Frontend**: React 18 + TypeScript + Vite + Tailwind + Zustand + Lightweight Charts v4
- **Backend**: Fastify + TypeScript + pg
- **Database**: PostgreSQL 16
- **Market Data**: Polygon.io via Massive.com MCP
- **Container**: Docker Compose

## Quick Start

```bash
# Install dependencies
pnpm install

# Start development stack
docker compose -f docker/docker-compose.dev.yml up -d

# View logs
docker compose -f docker/docker-compose.dev.yml logs -f
```

## Progress
<!-- progreso:inicio -->
█████████░░░░░░░░░░░ 46 % (15/32 tareas)
<!-- progreso:fin -->