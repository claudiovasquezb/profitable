/**
 * Market Data routes - OHLCV data for charting
 */

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { MarketDataCacheRepositoryImpl } from '@profitable/db';
import { getContractSpec, type SupportedSymbol, type Timeframe } from '@profitable/shared';
import { createMCPClient, type OHLCVBar } from '@profitable/mcp-client';

// ============================================
// Zod Schemas
// ============================================

const TimeframeSchema = z.enum(['1s', '5s', '15s', '30s', '1m', '5m', '15m', '30m', '1h', '4h', '1d']);
const SymbolSchema = z.enum(['MYM', 'MNQ', 'ES', 'NQ', 'RTY']);

const MarketDataQuerySchema = z.object({
  params: z.object({
    id: z.string().uuid(),
  }),
  query: z.object({
    timeframe: TimeframeSchema.default('1m'),
    from: z.string().datetime({ offset: true }).optional(),
    to: z.string().datetime({ offset: true }).optional(),
  }),
});

// Lightweight Charts expects: { time: number, open: number, high: number, low: number, close: number, volume: number }
// where time is Unix timestamp in seconds
const BarSchema = z.object({
  time: z.number(),
  open: z.number(),
  high: z.number(),
  low: z.number(),
  close: z.number(),
  volume: z.number(),
});

// ============================================
// Helper: Convert DB bar to Lightweight Charts format
// ============================================

interface DBBar {
  timestamp: Date;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

function toLightweightChartBar(bar: DBBar) {
  return {
    time: Math.floor(bar.timestamp.getTime() / 1000), // Unix seconds
    open: bar.open,
    high: bar.high,
    low: bar.low,
    close: bar.close,
    volume: bar.volume,
  };
}

// ============================================
// Route handlers
// ============================================

export async function marketDataRoutes(fastify: FastifyInstance) {
  const pool = fastify.dbPool;
  const marketDataCache = new MarketDataCacheRepositoryImpl(pool);
  const mcpClient = createMCPClient();

  // GET /api/sessions/:id/market-data?timeframe=1m
  fastify.get<{
    Params: z.infer<typeof MarketDataQuerySchema>['params'];
    Querystring: z.infer<typeof MarketDataQuerySchema>['query'];
  }>('/:id/market-data', {
    schema: {
      params: MarketDataQuerySchema.shape.params,
      querystring: MarketDataQuerySchema.shape.query,
      response: {
        200: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              time: { type: 'number' },
              open: { type: 'number' },
              high: { type: 'number' },
              low: { type: 'number' },
              close: { type: 'number' },
              volume: { type: 'number' },
            },
          },
        },
        404: { type: 'object', properties: { error: { type: 'string' }, message: { type: 'string' } } },
      },
    },
  }, async (request: FastifyRequest<{
    Params: z.infer<typeof MarketDataQuerySchema>['params'];
    Querystring: z.infer<typeof MarketDataQuerySchema>['query'];
  }>, reply: FastifyReply) => {
    const { id } = request.params;
    const { timeframe, from, to } = request.query;

    // Get session to know symbol and date range
    const { SessionRepository } = await import('@profitable/db');
    const sessionRepo = new SessionRepository(pool);
    const session = await sessionRepo.findById(id);

    if (!session) {
      return reply.code(404).send({
        error: 'Not Found',
        message: `Session ${id} not found`,
      });
    }

    const symbol = session.symbol as SupportedSymbol;
    const spec = getContractSpec(symbol);

    // Determine date range: use session range if not specified
    const startDate = from ? new Date(from) : session.start_date;
    const endDate = to ? new Date(to) : session.end_date;

    // Validate timeframe is supported
    const supportedTimeframes: Timeframe[] = ['1s', '5s', '15s', '30s', '1m', '5m', '15m', '30m', '1h', '4h', '1d'];
    if (!supportedTimeframes.includes(timeframe)) {
      return reply.code(400).send({
        error: 'Bad Request',
        message: `Unsupported timeframe: ${timeframe}. Supported: ${supportedTimeframes.join(', ')}`,
      });
    }

    // 1. Try to get from cache first
    const cachedBars = await marketDataCache.findBars(symbol, timeframe, startDate, endDate);

    // Check if we have enough data (simple heuristic: if we have bars for the full range)
    const expectedBars = estimateExpectedBars(timeframe, startDate, endDate);
    const hasEnoughData = cachedBars.length >= expectedBars * 0.9; // 90% coverage threshold

    if (hasEnoughData && cachedBars.length > 0) {
      fastify.log.info({ symbol, timeframe, count: cachedBars.length }, 'Returning cached market data');
      return cachedBars.map(toLightweightChartBar);
    }

    // 2. Fetch from MCP (Polygon.io via Massive)
    fastify.log.info({ symbol, timeframe, from: startDate, to: endDate }, 'Fetching market data from MCP');

    try {
      const mcpBars = await mcpClient.getAggregates(symbol, timeframe, startDate, endDate);

      if (mcpBars.length > 0) {
        // Convert MCP bars to DB format
        const dbBars = mcpBars.map((bar: OHLCVBar) => ({
          symbol,
          timeframe,
          timestamp: bar.timestamp,
          open: bar.open,
          high: bar.high,
          low: bar.low,
          close: bar.close,
          volume: bar.volume,
          raw_json: bar.raw_json || null,
        }));

        // Upsert to cache
        const upserted = await marketDataCache.upsertBars(dbBars);
        fastify.log.info({ symbol, timeframe, upserted }, 'Cached market data from MCP');

        // Return fetched data
        return dbBars.map(toLightweightChartBar);
      }
    } catch (err) {
      fastify.log.error({ err, symbol, timeframe }, 'Failed to fetch from MCP, returning cached data if available');
      // If we have some cached data, return it even if incomplete
      if (cachedBars.length > 0) {
        return cachedBars.map(toLightweightChartBar);
      }
      return reply.code(502).send({
        error: 'Bad Gateway',
        message: 'Failed to fetch market data from provider',
      });
    }

    // 3. No data available
    return reply.code(404).send({
      error: 'Not Found',
      message: `No market data available for ${symbol} ${timeframe} in the specified range`,
    });
  });
}

// ============================================
// Helper: Estimate expected number of bars for a timeframe/range
// ============================================

function estimateExpectedBars(timeframe: Timeframe, start: Date, end: Date): number {
  const msPerBar = getTimeframeMs(timeframe);
  if (!msPerBar) return 100; // fallback

  const rangeMs = end.getTime() - start.getTime();
  return Math.max(1, Math.floor(rangeMs / msPerBar));
}

function getTimeframeMs(timeframe: Timeframe): number {
  const map: Record<string, number> = {
    '1s': 1000,
    '5s': 5000,
    '15s': 15000,
    '30s': 30000,
    '1m': 60000,
    '5m': 300000,
    '15m': 900000,
    '30m': 1800000,
    '1h': 3600000,
    '4h': 14400000,
    '1d': 86400000,
  };
  return map[timeframe] || 0;
}