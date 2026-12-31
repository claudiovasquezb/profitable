/**
 * Trades and Metrics routes - Trade history and performance metrics
 */

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { TradeRepository, SessionRepository } from '@profitable/db';

// ============================================
// Zod Schemas
// ============================================

const SessionIdSchema = z.object({
  params: z.object({
    id: z.string().uuid(),
  }),
});

const TradeQuerySchema = z.object({
  params: z.object({
    id: z.string().uuid(),
  }),
  query: z.object({
    page: z.coerce.number().int().positive().default(1),
    pageSize: z.coerce.number().int().positive().max(100).default(50),
  }),
});

// ============================================
// Response Schemas
// ============================================

const TradeResponseSchema = {
  type: 'object',
  properties: {
    id: { type: 'string', format: 'uuid' },
    session_id: { type: 'string', format: 'uuid' },
    entry_time: { type: 'string', format: 'date-time' },
    exit_time: { type: 'string', format: 'date-time', nullable: true },
    entry_price: { type: 'number' },
    exit_price: { type: 'number', nullable: true },
    quantity: { type: 'number' },
    side: { type: 'string', enum: ['long', 'short'] },
    pnl: { type: 'number', nullable: true },
    order_type: { type: 'string', enum: ['market', 'limit', 'stop'] },
    exit_reason: { type: 'string', enum: ['TP', 'SL', 'MANUAL', 'SESSION_END'], nullable: true },
    created_at: { type: 'string', format: 'date-time' },
  },
};

const TradesListResponseSchema = {
  type: 'object',
  properties: {
    trades: { type: 'array', items: TradeResponseSchema },
    total: { type: 'number' },
    page: { type: 'number' },
    pageSize: { type: 'number' },
  },
};

const MetricsResponseSchema = {
  type: 'object',
  properties: {
    session_id: { type: 'string', format: 'uuid' },
    total_trades: { type: 'number' },
    winning_trades: { type: 'number' },
    losing_trades: { type: 'number' },
    breakeven_trades: { type: 'number' },
    win_rate: { type: 'number' },
    gross_profit: { type: 'number' },
    gross_loss: { type: 'number' },
    net_pnl: { type: 'number' },
    profit_factor: { type: 'number' },
    avg_win: { type: 'number' },
    avg_loss: { type: 'number' },
    largest_win: { type: 'number' },
    largest_loss: { type: 'number' },
    max_consecutive_wins: { type: 'number' },
    max_consecutive_losses: { type: 'number' },
    max_drawdown: { type: 'number' },
    max_drawdown_pct: { type: 'number' },
    avg_trade_duration_minutes: { type: 'number' },
    total_commission: { type: 'number' },
    expectancy: { type: 'number' },
    sharpe_ratio: { type: 'number' },
  },
};

// ============================================
// Helper: Calculate metrics from trades
// ============================================

interface ClosedTrade {
  id: string;
  entry_time: Date;
  exit_time: Date;
  entry_price: number;
  exit_price: number;
  quantity: number;
  side: 'long' | 'short';
  pnl: number;
  order_type: 'market' | 'limit' | 'stop';
  exit_reason: 'TP' | 'SL' | 'MANUAL' | 'SESSION_END';
}

function calculateMetrics(trades: ClosedTrade[], initialCapital: number): Record<string, unknown> {
  if (trades.length === 0) {
    return {
      session_id: '',
      total_trades: 0,
      winning_trades: 0,
      losing_trades: 0,
      breakeven_trades: 0,
      win_rate: 0,
      gross_profit: 0,
      gross_loss: 0,
      net_pnl: 0,
      profit_factor: 0,
      avg_win: 0,
      avg_loss: 0,
      largest_win: 0,
      largest_loss: 0,
      max_consecutive_wins: 0,
      max_consecutive_losses: 0,
      max_drawdown: 0,
      max_drawdown_pct: 0,
      avg_trade_duration_minutes: 0,
      total_commission: 0,
      expectancy: 0,
      sharpe_ratio: 0,
    };
  }

  // Separate winning/losing/breakeven trades
  const winning = trades.filter(t => t.pnl > 0);
  const losing = trades.filter(t => t.pnl < 0);
  const breakeven = trades.filter(t => t.pnl === 0);

  const totalTrades = trades.length;
  const winningTrades = winning.length;
  const losingTrades = losing.length;
  const breakevenTrades = breakeven.length;
  const winRate = totalTrades > 0 ? winningTrades / totalTrades : 0;

  const grossProfit = winning.reduce((sum, t) => sum + t.pnl, 0);
  const grossLoss = Math.abs(losing.reduce((sum, t) => sum + t.pnl, 0));
  const netPnl = trades.reduce((sum, t) => sum + t.pnl, 0);
  const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : 0;

  const avgWin = winningTrades > 0 ? grossProfit / winningTrades : 0;
  const avgLoss = losingTrades > 0 ? grossLoss / losingTrades : 0;
  const largestWin = winningTrades > 0 ? Math.max(...winning.map(t => t.pnl)) : 0;
  const largestLoss = losingTrades > 0 ? Math.max(...losing.map(t => Math.abs(t.pnl))) : 0;

  // Consecutive wins/losses
  let maxConsecutiveWins = 0;
  let maxConsecutiveLosses = 0;
  let currentConsecutiveWins = 0;
  let currentConsecutiveLosses = 0;

  for (const trade of trades) {
    if (trade.pnl > 0) {
      currentConsecutiveWins++;
      currentConsecutiveLosses = 0;
      maxConsecutiveWins = Math.max(maxConsecutiveWins, currentConsecutiveWins);
    } else if (trade.pnl < 0) {
      currentConsecutiveLosses++;
      currentConsecutiveWins = 0;
      maxConsecutiveLosses = Math.max(maxConsecutiveLosses, currentConsecutiveLosses);
    } else {
      currentConsecutiveWins = 0;
      currentConsecutiveLosses = 0;
    }
  }

  // Max Drawdown calculation
  // Track equity curve: starting capital + cumulative P&L
  let equity = initialCapital;
  let peakEquity = initialCapital;
  let maxDrawdown = 0;
  let maxDrawdownPct = 0;

  for (const trade of trades) {
    equity += trade.pnl;
    if (equity > peakEquity) {
      peakEquity = equity;
    }
    const drawdown = peakEquity - equity;
    if (drawdown > maxDrawdown) {
      maxDrawdown = drawdown;
      maxDrawdownPct = peakEquity > 0 ? (drawdown / peakEquity) * 100 : 0;
    }
  }

  // Average trade duration
  const totalDurationMs = trades.reduce((sum, t) => 
    sum + (t.exit_time.getTime() - t.entry_time.getTime()), 0
  );
  const avgTradeDurationMinutes = totalDurationMs / totalTrades / 60000;

  // Total commission (assuming $0 for now as per spec)
  const totalCommission = 0;

  // Expectancy = (Win Rate * Avg Win) - (Loss Rate * Avg Loss)
  const lossRate = losingTrades / totalTrades;
  const expectancy = (winRate * avgWin) - (lossRate * avgLoss);

  // Sharpe Ratio (simplified: net P&L / std dev of returns)
  // For simplicity, we'll use a basic approximation
  const returns = trades.map(t => t.pnl / initialCapital);
  const meanReturn = returns.reduce((sum, r) => sum + r, 0) / totalTrades;
  const variance = returns.reduce((sum, r) => sum + Math.pow(r - meanReturn, 2), 0) / totalTrades;
  const stdDev = Math.sqrt(variance);
  const sharpeRatio = stdDev > 0 ? meanReturn / stdDev : 0;

  return {
    session_id: '',
    total_trades: totalTrades,
    winning_trades: winningTrades,
    losing_trades: losingTrades,
    breakeven_trades: breakevenTrades,
    win_rate: Math.round(winRate * 10000) / 10000, // 4 decimal places
    gross_profit: Math.round(grossProfit * 100) / 100,
    gross_loss: Math.round(grossLoss * 100) / 100,
    net_pnl: Math.round(netPnl * 100) / 100,
    profit_factor: profitFactor === Infinity ? 999999 : Math.round(profitFactor * 10000) / 10000,
    avg_win: Math.round(avgWin * 100) / 100,
    avg_loss: Math.round(avgLoss * 100) / 100,
    largest_win: Math.round(largestWin * 100) / 100,
    largest_loss: Math.round(largestLoss * 100) / 100,
    max_consecutive_wins: maxConsecutiveWins,
    max_consecutive_losses: maxConsecutiveLosses,
    max_drawdown: Math.round(maxDrawdown * 100) / 100,
    max_drawdown_pct: Math.round(maxDrawdownPct * 100) / 100,
    avg_trade_duration_minutes: Math.round(avgTradeDurationMinutes * 100) / 100,
    total_commission: totalCommission,
    expectancy: Math.round(expectancy * 100) / 100,
    sharpe_ratio: Math.round(sharpeRatio * 10000) / 10000,
  };
}

// ============================================
// Route handlers
// ============================================

export async function tradesRoutes(fastify: FastifyInstance) {
  const pool = fastify.dbPool;
  const tradeRepo = new TradeRepository(pool);
  const sessionRepo = new SessionRepository(pool);

  // GET /api/sessions/:id/trades - List trades for session (paginated)
  fastify.get<{
    Params: z.infer<typeof TradeQuerySchema>['params'];
    Querystring: z.infer<typeof TradeQuerySchema>['query'];
  }>('/:id/trades', {
    schema: {
      params: TradeQuerySchema.shape.params,
      querystring: TradeQuerySchema.shape.query,
      response: {
        200: TradesListResponseSchema,
        404: { type: 'object', properties: { error: { type: 'string' }, message: { type: 'string' } } },
      },
    },
  }, async (request: FastifyRequest<{
    Params: z.infer<typeof TradeQuerySchema>['params'];
    Querystring: z.infer<typeof TradeQuerySchema>['query'];
  }>, reply: FastifyReply) => {
    const { id } = request.params;
    const { page, pageSize } = request.query;

    // Verify session exists
    const session = await sessionRepo.findById(id);
    if (!session) {
      return reply.code(404).send({
        error: 'Not Found',
        message: `Session ${id} not found`,
      });
    }

    // Get all trades (TradeRepository doesn't have pagination yet, so we do it here)
    const allTrades = await tradeRepo.findBySessionId(id);
    const total = allTrades.length;
    const start = (page - 1) * pageSize;
    const trades = allTrades.slice(start, start + pageSize);

    return {
      trades,
      total,
      page,
      pageSize,
    };
  });

  // GET /api/sessions/:id/metrics - Calculate performance metrics
  fastify.get<{
    Params: z.infer<typeof SessionIdSchema>['params'];
  }>('/:id/metrics', {
    schema: {
      params: SessionIdSchema.shape.params,
      response: {
        200: MetricsResponseSchema,
        404: { type: 'object', properties: { error: { type: 'string' }, message: { type: 'string' } } },
      },
    },
  }, async (request: FastifyRequest<{ Params: z.infer<typeof SessionIdSchema>['params'] }>, reply: FastifyReply) => {
    const { id } = request.params;

    // Verify session exists
    const session = await sessionRepo.findById(id);
    if (!session) {
      return reply.code(404).send({
        error: 'Not Found',
        message: `Session ${id} not found`,
      });
    }

    // Get all closed trades
    const allTrades = await tradeRepo.findBySessionId(id);
    const closedTrades = allTrades.filter(t => t.exit_time !== null && t.pnl !== null) as ClosedTrade[];

    const metrics = calculateMetrics(closedTrades, session.initial_capital);
    metrics.session_id = id;

    return metrics;
  });
}