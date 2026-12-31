# Spec Delta

## Purpose

Provides an interactive TradingView Lightweight Charts implementation for backtesting. Renders candlestick charts with historical data, enables visual order entry (market, limit, stop), and supports drag-and-drop TP/SL line manipulation exactly like TradingView.

## ADDED Requirements

### Requirement: Render candlestick chart with historical data
The system SHALL display a candlestick chart using TradingView Lightweight Charts populated with session's market data.

#### Scenario: Chart loads with session data
- **WHEN** user opens backtest session
- **THEN** chart renders candlesticks for full date range with correct timeframe

#### Scenario: Chart handles large datasets efficiently
- **WHEN** session has 100,000+ bars
- **THEN** chart renders initially visible range and lazy-loads on pan/zoom

#### Scenario: Timeframe change updates chart
- **WHEN** user switches from 1m to 5m timeframe
- **THEN** chart re-renders with aggregated 5m bars

### Requirement: Visual order entry panel
The system SHALL provide an order entry UI with Buy/Sell buttons, order type selector (Market/Limit/Stop), and quantity input.

#### Scenario: Place market order
- **WHEN** user clicks Buy Market with quantity 2
- **THEN** system executes at next bar open, shows position on chart

#### Scenario: Place limit order
- **WHEN** user sets Buy Limit at price 18500, quantity 1
- **THEN** system creates pending order, fills when price reaches level

#### Scenario: Place stop order
- **WHEN** user sets Sell Stop at 18400, quantity 1
- **THEN** system creates pending stop, triggers when price hits level

#### Scenario: Cancel pending order
- **WHEN** user clicks cancel on pending limit/stop order
- **THEN** order removed from chart and order list

### Requirement: Drag-and-drop TP/SL lines on chart
The system SHALL render Take Profit and Stop Loss lines on the chart that users can drag to adjust levels, updating the order in real-time.

#### Scenario: Drag TP line updates target price
- **WHEN** user drags TP line from 18600 to 18650
- **THEN** system updates take profit price, recalculates R:R ratio

#### Scenario: Drag SL line updates stop price
- **WHEN** user drags SL line from 18400 to 18380
- **THEN** system updates stop loss price, recalculates risk amount

#### Scenario: Visual feedback during drag
- **WHEN** user hovers and drags TP/SL line
- **THEN** chart shows ghost line, price label, and P&L preview at new level

#### Scenario: TP/SL lines respect position direction
- **WHEN** long position has TP above entry, SL below entry
- **THEN** dragging TP below entry or SL above entry is prevented

### Requirement: Display active position and P&L on chart
The system SHALL show entry price line, current position marker, unrealized P&L, and TP/SL levels visually on the chart.

#### Scenario: Long position shows entry, TP, SL lines
- **WHEN** long position opened at 18500 with TP 18600, SL 18400
- **THEN** chart shows green entry line, green TP line above, red SL line below

#### Scenario: Unrealized P&L updates on bar close
- **WHEN** new bar closes at 18550 for long position
- **THEN** chart updates unrealized P&L to +$50 per contract

### Requirement: Synchronize chart crosshair with side panel
The system SHALL link chart crosshair/hover to show exact OHLCV values and timestamp in the side panel.

#### Scenario: Hover shows bar details
- **WHEN** user hovers over candle at 2024-01-15 10:30
- **THEN** side panel shows O/H/L/C/V for that bar