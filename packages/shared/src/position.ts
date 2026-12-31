/**
 * Position Engine Types - Shared between API and Frontend
 */

export type OrderSide = 'buy' | 'sell';
export type OrderType = 'market' | 'limit' | 'stop';
export type PositionSide = 'long' | 'short';
export type ExitReason = 'TP' | 'SL' | 'MANUAL' | 'SESSION_END';

export interface PositionState {
  sessionId: string;
  isOpen: boolean;
  side: PositionSide | null;
  entryPrice: number | null;
  entryTime: Date | null;
  quantity: number | null;
  takeProfit: number | null;
  stopLoss: number | null;
  currentPrice: number | null;
  unrealizedPnL: number;
  realizedPnL: number;
  totalPnL: number;
  contractMultiplier: number;
}

export interface OrderFillResult {
  filled: boolean;
  fillPrice: number;
  fillTime: Date;
  remainingQuantity: number;
}

export interface TPSSLCheckResult {
  hit: boolean;
  reason: ExitReason | null;
  exitPrice: number | null;
}

export interface BarData {
  timestamp: Date;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

/**
 * Calculate P&L for a position
 * Long: (currentPrice - entryPrice) * quantity * multiplier
 * Short: (entryPrice - currentPrice) * quantity * multiplier
 */
export function calculateUnrealizedPnL(
  side: PositionSide,
  entryPrice: number,
  currentPrice: number,
  quantity: number,
  multiplier: number
): number {
  if (side === 'long') {
    return (currentPrice - entryPrice) * quantity * multiplier;
  } else {
    return (entryPrice - currentPrice) * quantity * multiplier;
  }
}

/**
 * Calculate realized P&L when closing a position
 */
export function calculateRealizedPnL(
  side: PositionSide,
  entryPrice: number,
  exitPrice: number,
  quantity: number,
  multiplier: number
): number {
  if (side === 'long') {
    return (exitPrice - entryPrice) * quantity * multiplier;
  } else {
    return (entryPrice - exitPrice) * quantity * multiplier;
  }
}

/**
 * Check if a limit order should fill on this bar
 * Buy limit: fills when low <= limit price
 * Sell limit: fills when high >= limit price
 */
export function checkLimitFill(
  side: OrderSide,
  limitPrice: number,
  bar: BarData
): OrderFillResult | null {
  if (side === 'buy') {
    if (bar.low <= limitPrice) {
      // Fill at limit price (not at low)
      return { filled: true, fillPrice: limitPrice, fillTime: bar.timestamp, remainingQuantity: 0 };
    }
  } else {
    if (bar.high >= limitPrice) {
      return { filled: true, fillPrice: limitPrice, fillTime: bar.timestamp, remainingQuantity: 0 };
    }
  }
  return null;
}

/**
 * Check if a stop order should trigger on this bar
 * Buy stop: triggers when high >= stop price
 * Sell stop: triggers when low <= stop price
 * Fills at stop price (not at high/low)
 */
export function checkStopTrigger(
  side: OrderSide,
  stopPrice: number,
  bar: BarData
): OrderFillResult | null {
  if (side === 'buy') {
    if (bar.high >= stopPrice) {
      return { filled: true, fillPrice: stopPrice, fillTime: bar.timestamp, remainingQuantity: 0 };
    }
  } else {
    if (bar.low <= stopPrice) {
      return { filled: true, fillPrice: stopPrice, fillTime: bar.timestamp, remainingQuantity: 0 };
    }
  }
  return null;
}

/**
 * Check if TP or SL is hit on this bar
 * For long: TP hit when high >= TP, SL hit when low <= SL
 * For short: TP hit when low <= TP, SL hit when high >= SL
 * Priority: TP before SL if both hit same bar (favorable to trader)
 */
export function checkTPSSL(
  side: PositionSide,
  takeProfit: number | null,
  stopLoss: number | null,
  bar: BarData
): TPSSLCheckResult {
  if (side === 'long') {
    // Check TP first (favorable)
    if (takeProfit !== null && bar.high >= takeProfit) {
      return { hit: true, reason: 'TP', exitPrice: takeProfit };
    }
    // Then SL
    if (stopLoss !== null && bar.low <= stopLoss) {
      return { hit: true, reason: 'SL', exitPrice: stopLoss };
    }
  } else {
    // Short position
    if (takeProfit !== null && bar.low <= takeProfit) {
      return { hit: true, reason: 'TP', exitPrice: takeProfit };
    }
    if (stopLoss !== null && bar.high >= stopLoss) {
      return { hit: true, reason: 'SL', exitPrice: stopLoss };
    }
  }
  return { hit: false, reason: null, exitPrice: null };
}

/**
 * Process a bar through the position engine
 * Returns events that occurred (fills, TP/SL hits)
 */
export interface PositionEvent {
  type: 'fill' | 'tp' | 'sl' | 'manual_close';
  timestamp: Date;
  price: number;
  quantity: number;
  side: PositionSide;
  reason?: ExitReason | null;
}

export interface PositionEngineState {
  position: PositionState;
  pendingOrder: {
    side: OrderSide;
    orderType: OrderType;
    quantity: number;
    price?: number;
    stopPrice?: number;
    takeProfit?: number;
    stopLoss?: number;
  } | null;
  events: PositionEvent[];
}

export function createInitialPositionState(
  sessionId: string,
  contractMultiplier: number
): PositionEngineState {
  return {
    position: {
      sessionId,
      isOpen: false,
      side: null,
      entryPrice: null,
      entryTime: null,
      quantity: null,
      takeProfit: null,
      stopLoss: null,
      currentPrice: null,
      unrealizedPnL: 0,
      realizedPnL: 0,
      totalPnL: 0,
      contractMultiplier,
    },
    pendingOrder: null,
    events: [],
  };
}

/**
 * Process a single bar - check for order fills and TP/SL hits
 */
export function processBar(
  state: PositionEngineState,
  bar: BarData
): PositionEngineState {
  const newState = { ...state, position: { ...state.position }, events: [...state.events] };
  newState.position.currentPrice = bar.close;

  // 1. Check pending order for fill
  if (newState.pendingOrder) {
    const order = newState.pendingOrder;
    let fillResult: OrderFillResult | null = null;

    if (order.orderType === 'market') {
      // Market orders fill at next bar's open (simulated here at open)
      fillResult = { filled: true, fillPrice: bar.open, fillTime: bar.timestamp, remainingQuantity: 0 };
    } else if (order.orderType === 'limit') {
      fillResult = checkLimitFill(order.side, order.price!, bar);
    } else if (order.orderType === 'stop') {
      fillResult = checkStopTrigger(order.side, order.stopPrice!, bar);
    }

    if (fillResult && fillResult.filled) {
      // Order filled - open position
      const positionSide: PositionSide = order.side === 'buy' ? 'long' : 'short';
      
      newState.position.isOpen = true;
      newState.position.side = positionSide;
      newState.position.entryPrice = fillResult.fillPrice;
      newState.position.entryTime = fillResult.fillTime;
      newState.position.quantity = order.quantity;
      newState.position.takeProfit = order.takeProfit ?? null;
      newState.position.stopLoss = order.stopLoss ?? null;
      newState.position.contractMultiplier = state.position.contractMultiplier;

      newState.events.push({
        type: 'fill',
        timestamp: fillResult.fillTime,
        price: fillResult.fillPrice,
        quantity: order.quantity,
        side: positionSide,
      });

      newState.pendingOrder = null;
    }
  }

  // 2. Check TP/SL if position is open
  if (newState.position.isOpen && newState.position.side) {
    // Update unrealized P&L
    newState.position.unrealizedPnL = calculateUnrealizedPnL(
      newState.position.side,
      newState.position.entryPrice!,
      bar.close,
      newState.position.quantity!,
      newState.position.contractMultiplier
    );
    newState.position.totalPnL = newState.position.realizedPnL + newState.position.unrealizedPnL;

    // Check TP/SL
    const tpSlResult = checkTPSSL(
      newState.position.side,
      newState.position.takeProfit,
      newState.position.stopLoss,
      bar
    );

    if (tpSlResult.hit) {
      // Position closed by TP/SL
      const realizedPnL = calculateRealizedPnL(
        newState.position.side,
        newState.position.entryPrice!,
        tpSlResult.exitPrice!,
        newState.position.quantity!,
        newState.position.contractMultiplier
      );

      newState.position.realizedPnL += realizedPnL;
      newState.position.unrealizedPnL = 0;
      newState.position.totalPnL = newState.position.realizedPnL;
      newState.position.isOpen = false;
      newState.position.side = null;
      newState.position.entryPrice = null;
      newState.position.entryTime = null;
      newState.position.quantity = null;
      newState.position.takeProfit = null;
      newState.position.stopLoss = null;

      newState.events.push({
        type: tpSlResult.reason === 'TP' ? 'tp' : 'sl',
        timestamp: bar.timestamp,
        price: tpSlResult.exitPrice!,
        quantity: newState.position.quantity!,
        side: newState.position.side!,
        reason: tpSlResult.reason,
      });
    }
  } else if (!newState.position.isOpen) {
    // No open position - unrealized P&L is 0
    newState.position.unrealizedPnL = 0;
    newState.position.totalPnL = newState.position.realizedPnL;
  }

  return newState;
}

/**
 * Manually close an open position at current price
 */
export function closePositionManually(
  state: PositionEngineState,
  currentPrice: number,
  timestamp: Date
): PositionEngineState {
  const newState = { ...state, position: { ...state.position }, events: [...state.events] };

  if (!newState.position.isOpen || !newState.position.side) {
    return newState; // No position to close
  }

  const realizedPnL = calculateRealizedPnL(
    newState.position.side,
    newState.position.entryPrice!,
    currentPrice,
    newState.position.quantity!,
    newState.position.contractMultiplier
  );

  newState.position.realizedPnL += realizedPnL;
  newState.position.unrealizedPnL = 0;
  newState.position.totalPnL = newState.position.realizedPnL;
  newState.position.isOpen = false;
  newState.position.side = null;
  newState.position.entryPrice = null;
  newState.position.entryTime = null;
  newState.position.quantity = null;
  newState.position.takeProfit = null;
  newState.position.stopLoss = null;

  newState.events.push({
    type: 'manual_close',
    timestamp,
    price: currentPrice,
    quantity: newState.position.quantity!,
    side: newState.position.side!,
    reason: 'MANUAL',
  });

  return newState;
}

/**
 * Place a new pending order
 */
export function placeOrder(
  state: PositionEngineState,
  order: {
    side: OrderSide;
    orderType: OrderType;
    quantity: number;
    price?: number;
    stopPrice?: number;
    takeProfit?: number;
    stopLoss?: number;
  }
): PositionEngineState {
  if (state.pendingOrder) {
    throw new Error('There is already a pending order');
  }
  if (state.position.isOpen) {
    throw new Error('Cannot place order while position is open');
  }

  const newState = { ...state, pendingOrder: { ...order } };
  return newState;
}

/**
 * Cancel pending order
 */
export function cancelPendingOrder(state: PositionEngineState): PositionEngineState {
  if (!state.pendingOrder) {
    throw new Error('No pending order to cancel');
  }
  const newState = { ...state, pendingOrder: null };
  return newState;
}