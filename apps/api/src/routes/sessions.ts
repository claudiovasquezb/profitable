/**
 * Session routes - CRUD endpoints for backtest sessions
 */

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { createPool, runMigrations, SessionRepository, TradeRepository } from '@profitable/db';
import { getSupportedSymbols, getContractSpec, type SupportedSymbol } from '@profitable/shared';

// ============================================
// Zod Schemas
// ============================================

const TimeframeSchema = z.enum(['1s', '5s', '15s', '30s', '1m', '5m', '15m', '30m', '1h', '4h', '1d']);
const SymbolSchema = z.enum(['MYM', 'MNQ', 'ES', 'NQ', 'RTY']);

const CreateSessionSchema = z.object({
  body: z.object({
    symbol: SymbolSchema,
    timeframe: TimeframeSchema,
    start_date: z.string().datetime({ offset: true }),
    end_date: z.string().datetime({ offset: true }),
    initial_capital: z.number().positive(),
  }),
});

const UpdateSessionSchema = z.object({
  params: z.object({
    id: z.string().uuid(),
  }),
  body: z.object({
    symbol: SymbolSchema.optional(),
    timeframe: TimeframeSchema.optional(),
    start_date: z.string().datetime({ offset: true }).optional(),
    end_date: z.string().datetime({ offset: true }).optional(),
    initial_capital: z.number().positive().optional(),
  }).refine(data => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  }),
});

const GetSessionSchema = z.object({
  params: z.object({
    id: z.string().uuid(),
  }),
});

const ListSessionsSchema = z.object({
  query: z.object({
    page: z.coerce.number().int().positive().default(1),
    pageSize: z.coerce.number().int().positive().max(100).default(20),
  }),
});

const SessionIdSchema = z.object({
  params: z.object({
    id: z.string().uuid(),
  }),
});

// ============================================
// Route handlers
// ============================================

export async function sessionRoutes(fastify: FastifyInstance) {
  // Get database pool from app decorator (set in app.ts)
  const pool = fastify.dbPool;
  const sessionRepo = new SessionRepository(pool);
  const tradeRepo = new TradeRepository(pool);

  // POST /api/sessions - Create new session
  fastify.post<{
    Body: z.infer<typeof CreateSessionSchema>['body'];
  }>('/', {
    schema: {
      body: CreateSessionSchema.shape.body,
      response: {
        201: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            symbol: { type: 'string' },
            timeframe: { type: 'string' },
            start_date: { type: 'string', format: 'date-time' },
            end_date: { type: 'string', format: 'date-time' },
            initial_capital: { type: 'number' },
            created_at: { type: 'string', format: 'date-time' },
            updated_at: { type: 'string', format: 'date-time' },
          },
        },
        400: { type: 'object', properties: { error: { type: 'string' }, message: { type: 'string' } } },
      },
    },
  }, async (request: FastifyRequest<{ Body: z.infer<typeof CreateSessionSchema>['body'] }>, reply: FastifyReply) => {
    const { symbol, timeframe, start_date, end_date, initial_capital } = request.body;

    // Validate date range
    const start = new Date(start_date);
    const end = new Date(end_date);
    if (end <= start) {
      return reply.code(400).send({
        error: 'Bad Request',
        message: 'end_date must be after start_date',
      });
    }

    // Validate symbol is supported
    const supportedSymbols = getSupportedSymbols();
    if (!supportedSymbols.includes(symbol as SupportedSymbol)) {
      return reply.code(400).send({
        error: 'Bad Request',
        message: `Unsupported symbol: ${symbol}. Supported: ${supportedSymbols.join(', ')}`,
      });
    }

    try {
      const session = await sessionRepo.create({
        symbol,
        timeframe,
        start_date: start,
        end_date: end,
        initial_capital,
      });
      return reply.code(201).send(session);
    } catch (err) {
      fastify.log.error(err);
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: 'Failed to create session',
      });
    }
  });

  // GET /api/sessions - List sessions (paginated)
  fastify.get<{
    Querystring: z.infer<typeof ListSessionsSchema>['query'];
  }>('/', {
    schema: {
      querystring: ListSessionsSchema.shape.query,
      response: {
        200: {
          type: 'object',
          properties: {
            sessions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string', format: 'uuid' },
                  symbol: { type: 'string' },
                  timeframe: { type: 'string' },
                  start_date: { type: 'string', format: 'date-time' },
                  end_date: { type: 'string', format: 'date-time' },
                  initial_capital: { type: 'number' },
                  created_at: { type: 'string', format: 'date-time' },
                  updated_at: { type: 'string', format: 'date-time' },
                },
              },
            },
            total: { type: 'number' },
            page: { type: 'number' },
            pageSize: { type: 'number' },
          },
        },
      },
    },
  }, async (request: FastifyRequest<{ Querystring: z.infer<typeof ListSessionsSchema>['query'] }>, reply: FastifyReply) => {
    const { page, pageSize } = request.query;
    const result = await sessionRepo.findAll({ page, pageSize });
    return result;
  });

  // GET /api/sessions/:id - Get session detail with trades
  fastify.get<{
    Params: z.infer<typeof GetSessionSchema>['params'];
  }>('/:id', {
    schema: {
      params: GetSessionSchema.shape.params,
      response: {
        200: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            symbol: { type: 'string' },
            timeframe: { type: 'string' },
            start_date: { type: 'string', format: 'date-time' },
            end_date: { type: 'string', format: 'date-time' },
            initial_capital: { type: 'number' },
            created_at: { type: 'string', format: 'date-time' },
            updated_at: { type: 'string', format: 'date-time' },
            trades: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string', format: 'uuid' },
                  session_id: { type: 'string', format: 'uuid' },
                  entry_time: { type: 'string', format: 'date-time' },
                  exit_time: { type: 'string', format: 'date-time' },
                  entry_price: { type: 'number' },
                  exit_price: { type: 'number' },
                  quantity: { type: 'number' },
                  side: { type: 'string' },
                  pnl: { type: 'number' },
                  order_type: { type: 'string' },
                  exit_reason: { type: 'string' },
                  created_at: { type: 'string', format: 'date-time' },
                },
              },
            },
            current_position: {
              type: 'object',
              nullable: true,
              properties: {
                id: { type: 'string', format: 'uuid' },
                entry_time: { type: 'string', format: 'date-time' },
                entry_price: { type: 'number' },
                quantity: { type: 'number' },
                side: { type: 'string' },
                unrealized_pnl: { type: 'number' },
              },
            },
          },
        },
        404: { type: 'object', properties: { error: { type: 'string' }, message: { type: 'string' } } },
      },
    },
  }, async (request: FastifyRequest<{ Params: z.infer<typeof GetSessionSchema>['params'] }>, reply: FastifyReply) => {
    const { id } = request.params;

    const session = await sessionRepo.findById(id);
    if (!session) {
      return reply.code(404).send({
        error: 'Not Found',
        message: `Session ${id} not found`,
      });
    }

    const trades = await tradeRepo.findBySessionId(id);
    const openTrade = await tradeRepo.findOpenBySessionId(id);

    return {
      ...session,
      trades,
      current_position: openTrade ? {
        id: openTrade.id,
        entry_time: openTrade.entry_time,
        entry_price: openTrade.entry_price,
        quantity: openTrade.quantity,
        side: openTrade.side,
        unrealized_pnl: 0, // Will be calculated by frontend with current price
      } : null,
    };
  });

  // PATCH /api/sessions/:id - Update session (only if no trades placed)
  fastify.patch<{
    Params: z.infer<typeof UpdateSessionSchema>['params'];
    Body: z.infer<typeof UpdateSessionSchema>['body'];
  }>('/:id', {
    schema: {
      params: UpdateSessionSchema.shape.params,
      body: UpdateSessionSchema.shape.body,
      response: {
        200: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            symbol: { type: 'string' },
            timeframe: { type: 'string' },
            start_date: { type: 'string', format: 'date-time' },
            end_date: { type: 'string', format: 'date-time' },
            initial_capital: { type: 'number' },
            created_at: { type: 'string', format: 'date-time' },
            updated_at: { type: 'string', format: 'date-time' },
          },
        },
        404: { type: 'object', properties: { error: { type: 'string' }, message: { type: 'string' } } },
        409: { type: 'object', properties: { error: { type: 'string' }, message: { type: 'string' } } },
      },
    },
  }, async (request: FastifyRequest<{
    Params: z.infer<typeof UpdateSessionSchema>['params'];
    Body: z.infer<typeof UpdateSessionSchema>['body'];
  }>, reply: FastifyReply) => {
    const { id } = request.params;
    const updates = request.body;

    // Check if session exists
    const existing = await sessionRepo.findById(id);
    if (!existing) {
      return reply.code(404).send({
        error: 'Not Found',
        message: `Session ${id} not found`,
      });
    }

    // Check if any trades exist (can't update after trades placed)
    const openTrade = await tradeRepo.findOpenBySessionId(id);
    const allTrades = await tradeRepo.findBySessionId(id);
    if (allTrades.length > 0) {
      return reply.code(409).send({
        error: 'Conflict',
        message: 'Cannot update session after trades have been placed',
      });
    }

    // Validate dates if provided
    if (updates.start_date && updates.end_date) {
      const start = new Date(updates.start_date);
      const end = new Date(updates.end_date);
      if (end <= start) {
        return reply.code(400).send({
          error: 'Bad Request',
          message: 'end_date must be after start_date',
        });
      }
    } else if (updates.start_date) {
      const start = new Date(updates.start_date);
      if (existing.end_date <= start) {
        return reply.code(400).send({
          error: 'Bad Request',
          message: 'start_date must be before end_date',
        });
      }
    } else if (updates.end_date) {
      const end = new Date(updates.end_date);
      if (end <= existing.start_date) {
        return reply.code(400).send({
          error: 'Bad Request',
          message: 'end_date must be after start_date',
        });
      }
    }

    // Validate symbol if provided
    if (updates.symbol) {
      const supportedSymbols = getSupportedSymbols();
      if (!supportedSymbols.includes(updates.symbol as SupportedSymbol)) {
        return reply.code(400).send({
          error: 'Bad Request',
          message: `Unsupported symbol: ${updates.symbol}. Supported: ${supportedSymbols.join(', ')}`,
        });
      }
    }

    // Convert string dates to Date objects for repository
    const repoUpdates = {
      ...updates,
      start_date: updates.start_date ? new Date(updates.start_date) : undefined,
      end_date: updates.end_date ? new Date(updates.end_date) : undefined,
    };

    try {
      const session = await sessionRepo.update(id, repoUpdates);
      if (!session) {
        return reply.code(404).send({
          error: 'Not Found',
          message: `Session ${id} not found`,
        });
      }
      return session;
    } catch (err) {
      fastify.log.error(err);
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: 'Failed to update session',
      });
    }
  });

  // DELETE /api/sessions/:id - Delete session
  fastify.delete<{
    Params: z.infer<typeof SessionIdSchema>['params'];
  }>('/:id', {
    schema: {
      params: SessionIdSchema.shape.params,
      response: {
        204: { type: 'null' },
        404: { type: 'object', properties: { error: { type: 'string' }, message: { type: 'string' } } },
      },
    },
  }, async (request: FastifyRequest<{ Params: z.infer<typeof SessionIdSchema>['params'] }>, reply: FastifyReply) => {
    const { id } = request.params;

    const deleted = await sessionRepo.delete(id);
    if (!deleted) {
      return reply.code(404).send({
        error: 'Not Found',
        message: `Session ${id} not found`,
      });
    }

    return reply.code(204).send();
  });
}