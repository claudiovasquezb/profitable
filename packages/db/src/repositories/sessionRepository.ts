/**
 * Session repository - data access for backtest sessions
 */

import { Pool } from 'pg';
import type { DatabaseConfig } from '../index';

export interface Session {
  id: string;
  symbol: string;
  timeframe: string;
  start_date: Date;
  end_date: Date;
  initial_capital: number;
  created_at: Date;
  updated_at: Date;
}

export interface CreateSessionInput {
  symbol: string;
  timeframe: string;
  start_date: Date;
  end_date: Date;
  initial_capital: number;
}

export interface UpdateSessionInput {
  symbol?: string;
  timeframe?: string;
  start_date?: Date;
  end_date?: Date;
  initial_capital?: number;
}

export interface SessionListOptions {
  page: number;
  pageSize: number;
}

export interface SessionListResult {
  sessions: Session[];
  total: number;
  page: number;
  pageSize: number;
}

export class SessionRepository {
  constructor(private pool: Pool) {}

  async create(input: CreateSessionInput): Promise<Session> {
    const result = await this.pool.query<Session>(
      `INSERT INTO sessions (symbol, timeframe, start_date, end_date, initial_capital)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [input.symbol, input.timeframe, input.start_date, input.end_date, input.initial_capital]
    );
    return result.rows[0];
  }

  async findById(id: string): Promise<Session | null> {
    const result = await this.pool.query<Session>(
      'SELECT * FROM sessions WHERE id = $1',
      [id]
    );
    return result.rows[0] || null;
  }

  async findAll(options: SessionListOptions): Promise<SessionListResult> {
    const offset = (options.page - 1) * options.pageSize;

    const [dataResult, countResult] = await Promise.all([
      this.pool.query<Session>(
        'SELECT * FROM sessions ORDER BY created_at DESC LIMIT $1 OFFSET $2',
        [options.pageSize, offset]
      ),
      this.pool.query('SELECT COUNT(*)::int as total FROM sessions'),
    ]);

    return {
      sessions: dataResult.rows,
      total: countResult.rows[0].total,
      page: options.page,
      pageSize: options.pageSize,
    };
  }

  async update(id: string, input: UpdateSessionInput): Promise<Session | null> {
    const fields: string[] = [];
    const values: unknown[] = [];
    let paramIndex = 1;

    if (input.symbol !== undefined) {
      fields.push(`symbol = $${paramIndex++}`);
      values.push(input.symbol);
    }
    if (input.timeframe !== undefined) {
      fields.push(`timeframe = $${paramIndex++}`);
      values.push(input.timeframe);
    }
    if (input.start_date !== undefined) {
      fields.push(`start_date = $${paramIndex++}`);
      values.push(input.start_date);
    }
    if (input.end_date !== undefined) {
      fields.push(`end_date = $${paramIndex++}`);
      values.push(input.end_date);
    }
    if (input.initial_capital !== undefined) {
      fields.push(`initial_capital = $${paramIndex++}`);
      values.push(input.initial_capital);
    }

    if (fields.length === 0) {
      return this.findById(id);
    }

    fields.push(`updated_at = NOW()`);
    values.push(id);

    const result = await this.pool.query<Session>(
      `UPDATE sessions SET ${fields.join(', ')} WHERE id = $${paramIndex} RETURNING *`,
      values
    );
    return result.rows[0] || null;
  }

  async delete(id: string): Promise<boolean> {
    const result = await this.pool.query('DELETE FROM sessions WHERE id = $1', [id]);
    return (result.rowCount ?? 0) > 0;
  }
}