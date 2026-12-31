/**
 * Order repository - data access for orders (pending, filled, cancelled)
 */

import { Pool } from 'pg';

export interface Order {
  id: string;
  session_id: string;
  trade_id: string | null;
  side: 'buy' | 'sell';
  order_type: 'market' | 'limit' | 'stop';
  quantity: number;
  price: number | null;
  stop_price: number | null;
  take_profit: number | null;
  stop_loss: number | null;
  status: 'pending' | 'filled' | 'cancelled' | 'rejected' | 'expired';
  filled_price: number | null;
  filled_quantity: number | null;
  filled_at: Date | null;
  rejection_reason: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface CreateOrderInput {
  session_id: string;
  side: 'buy' | 'sell';
  order_type: 'market' | 'limit' | 'stop';
  quantity: number;
  price?: number;
  stop_price?: number;
  take_profit?: number;
  stop_loss?: number;
}

export interface FillOrderInput {
  filled_price: number;
  filled_quantity: number;
  trade_id: string;
}

export interface OrderRepository {
  create(input: CreateOrderInput): Promise<Order>;
  findById(id: string): Promise<Order | null>;
  findBySessionId(sessionId: string): Promise<Order[]>;
  findPendingBySessionId(sessionId: string): Promise<Order[]>;
  findByTradeId(tradeId: string): Promise<Order | null>;
  updateStatus(id: string, status: Order['status'], rejectionReason?: string): Promise<Order | null>;
  fillOrder(id: string, input: FillOrderInput): Promise<Order | null>;
  cancelOrder(id: string): Promise<Order | null>;
}

export class OrderRepositoryImpl implements OrderRepository {
  constructor(private pool: Pool) {}

  async create(input: CreateOrderInput): Promise<Order> {
    // Validate limit/stop orders have price
    if ((input.order_type === 'limit' || input.order_type === 'stop') && !input.price) {
      throw new Error(`${input.order_type} orders require a price`);
    }
    // Validate stop orders have stop_price
    if (input.order_type === 'stop' && !input.stop_price) {
      throw new Error('Stop orders require a stop_price');
    }
    // Validate market orders don't have price
    if (input.order_type === 'market' && input.price) {
      throw new Error('Market orders cannot have a limit price');
    }

    // Validate TP/SL for buy/sell
    if (input.take_profit !== undefined && input.stop_loss !== undefined) {
      if (input.side === 'buy') {
        if (input.take_profit <= (input.price || 0)) {
          throw new Error('Take profit must be above entry price for buy orders');
        }
        if (input.stop_loss >= (input.price || 0)) {
          throw new Error('Stop loss must be below entry price for buy orders');
        }
      } else {
        if (input.take_profit >= (input.price || 0)) {
          throw new Error('Take profit must be below entry price for sell orders');
        }
        if (input.stop_loss <= (input.price || 0)) {
          throw new Error('Stop loss must be above entry price for sell orders');
        }
      }
    }

    const result = await this.pool.query<Order>(
      `INSERT INTO orders (session_id, side, order_type, quantity, price, stop_price, take_profit, stop_loss, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending')
       RETURNING *`,
      [
        input.session_id,
        input.side,
        input.order_type,
        input.quantity,
        input.price ?? null,
        input.stop_price ?? null,
        input.take_profit ?? null,
        input.stop_loss ?? null,
      ]
    );
    return result.rows[0];
  }

  async findById(id: string): Promise<Order | null> {
    const result = await this.pool.query<Order>(
      'SELECT * FROM orders WHERE id = $1',
      [id]
    );
    return result.rows[0] || null;
  }

  async findBySessionId(sessionId: string): Promise<Order[]> {
    const result = await this.pool.query<Order>(
      'SELECT * FROM orders WHERE session_id = $1 ORDER BY created_at DESC',
      [sessionId]
    );
    return result.rows;
  }

  async findPendingBySessionId(sessionId: string): Promise<Order[]> {
    const result = await this.pool.query<Order>(
      'SELECT * FROM orders WHERE session_id = $1 AND status = \'pending\' ORDER BY created_at ASC',
      [sessionId]
    );
    return result.rows;
  }

  async findByTradeId(tradeId: string): Promise<Order | null> {
    const result = await this.pool.query<Order>(
      'SELECT * FROM orders WHERE trade_id = $1',
      [tradeId]
    );
    return result.rows[0] || null;
  }

  async updateStatus(id: string, status: Order['status'], rejectionReason?: string): Promise<Order | null> {
    const result = await this.pool.query<Order>(
      `UPDATE orders SET status = $1, rejection_reason = $2, updated_at = NOW() WHERE id = $3 RETURNING *`,
      [status, rejectionReason ?? null, id]
    );
    return result.rows[0] || null;
  }

  async fillOrder(id: string, input: FillOrderInput): Promise<Order | null> {
    const result = await this.pool.query<Order>(
      `UPDATE orders
       SET status = 'filled',
           filled_price = $1,
           filled_quantity = $2,
           filled_at = NOW(),
           trade_id = $3,
           updated_at = NOW()
       WHERE id = $4 AND status = 'pending'
       RETURNING *`,
      [input.filled_price, input.filled_quantity, input.trade_id, id]
    );
    return result.rows[0] || null;
  }

  async cancelOrder(id: string): Promise<Order | null> {
    const result = await this.pool.query<Order>(
      `UPDATE orders
       SET status = 'cancelled', updated_at = NOW()
       WHERE id = $1 AND status = 'pending'
       RETURNING *`,
      [id]
    );
    return result.rows[0] || null;
  }
}