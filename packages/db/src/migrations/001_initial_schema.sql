-- Migration 001: Initial schema for backtesting platform
-- Creates sessions, trades, and market_data_cache tables

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================
-- Sessions table
-- ============================================
CREATE TABLE sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    symbol VARCHAR(20) NOT NULL,
    timeframe VARCHAR(10) NOT NULL,
    start_date TIMESTAMPTZ NOT NULL,
    end_date TIMESTAMPTZ NOT NULL,
    initial_capital NUMERIC(18, 2) NOT NULL CHECK (initial_capital > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for listing sessions by creation date (newest first)
CREATE INDEX idx_sessions_created_at ON sessions (created_at DESC);

-- Index for filtering by symbol
CREATE INDEX idx_sessions_symbol ON sessions (symbol);

-- Trigger to auto-update updated_at
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_sessions_updated_at
    BEFORE UPDATE ON sessions
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- ============================================
-- Trades table
-- ============================================
CREATE TABLE trades (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    entry_time TIMESTAMPTZ NOT NULL,
    exit_time TIMESTAMPTZ,
    entry_price NUMERIC(18, 8) NOT NULL,
    exit_price NUMERIC(18, 8),
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    side VARCHAR(10) NOT NULL CHECK (side IN ('long', 'short')),
    pnl NUMERIC(18, 2),
    order_type VARCHAR(20) NOT NULL CHECK (order_type IN ('market', 'limit', 'stop')),
    exit_reason VARCHAR(20) CHECK (exit_reason IN ('TP', 'SL', 'MANUAL', 'SESSION_END')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for querying trades by session (most common query)
CREATE INDEX idx_trades_session_id ON trades (session_id);

-- Index for ordering trades by entry_time
CREATE INDEX idx_trades_session_entry_time ON trades (session_id, entry_time ASC);

-- Index for filtering open trades (exit_time IS NULL)
CREATE INDEX idx_trades_open ON trades (session_id) WHERE exit_time IS NULL;

-- ============================================
-- Market Data Cache table
-- ============================================
CREATE TABLE market_data_cache (
    id BIGSERIAL PRIMARY KEY,
    symbol VARCHAR(20) NOT NULL,
    timeframe VARCHAR(10) NOT NULL,
    timestamp TIMESTAMPTZ NOT NULL,
    open NUMERIC(18, 8) NOT NULL,
    high NUMERIC(18, 8) NOT NULL,
    low NUMERIC(18, 8) NOT NULL,
    close NUMERIC(18, 8) NOT NULL,
    volume BIGINT NOT NULL DEFAULT 0,
    raw_json JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- Composite unique constraint to prevent duplicates
    UNIQUE (symbol, timeframe, timestamp)
);

-- Composite index for range queries (most common: symbol + timeframe + timerange)
CREATE INDEX idx_market_data_cache_range
    ON market_data_cache (symbol, timeframe, timestamp ASC);

-- Index for cache cleanup by age
CREATE INDEX idx_market_data_cache_created_at ON market_data_cache (created_at);

-- ============================================
-- Migration tracking table
-- ============================================
CREATE TABLE schema_migrations (
    version INTEGER PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    checksum VARCHAR(64)
);

-- Insert initial migration record
INSERT INTO schema_migrations (version, name, checksum)
VALUES (1, '001_initial_schema', 'sha256:pending');