# Spec Delta

## Purpose

Fetches, caches, and serves historical market data (OHLCV) from Polygon.io via Massive MCP. Supports multiple timeframes from seconds to daily, with data aggregation and gap handling.

## ADDED Requirements

### Requirement: Fetch historical OHLCV data
The system SHALL retrieve historical candlestick data for a given symbol, timeframe, and date range from the Massive MCP.

#### Scenario: Fetch 1-minute data for session range
- **WHEN** session requests 1m data for MYM from 2024-01-01 to 2024-01-31
- **THEN** system returns array of OHLCV bars with timestamps, open, high, low, close, volume

#### Scenario: Fetch second-level data (15s, 30s)
- **WHEN** session requests 15s data for MNQ from 2024-01-01 09:30 to 2024-01-01 16:00
- **THEN** system returns 15-second bars for the specified range

#### Scenario: Handle data gaps (market closed)
- **WHEN** requested range includes weekends/holidays
- **THEN** system returns only bars for trading hours, no phantom bars

#### Scenario: Rate limit handling
- **WHEN** MCP returns rate limit error
- **THEN** system retries with exponential backoff and surfaces retry status

### Requirement: Cache market data locally
The system SHALL cache fetched data in PostgreSQL to avoid redundant MCP calls and enable fast chart rendering.

#### Scenario: Cache hit on repeat request
- **WHEN** same symbol/timeframe/range requested again
- **THEN** system returns cached data without calling MCP

#### Scenario: Cache miss triggers fetch
- **WHEN** requested range not fully cached
- **THEN** system fetches missing ranges, merges with cache, stores and returns

#### Scenario: Cache invalidation on data correction
- **WHEN** data provider signals corrected bars
- **THEN** system invalidates affected cache entries

### Requirement: Support standard timeframes
The system SHALL support these timeframes: 1s, 5s, 15s, 30s, 1m, 5m, 15m, 30m, 1h, 4h, 1d.

#### Scenario: List available timeframes
- **WHEN** user requests supported timeframes
- **THEN** system returns all 11 standard timeframes

#### Scenario: Reject unsupported timeframe
- **WHEN** user requests 3m timeframe
- **THEN** system rejects with unsupported timeframe error

### Requirement: Aggregate higher timeframes from base data
The system SHALL derive higher timeframes (5m, 15m, 1h, etc.) from 1-minute base data when not directly available from provider.

#### Scenario: Aggregate 5m from 1m bars
- **WHEN** 5m data requested but only 1m cached
- **THEN** system aggregates 5 consecutive 1m bars into 5m OHLCV

#### Scenario: Aggregation respects session boundaries
- **WHEN** aggregating across market open/close
- **THEN** system does not create bars spanning non-trading hours