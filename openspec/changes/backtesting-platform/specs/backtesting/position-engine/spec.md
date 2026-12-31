# Spec Delta

## Purpose

Simulates order execution and position management for backtesting. Handles single-position logic, order filling (market, limit, stop), P&L calculation (realized and unrealized), and maintains complete trade history per session.

## ADDED Requirements

### Requirement: Execute market orders at next bar open
The system SHALL fill market orders at the open price of the next available bar after order placement.

#### Scenario: Market buy fills at next bar open
- **WHEN** market buy placed at bar index 100 (close 18500)
- **THEN** position opens at bar 101 open price

#### Scenario: Market sell fills at next bar open
- **WHEN** market sell placed with no position
- **THEN** short position opens at next bar open (if shorting allowed) or rejected

#### Scenario: Market order with insufficient capital rejected
- **WHEN** market buy requires more capital than available
- **THEN** order rejected with insufficient funds error

### Requirement: Execute limit orders when price reaches level
The system SHALL fill buy limit orders when low <= limit price, and sell limit orders when high >= limit price.

#### Scenario: Buy limit fills on bar with low <= limit
- **WHEN** buy limit at 18450, next bar low 18440
- **THEN** fills at 18450 (limit price), not at low

#### Scenario: Sell limit fills on bar with high >= limit
- **WHEN** sell limit at 18600, next bar high 18610
- **THEN** fills at 18600 (limit price), not at high

#### Scenario: Limit order expires at session end
- **WHEN** limit order unfilled at session end date
- **THEN** order cancelled, removed from pending

### Requirement: Execute stop orders when price triggers
The system SHALL trigger buy stop when high >= stop price, sell stop when low <= stop price, filling at stop price.

#### Scenario: Buy stop triggers on breakout
- **WHEN** buy stop at 18600, next bar high 18610
- **THEN** fills at 18600 (stop price), becomes market order

#### Scenario: Sell stop triggers on breakdown
- **WHEN** sell stop at 18400, next bar low 18390
- **THEN** fills at 18400 (stop price)

#### Scenario: Stop order fills at stop price, not worse
- **WHEN** stop triggered with gap (open 18650, stop 18600)
- **THEN** fills at 18600 (stop price), not at open

### Requirement: Single position constraint
The system SHALL allow only one open position at a time per session.

#### Scenario: Reject new order with open position
- **WHEN** user places order while long position exists
- **THEN** system rejects with "position already open" error

#### Scenario: Allow new order after position closed
- **WHEN** position closed via TP/SL/manual, then new order placed
- **THEN** system accepts new order

### Requirement: Calculate realized and unrealized P&L
The system SHALL track unrealized P&L on open position (mark-to-market) and realized P&L on closed trades.

#### Scenario: Unrealized P&L updates each bar
- **WHEN** long at 18500, current bar close 18550
- **THEN** unrealized P&L = (18550 - 18500) * quantity * contract_multiplier

#### Scenario: Realized P&L on TP hit
- **WHEN** long at 18500, TP 18600 hit, quantity 2
- **THEN** realized P&L = (18600 - 18500) * 2 * multiplier, added to session total

#### Scenario: Realized P&L on SL hit
- **WHEN** long at 18500, SL 18400 hit, quantity 1
- **THEN** realized P&L = (18400 - 18500) * 1 * multiplier, added to session total

#### Scenario: Realized P&L on manual close
- **WHEN** user manually closes long at 18575
- **THEN** realized P&L = (18575 - 18500) * quantity * multiplier

### Requirement: Maintain trade history per session
The system SHALL record every trade with entry/exit time, price, quantity, P&L, and order type.

#### Scenario: Trade history includes all fields
- **WHEN** trade closed
- **THEN** record has: entry_time, exit_time, entry_price, exit_price, quantity, side, pnl, order_type, exit_reason (TP/SL/Manual)

#### Scenario: Session metrics computed from history
- **WHEN** session has multiple trades
- **THEN** system computes: total_trades, win_rate, avg_win, avg_loss, profit_factor, max_drawdown, net_pnl

### Requirement: TP/SL automatic execution
The system SHALL automatically close position when price reaches Take Profit or Stop Loss level.

#### Scenario: TP hit closes position at TP price
- **WHEN** long at 18500, TP 18600, bar high 18605
- **THEN** position closes at 18600, realized P&L recorded

#### Scenario: SL hit closes position at SL price
- **WHEN** long at 18500, SL 18400, bar low 18395
- **THEN** position closes at 18400, realized P&L recorded

#### Scenario: Both TP and SL hit same bar (TP priority)
- **WHEN** long at 18500, TP 18600, SL 18400, bar range 18390-18610
- **THEN** TP executes first (favorable to trader), position closes at 18600