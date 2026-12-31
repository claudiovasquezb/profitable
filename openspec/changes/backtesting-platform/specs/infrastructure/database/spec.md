# Spec Delta

## Purpose

Defines the PostgreSQL schema, migrations, and data access layer for persisting backtest sessions, trade history, and cached market data. Ensures ACID compliance, efficient queries for chart rendering, and session analytics.

## ADDED Requirements

### Requirement: Sessions table with full configuration
The system SHALL store session metadata including symbol, timeframe, date range, initial capital, and timestamps.

#### Scenario: Create session persists all fields
- **WHEN** session created with MYM, 1m, 2024-01-01 to 2024-01-31, $100000
- **THEN** sessions table row has: id, symbol, timeframe, start_date, end_date, initial_capital, created_at, updated_at

#### Scenario: Session ID is UUID
- **WHEN** session created
- **THEN** id is UUID v4, primary key

#### Scenario: Updated timestamp on config change
- **WHEN** session config updated before first trade
- **THEN** updated_at reflects change time

### Requirement: Trades table with complete execution details
The system SHALL store every trade with entry/exit details, P&L, and exit reason.

#### Scenario: Trade record includes all fields
- **WHEN** trade closed
- **THEN** trades table has: id, session_id, entry_time, exit_time, entry_price, exit_price, quantity, side, pnl, order_type, exit_reason, created_at

#### Scenario: Trade linked to session via FK
- **WHEN** trade inserted
- **THEN** session_id references sessions(id) with CASCADE DELETE

#### Scenario: Exit reason enum constrained
- **WHEN** trade closed
- **THEN** exit_reason IN ('TP', 'SL', 'MANUAL', 'SESSION_END')

### Requirement: Market data cache table
The system SHALL cache OHLCV bars with composite key for fast range queries.

#### Scenario: Cache key prevents duplicates
- **WHEN** same symbol/timeframe/timestamp inserted twice
- **THEN** upsert updates existing row (ON CONFLICT DO UPDATE)

#### Scenario: Cache query by range is indexed
- **WHEN** querying bars for symbol/timeframe between dates
- **THEN** index on (symbol, timeframe, timestamp) enables fast range scan

#### Scenario: Cache stores raw provider response
- **WHEN** bar cached
- **THEN** raw_json column stores original Polygon.io response for debugging

### Requirement: Database migrations versioned
The system SHALL use numbered migration files for schema changes.

#### Scenario: Initial migration creates all tables
- **WHEN** migration 001_initial_schema applied
- **THEN** sessions, trades, market_data_cache tables exist with indexes

#### Scenario: Migration rollback supported
- **WHEN** migration rolled back
- **THEN** schema returns to previous state

### Requirement: Repository pattern for data access
The system SHALL provide typed repository functions for all entities.

#### Scenario: SessionRepository CRUD
- **WHEN** calling create/findById/findAll/update
- **THEN** functions return typed Session entities or null

#### Scenario: TradeRepository findBySession
- **WHEN** calling findBySessionId(sessionId)
- **THEN** returns trades ordered by entry_time ASC

#### Scenario: MarketDataCacheRepository range query
- **WHEN** calling findBars(symbol, timeframe, start, end)
- **THEN** returns bars ordered by timestamp ASC

### Requirement: Connection pooling for concurrent access
The system SHALL use connection pool with configurable size.

#### Scenario: Pool handles concurrent requests
- **WHEN** 10 parallel session loads
- **THEN** pool serves all without connection exhaustion

#### Scenario: Pool health check on startup
- **WHEN** application starts
- **THEN** pool validates connection, fails fast if unavailable