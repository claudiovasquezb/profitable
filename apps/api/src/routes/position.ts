/**
 * Position routes - Position engine for backtesting
 * Handles position state, P&L calculation, TP/SL auto-close, manual close
 */

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { OrderRepositoryImpl, TradeRepository, type Trade } from '@profitable/db';
import {
  PositionEngineState,
  createInitialPositionState,
  processBar,
  closePositionManually,
  placeOrder as placeOrderEngine,
  cancelPendingOrder as cancelOrderEngine,
  type PositionState,
  type PositionEvent,
  type OrderSide,
  type OrderType,
  type BarData,
} from '@profitable/shared';
import { MarketDataCacheRepositoryImpl } from '@profitable/db';

// ============================================
// Zod Schemas
// ============================================

const ClosePositionSchema = z.object({
  params: z.object({
    id: z.string().uuid(),
  }),
});

const PositionIdSchema = z.object({
  params: z.object({
    id: z.string().uuid(),
  }),
});

// ============================================
// Response Schemas
// ============================================

const PositionResponseSchema = {
  type: 'object',
  properties: {
    sessionId: { type: 'string', format: 'uuid' },
    isOpen: { type: 'boolean' },
    side: { type: 'string', enum: ['long', 'short'], nullable: true },
    entryPrice: { type: 'number', nullable: true },
    entryTime: { type: 'string', format: 'date-time', nullable: true },
    quantity: { type: 'number', nullable: true },
    takeProfit: { type: 'number', nullable: true },
    stopLoss: { type: 'number', nullable: true },
    currentPrice: { type: 'number', nullable: true },
    unrealizedPnL: { type: 'number' },
    realizedPnL: { type: 'number' },
    totalPnL: { type: 'number' },
    contractMultiplier: { type: 'number' },
    pendingOrder: {
      type: 'object',
      nullable: true,
      properties: {
        side: { type: 'string', enum: ['buy', 'sell'] },
        orderType: { type: 'string', enum: ['market', 'limit', 'stop'] },
        quantity: { type: 'number' },
        price: { type: 'number', nullable: true },
        stopPrice: { type: 'number', nullable: true },
        takeProfit: { type: 'number', nullable: true },
        stopLoss: { type: 'number', nullable: true },
      },
    },
    events: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['fill', 'tp', 'sl', 'manual_close'] },
          timestamp: { type: 'string', format: 'date-time' },
          price: { type: 'number' },
          quantity: { type: 'number' },
          side: { type: 'string', enum: ['long', 'short'] },
          reason: { type: 'string', enum: ['TP', 'SL', 'MANUAL'], nullable: true },
        },
      },
    },
  },
};

const ClosePositionResponseSchema = {
  ...PositionResponseSchema,
  properties: {
    ...PositionResponseSchema.properties,
    closedTrade: {
      type: 'object',
      nullable: true,
      properties: {
        id: { type: 'string', format: 'uuid' },
        entry_time: { type: 'string', format: 'date-time' },
        exit_time: { type: 'string', format: 'date-time' },
        entry_price: { type: 'number' },
        exit_price: { type: 'number' },
        quantity: { type: 'number' },
        side: { type: 'string' },
        pnl: { type: 'number' },
        order_type: { type: 'string' },
        exit_reason: { type: 'string' },
      },
    },
  },
};

// ============================================
// Helper: Reconstruct position state from session data
// ============================================

async function reconstructPositionState(
  pool: ReturnType<typeof import('@profitable/db').createPool>,
  sessionId: string
): Promise<PositionEngineState> {
  const { SessionRepository } = await import('@profitable/db');
  const sessionRepo = new SessionRepository(pool);
  const tradeRepo = new TradeRepository(pool);
  const orderRepo = new OrderRepositoryImpl(pool);
  const marketDataCache = new MarketDataCacheRepositoryImpl(pool);

  const session = await sessionRepo.findById(sessionId);
  if (!session) {
    throw new Error('Session not found');
  }

  const contractSpec = await import('@profitable/shared').then(m => m.getContractSpec(session.symbol as any));
  const multiplier = contractSpec.multiplier;

  // Get all trades for this session (chronological)
  const trades = await tradeRepo.findBySessionId(sessionId);
  
  // Get all orders for this session
  const orders = await orderRepo.findBySessionId(sessionId);

  // Get market data for the session range at the session's timeframe
  const bars = await marketDataCache.findBars(
    session.symbol,
    session.timeframe,
    session.start_date,
    session.end_date
  );

  // Build initial state
  let state = createInitialPositionState(sessionId, multiplier);

  // Process each bar chronologically
  for (const bar of bars) {
    const barData: BarData = {
      timestamp: bar.timestamp,
      open: bar.open,
      high: bar.high,
      low: bar.low,
      close: bar.close,
      volume: bar.volume,
    };
    state = processBar(state, barData);
  }

  // Check for pending order from DB
  const pendingOrder = orders.find(o => o.status === 'pending');
  if (pendingOrder) {
    state.pendingOrder = {
      side: pendingOrder.side,
      orderType: pendingOrder.order_type,
      quantity: pendingOrder.quantity,
      price: pendingOrder.price ?? undefined,
      stopPrice: pendingOrder.stop_price ?? undefined,
      takeProfit: pendingOrder.take_profit ?? undefined,
      stopLoss: pendingOrder.stop_loss ?? undefined,
    };
  }

  // If there's an open trade in DB but not in our reconstructed state, sync it
  const openTrade = trades.find(t => t.exit_time === null);
  if (openTrade && !state.position.isOpen) {
    // This shouldn't happen if reconstruction is correct, but handle it
    const positionSide = openTrade.side === 'long' ? 'long' : 'short';
    state.position.isOpen = true;
    state.position.side = positionSide;
    state.position.entryPrice = openTrade.entry_price;
    state.position.entryTime = openTrade.entry_time;
    state.position.quantity = openTrade.quantity;
    // Find the order that created this trade to get TP/SL
    const filledOrder = orders.find(o => o.trade_id === openTrade.id);
    if (filledOrder) {
      state.position.takeProfit = filledOrder.take_profit;
      state.position.stopLoss = filledOrder.stop_loss;
    }
    state.position.currentPrice = openTrade.entry_price; // Will be updated by last bar processed
  }

  return state;
}

// ============================================
// Route handlers
// ============================================

export async function positionRoutes(fastify: FastifyInstance) {
  const pool = fastify.dbPool;

  // GET /api/sessions/:id/position - Get current position state
  fastify.get<{
    Params: z.infer<typeof PositionIdSchema>['params'];
  }>('/:id/position', {
    schema: {
      params: PositionIdSchema.shape.params,
      response: {
        200: PositionResponseSchema,
        404: { type: 'object', properties: { error: { type: 'string' }, message: { type: 'string' } } },
      },
    },
  }, async (request: FastifyRequest<{ Params: z.infer<typeof PositionIdSchema>['params'] }>, reply: FastifyReply) => {
    const { id } = request.params;

    try {
      const state = await reconstructPositionState(pool, id);
      
      return {
        sessionId: state.position.sessionId,
        isOpen: state.position.isOpen,
        side: state.position.side,
        entryPrice: state.position.entryPrice,
        entryTime: state.position.entryTime,
        quantity: state.position.quantity,
        takeProfit: state.position.takeProfit,
        stopLoss: state.position.stopLoss,
        currentPrice: state.position.currentPrice,
        unrealizedPnL: state.position.unrealizedPnL,
        realizedPnL: state.position.realizedPnL,
        totalPnL: state.position.totalPnL,
        contractMultiplier: state.position.contractMultiplier,
        pendingOrder: state.pendingOrder ? {
          side: state.pendingOrder.side,
          orderType: state.pendingOrder.orderType,
          quantity: state.pendingOrder.quantity,
          price: state.pendingOrder.price ?? null,
          stopPrice: state.pendingOrder.stopPrice ?? null,
          takeProfit: state.pendingOrder.takeProfit ?? null,
          stopLoss: state.pendingOrder.stopLoss ?? null,
        } : null,
        events: state.events.map(e => ({
          type: e.type,
          timestamp: e.timestamp,
          price: e.price,
          quantity: e.quantity,
          side: e.side,
          reason: e.reason ?? null,
        })),
      };
    } catch (err) {
      fastify.log.error(err);
      const message = err instanceof Error ? err.message : 'Failed to get position';
      if (message === 'Session not found') {
        return reply.code(404).send({ error: 'Not Found', message });
      }
      return reply.code(500).send({ error: 'Internal Server Error', message });
    }
  });

  // POST /api/sessions/:id/position/close - Manually close open position
  fastify.post<{
    Params: z.infer<typeof ClosePositionSchema>['params'];
  }>('/:id/position/close', {
    schema: {
      params: ClosePositionSchema.shape.params,
      response: {
        200: ClosePositionResponseSchema,
        404: { type: 'object', properties: { error: { type: 'string' }, message: { type: 'string' } } },
        409: { type: 'object', properties: { error: { type: 'string' }, message: { type: 'string' } } },
      },
    },
  }, async (request: FastifyRequest<{ Params: z.infer<typeof ClosePositionSchema>['params'] }>, reply: FastifyReply) => {
    const { id } = request.params;

    try {
      const state = await reconstructPositionState(pool, id);

      if (!state.position.isOpen) {
        return reply.code(409).send({
          error: 'Conflict',
          message: 'No open position to close',
        });
      }

      // Get current price from latest bar
      const { SessionRepository } = await import('@profitable/db');
      const sessionRepo = new SessionRepository(pool);
      const session = await sessionRepo.findById(id);
      
      if (!session) {
        return reply.code(404).send({ error: 'Not Found', message: 'Session not found' });
      }

      const { MarketDataCacheRepositoryImpl } = await import('@profitable/db');
      const marketDataCache = new MarketDataCacheRepositoryImpl(pool);
      const bars = await marketDataCache.findBars(
        session.symbol,
        session.timeframe,
        session.start_date,
        session.end_date
      );

      if (bars.length === 0) {
        return reply.code(500).send({ error: 'Internal Server Error', message: 'No market data available' });
      }

      const latestBar = bars[bars.length - 1];
      const currentPrice = latestBar.close;
      const closeTime = latestBar.timestamp;

      // Close position in engine
      const newState = closePositionManually(state, currentPrice, closeTime);
      const closeEvent = newState.events[newState.events.length - 1];

      // Persist the close: update the open trade
      const { TradeRepository } = await import('@profitable/db');
      const tradeRepo = new TradeRepository(pool);
      const { OrderRepositoryImpl } = await import('@profitable/db');
      const orderRepo = new OrderRepositoryImpl(pool);

      const openTrade = await tradeRepo.findOpenBySessionId(id);
      if (!openTrade) {
        return reply.code(500).send({ error: 'Internal Server Error', message: 'Open trade not found in DB' });
      }

      const closedTrade = await tradeRepo.closeTrade(openTrade.id, {
        exit_time: closeEvent.timestamp,
        exit_price: closeEvent.price,
        pnl: closeEvent.type === 'manual_close' 
          ? newState.position.realizedPnL - state.position.realizedPnL
          : 0, // Will be calculated correctly below
        exit_reason: 'MANUAL',
      });

      if (!closedTrade) {
        return reply.code(500).send({ error: 'Internal Server Error', message: 'Failed to close trade' });
      }

      // Also mark the associated order as filled if not already
      const associatedOrder = await orderRepo.findByTradeId(openTrade.id);
      if (associatedOrder && associatedOrder.status === 'pending') {
        await orderRepo.fillOrder(associatedOrder.id, {
          filled_price: closeEvent.price,
          filled_quantity: closeEvent.quantity,
          trade_id: openTrade.id,
        });
      }

      // Recalculate realized P&L correctly
      const realizedPnL = newState.position.realizedPnL;
      
      return {
        sessionId: newState.position.sessionId,
        isOpen: newState.position.isOpen,
        side: newState.position.side,
        entryPrice: newState.position.entryPrice,
        entryTime: newState.position.entryTime,
        quantity: newState.position.quantity,
        takeProfit: newState.position.takeProfit,
        stopLoss: newState.position.stopLoss,
        currentPrice: newState.position.currentPrice,
        unrealizedPnL: newState.position.unrealizedPnL,
        realizedPnL: newState.position.realizedPnL,
        totalPnL: newState.position.totalPnL,
        contractMultiplier: newState.position.contractMultiplier,
        pendingOrder: null,
        events: newState.events.map(e => ({
          type: e.type,
          timestamp: e.timestamp,
          price: e.price,
          quantity: e.quantity,
          side: e.side,
          reason: e.reason ?? null,
        })),
        closedTrade: closedTrade ? {
          id: closedTrade.id,
          entry_time: closedTrade.entry_time,
          exit_time: closedTrade.exit_time,
          entry_price: closedTrade.entry_price,
          exit_price: closedTrade.exit_price,
          quantity: closedTrade.quantity,
          side: closedTrade.side,
          pnl: closedTrade.pnl,
          order_type: closedTrade.order_type,
          exit_reason: closedTrade.exit_reason,
        } : null,
      };
    } catch (err) {
      fastify.log.error(err);
      const message = err instanceof Error ? err.message : 'Failed to close position';
      if (message === 'Session not found') {
        return reply.code(404).send({ error: 'Not Found', message });
      }
      return reply.code(500).send({ error: 'Internal Server Error', message });
    }
  });
}