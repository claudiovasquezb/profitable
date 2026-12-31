/**
 * Trade repository - data access for trade history
 */

import { Pool } from 'pg';

export interface Trade {
  id: string;
  session_id: string;
  entry_time: Date;
  exit_time: Date | null;
  entry_price: number;
  exit_price: number | null;
  quantity: number;
  side: 'long' | 'short';
  pnl: number | null;
  order_type: 'market' | 'limit' | 'stop';
  exit_reason: 'TP' | 'SL' | 'MANUAL' | 'SESSION_END' | null;
  created_at: Date;
}

export interface CreateTradeInput {
  session_id: string;
  entry_time: Date;
  entry_price: number;
  quantity: number;
  side: 'long' | 'short';
  order_type: 'market' | 'limit' | 'stop';
}

export interface CloseTradeInput {
  exit_time: Date;
  exit_price: number;
  pnl: number;
  exit_reason: 'TP' | 'SL' | 'MANUAL' | 'SESSION_END';
}

export class TradeRepository {
  constructor(private pool: Pool) {}

  async create(input: CreateTradeInput): Promise<Trade> {
    const result = await this.pool.query<Trade>(
      `INSERT INTO trades (session_id, entry_time, entry_price, quantity, side, order_type)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [input.session_id, input.entry_time, input.entry_price, input.quantity, input.side, input.order_type]
    );
    return result.rows[0];
  }

  async findBySessionId(sessionId: string): Promise<Trade[]> {
    const result = await this.pool.query<Trade>(
      'SELECT * FROM trades WHERE session_id = $1 ORDER BY entry_time ASC',
      [sessionId]
    );
    return result.rows;
  }

  async findOpenBySessionId(sessionId: string): Promise<Trade | null> {
    const result = await this.pool.query<Trade>(
      'SELECT * FROM trades WHERE session_id = $1 AND exit_time IS NULL ORDER BY entry_time DESC LIMIT 1',
      [sessionId]
    );
    return result.rows[0] || null;
  }

  async closeTrade(id: string, input: CloseTradeInput): Promise<Trade | null> {
    const result = await this.pool.query<Trade>(
      `UPDATE trades
       SET exit_time = $1, exit_price = $2, pnl = $3, exit_reason = $4
       WHERE id = $5 AND exit_time IS NULL
       RETURNING *`,
      [input.exit_time, input.exit_price, input.pnl, input.exit_reason, id]
    );
    return result.rows[0] || null;
  }

  async findById(id: string): Promise<Trade | null> {
    const result = await this.pool.query<Trade>(
      'SELECT * FROM trades WHERE id = $1',
      [id]
    );
    return result.rows[0] || null;
  }
}