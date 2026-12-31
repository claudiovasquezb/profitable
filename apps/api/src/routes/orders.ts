/**
 * Orders routes - Place and manage trading orders
 */

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { OrderRepositoryImpl, type Order } from '@profitable/db';

// ============================================
// Zod Schemas
// ============================================

const OrderTypeSchema = z.enum(['market', 'limit', 'stop']);
const SideSchema = z.enum(['buy', 'sell']);
const OrderStatusSchema = z.enum(['pending', 'filled', 'cancelled', 'rejected', 'expired']);

const CreateOrderSchema = z.object({
  params: z.object({
    id: z.string().uuid(),
  }),
  body: z.object({
    side: SideSchema,
    order_type: OrderTypeSchema,
    quantity: z.number().int().positive(),
    price: z.number().positive().optional(), // For limit/stop
    stop_price: z.number().positive().optional(), // For stop orders
    take_profit: z.number().positive().optional(),
    stop_loss: z.number().positive().optional(),
  }).refine(data => {
    // Limit and stop orders require price
    if ((data.order_type === 'limit' || data.order_type === 'stop') && !data.price) {
      return false;
    }
    // Stop orders require stop_price
    if (data.order_type === 'stop' && !data.stop_price) {
      return false;
    }
    // Market orders should not have price
    if (data.order_type === 'market' && data.price) {
      return false;
    }
    return true;
  }, {
    message: 'Invalid order parameters for order type',
    path: ['order_type'],
  }),
});

const CancelOrderSchema = z.object({
  params: z.object({
    id: z.string().uuid(),
    orderId: z.string().uuid(),
  }),
});

const GetOrdersSchema = z.object({
  params: z.object({
    id: z.string().uuid(),
  }),
  query: z.object({
    status: OrderStatusSchema.optional(),
  }),
});

// ============================================
// Response schemas
// ============================================

const OrderResponseSchema = {
  type: 'object',
  properties: {
    id: { type: 'string', format: 'uuid' },
    session_id: { type: 'string', format: 'uuid' },
    trade_id: { type: 'string', format: 'uuid', nullable: true },
    side: { type: 'string', enum: ['buy', 'sell'] },
    order_type: { type: 'string', enum: ['market', 'limit', 'stop'] },
    quantity: { type: 'number' },
    price: { type: 'number', nullable: true },
    stop_price: { type: 'number', nullable: true },
    take_profit: { type: 'number', nullable: true },
    stop_loss: { type: 'number', nullable: true },
    status: { type: 'string', enum: ['pending', 'filled', 'cancelled', 'rejected', 'expired'] },
    filled_price: { type: 'number', nullable: true },
    filled_quantity: { type: 'number', nullable: true },
    filled_at: { type: 'string', format: 'date-time', nullable: true },
    rejection_reason: { type: 'string', nullable: true },
    created_at: { type: 'string', format: 'date-time' },
    updated_at: { type: 'string', format: 'date-time' },
  },
};

// ============================================
// Route handlers
// ============================================

export async function orderRoutes(fastify: FastifyInstance) {
  const pool = fastify.dbPool;
  const orderRepo = new OrderRepositoryImpl(pool);

  // POST /api/sessions/:id/orders - Place new order
  fastify.post<{
    Params: z.infer<typeof CreateOrderSchema>['params'];
    Body: z.infer<typeof CreateOrderSchema>['body'];
  }>('/:id/orders', {
    schema: {
      params: CreateOrderSchema.shape.params,
      body: CreateOrderSchema.shape.body,
      response: {
        201: OrderResponseSchema,
        400: { type: 'object', properties: { error: { type: 'string' }, message: { type: 'string' } } },
        404: { type: 'object', properties: { error: { type: 'string' }, message: { type: 'string' } } },
        409: { type: 'object', properties: { error: { type: 'string' }, message: { type: 'string' } } },
      },
    },
  }, async (request: FastifyRequest<{
    Params: z.infer<typeof CreateOrderSchema>['params'];
    Body: z.infer<typeof CreateOrderSchema>['body'];
  }>, reply: FastifyReply) => {
    const { id } = request.params;
    const { side, order_type, quantity, price, stop_price, take_profit, stop_loss } = request.body;

    // Verify session exists
    const { SessionRepository } = await import('@profitable/db');
    const sessionRepo = new SessionRepository(pool);
    const session = await sessionRepo.findById(id);

    if (!session) {
      return reply.code(404).send({
        error: 'Not Found',
        message: `Session ${id} not found`,
      });
    }

    // Check if there's already a pending order or open position
    const pendingOrders = await orderRepo.findPendingBySessionId(id);
    if (pendingOrders.length > 0) {
      return reply.code(409).send({
        error: 'Conflict',
        message: 'There is already a pending order for this session',
      });
    }

    const { TradeRepository } = await import('@profitable/db');
    const tradeRepo = new TradeRepository(pool);
    const openTrade = await tradeRepo.findOpenBySessionId(id);
    if (openTrade) {
      return reply.code(409).send({
        error: 'Conflict',
        message: 'There is already an open position for this session',
      });
    }

    try {
      const order = await orderRepo.create({
        session_id: id,
        side,
        order_type,
        quantity,
        price: price ?? undefined,
        stop_price: stop_price ?? undefined,
        take_profit: take_profit ?? undefined,
        stop_loss: stop_loss ?? undefined,
      });
      return reply.code(201).send(order);
    } catch (err) {
      fastify.log.error(err);
      const message = err instanceof Error ? err.message : 'Failed to create order';
      return reply.code(400).send({
        error: 'Bad Request',
        message,
      });
    }
  });

  // GET /api/sessions/:id/orders - List orders for session
  fastify.get<{
    Params: z.infer<typeof GetOrdersSchema>['params'];
    Querystring: z.infer<typeof GetOrdersSchema>['query'];
  }>('/:id/orders', {
    schema: {
      params: GetOrdersSchema.shape.params,
      querystring: GetOrdersSchema.shape.query,
      response: {
        200: {
          type: 'array',
          items: OrderResponseSchema,
        },
        404: { type: 'object', properties: { error: { type: 'string' }, message: { type: 'string' } } },
      },
    },
  }, async (request: FastifyRequest<{
    Params: z.infer<typeof GetOrdersSchema>['params'];
    Querystring: z.infer<typeof GetOrdersSchema>['query'];
  }>, reply: FastifyReply) => {
    const { id } = request.params;
    const { status } = request.query;

    // Verify session exists
    const { SessionRepository } = await import('@profitable/db');
    const sessionRepo = new SessionRepository(pool);
    const session = await sessionRepo.findById(id);

    if (!session) {
      return reply.code(404).send({
        error: 'Not Found',
        message: `Session ${id} not found`,
      });
    }

    let orders = await orderRepo.findBySessionId(id);

    if (status) {
      orders = orders.filter(o => o.status === status);
    }

    return orders;
  });

  // DELETE /api/sessions/:id/orders/:orderId - Cancel pending order
  fastify.delete<{
    Params: z.infer<typeof CancelOrderSchema>['params'];
  }>('/:id/orders/:orderId', {
    schema: {
      params: CancelOrderSchema.shape.params,
      response: {
        200: OrderResponseSchema,
        404: { type: 'object', properties: { error: { type: 'string' }, message: { type: 'string' } } },
        409: { type: 'object', properties: { error: { type: 'string' }, message: { type: 'string' } } },
      },
    },
  }, async (request: FastifyRequest<{
    Params: z.infer<typeof CancelOrderSchema>['params'];
  }>, reply: FastifyReply) => {
    const { id, orderId } = request.params;

    // Verify session exists
    const { SessionRepository } = await import('@profitable/db');
    const sessionRepo = new SessionRepository(pool);
    const session = await sessionRepo.findById(id);

    if (!session) {
      return reply.code(404).send({
        error: 'Not Found',
        message: `Session ${id} not found`,
      });
    }

    // Check order belongs to session
    const order = await orderRepo.findById(orderId);
    if (!order) {
      return reply.code(404).send({
        error: 'Not Found',
        message: `Order ${orderId} not found`,
      });
    }

    if (order.session_id !== id) {
      return reply.code(404).send({
        error: 'Not Found',
        message: `Order ${orderId} not found in session ${id}`,
      });
    }

    // Can only cancel pending orders
    if (order.status !== 'pending') {
      return reply.code(409).send({
        error: 'Conflict',
        message: `Cannot cancel order with status: ${order.status}`,
      });
    }

    const cancelled = await orderRepo.cancelOrder(orderId);
    if (!cancelled) {
      return reply.code(404).send({
        error: 'Not Found',
        message: `Order ${orderId} not found or already processed`,
      });
    }

    return cancelled;
  });
}