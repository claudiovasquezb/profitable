# Spec Delta

## Purpose

Provides authenticated integration with Massive.com MCP server to access Polygon.io market data. Handles OAuth authentication, request/response transformation, error handling, and rate limiting for reliable data fetching.

## ADDED Requirements

### Requirement: Authenticate with Massive MCP via OAuth
The system SHALL perform OAuth flow to obtain access token for Massive MCP API.

#### Scenario: Initial authentication
- **WHEN** application starts with no stored token
- **THEN** system initiates OAuth flow, stores refresh/access tokens securely

#### Scenario: Token refresh on expiry
- **WHEN** access token expired, refresh token valid
- **THEN** system silently refreshes, retries failed request

#### Scenario: Re-authentication on refresh failure
- **WHEN** refresh token expired or revoked
- **THEN** system triggers full OAuth flow again

### Requirement: Fetch historical aggregates from Polygon.io via MCP
The system SHALL call MCP tools to retrieve OHLCV aggregates for specified symbol, timeframe, and date range.

#### Scenario: Request 1-minute aggregates
- **WHEN** session needs 1m data for MYM 2024-01-01 to 2024-01-31
- **THEN** system calls MCP with correct parameters, returns normalized bars

#### Scenario: Request second-level aggregates (15s, 30s)
- **WHEN** session needs 15s data for MNQ
- **THEN** system requests appropriate multiplier/timespan from Polygon.io

#### Scenario: Handle MCP tool errors
- **WHEN** MCP returns error (symbol not found, invalid range, etc.)
- **THEN** system maps to domain error, surfaces actionable message

### Requirement: Transform Polygon.io response to internal format
The system SHALL convert Polygon.io aggregate response (t, o, h, l, c, v) to internal OHLCV bar structure.

#### Scenario: Normalize timestamp to UTC
- **WHEN** Polygon returns timestamp in milliseconds
- **THEN** system converts to ISO 8601 UTC string

#### Scenario: Handle missing volume data
- **WHEN** response has null volume
- **THEN** system defaults volume to 0, logs warning

#### Scenario: Validate OHLC relationships
- **WHEN** response has high < low or open/close outside high-low
- **THEN** system rejects bar, logs data quality issue

### Requirement: Respect MCP rate limits
The system SHALL implement rate limiting and backoff per MCP server headers.

#### Scenario: Honor rate limit headers
- **WHEN** MCP returns X-RateLimit-Remaining: 0
- **THEN** system queues requests, waits for reset window

#### Scenario: Exponential backoff on 429
- **WHEN** MCP returns HTTP 429
- **THEN** system retries with exponential backoff (1s, 2s, 4s, max 30s)

### Requirement: Support all Polygon.io asset classes via MCP
The system SHALL route requests to correct Polygon.io endpoint based on symbol type (futures, stocks, forex, crypto).

#### Scenario: Futures symbols (MYM, MNQ, ES, NQ)
- **WHEN** symbol matches CME futures pattern
- **THEN** system uses futures aggregates endpoint

#### Scenario: Stock symbols (AAPL, SPY)
- **WHEN** symbol matches stock pattern
- **THEN** system uses stocks aggregates endpoint

#### Scenario: Forex pairs (EURUSD)
- **WHEN** symbol matches forex pattern
- **THEN** system uses forex aggregates endpoint

#### Scenario: Crypto pairs (BTCUSD)
- **WHEN** symbol matches crypto pattern
- **THEN** system uses crypto aggregates endpoint