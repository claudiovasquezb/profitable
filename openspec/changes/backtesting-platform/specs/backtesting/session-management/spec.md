# Spec Delta

## Purpose

Manages the lifecycle of backtest sessions including creation, configuration, listing, and persistence. A session defines the trading instrument, time range, initial capital, and holds the resulting trade history.

## ADDED Requirements

### Requirement: Create backtest session
The system SHALL allow users to create a new backtest session by specifying the trading symbol, start date, end date, initial capital, and timeframe.

#### Scenario: Successful session creation
- **WHEN** user provides valid symbol, date range, capital, and timeframe
- **THEN** system creates session with unique ID and returns session details

#### Scenario: Invalid date range rejected
- **WHEN** user provides end date before start date
- **THEN** system rejects creation with validation error

#### Scenario: Invalid symbol rejected
- **WHEN** user provides symbol not supported by data provider
- **THEN** system rejects creation with validation error

#### Scenario: Invalid capital rejected
- **WHEN** user provides initial capital less than or equal to zero
- **THEN** system rejects creation with validation error

### Requirement: List backtest sessions
The system SHALL provide a paginated list of all backtest sessions sorted by creation date (newest first).

#### Scenario: List sessions with pagination
- **WHEN** user requests session list with page and page size
- **THEN** system returns sessions for that page with total count

#### Scenario: Empty list for new user
- **WHEN** user has no sessions
- **THEN** system returns empty list with total count zero

### Requirement: Get session details
The system SHALL return full session details including configuration and trade history.

#### Scenario: Get existing session
- **WHEN** user requests session by valid ID
- **THEN** system returns session with all trades and current P&L

#### Scenario: Session not found
- **WHEN** user requests session by invalid ID
- **THEN** system returns not found error

### Requirement: Update session configuration
The system SHALL allow updating session configuration before any trades are placed.

#### Scenario: Update before first trade
- **WHEN** user updates session config with no trades placed
- **THEN** system applies changes and returns updated session

#### Scenario: Reject update after trades placed
- **WHEN** user attempts to update config after trades exist
- **THEN** system rejects with conflict error