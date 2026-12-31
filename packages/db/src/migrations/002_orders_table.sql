-- Migration 002: Orders table for pending/filled orders
-- Supports market, limit, and stop orders with TP/SL

-- Enable UUID extension (already enabled in 001)
-- CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================
-- Orders table
-- ============================================
CREATE TABLE orders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    trade_id UUID REFERENCES trades(id) ON DELETE SET NULL, -- Linked when filled
    
    -- Order details
    side VARCHAR(10) NOT NULL CHECK (side IN ('buy', 'sell')),
    order_type VARCHAR(20) NOT NULL CHECK (order_type IN ('market', 'limit', 'stop')),
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    price NUMERIC(18, 8), -- For limit/stop orders
    stop_price NUMERIC(18, 8), -- For stop orders (trigger price)
    
    -- TP/SL (linked to this order when filled)
    take_profit NUMERIC(18, 8),
    stop_loss NUMERIC(18, 8),
    
    -- Status tracking
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'filled', 'cancelled', 'rejected', 'expired')),
    filled_price NUMERIC(18, 8),
    filled_quantity INTEGER,
    filled_at TIMESTAMPTZ,
    rejection_reason TEXT,
    
    -- Timestamps
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for querying orders by session
CREATE INDEX idx_orders_session_id ON orders (session_id);

-- Index for finding pending orders (for matching engine)
CREATE INDEX idx_orders_pending ON orders (session_id, status) WHERE status = 'pending';

-- Index for querying by trade_id
CREATE INDEX idx_orders_trade_id ON orders (trade_id);

-- Trigger for updated_at
CREATE TRIGGER update_orders_updated_at
    BEFORE UPDATE ON orders
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- ============================================
-- Migration tracking
-- ============================================
INSERT INTO schema_migrations (version, name, checksum)
VALUES (2, '002_orders_table', 'sha256:pending');