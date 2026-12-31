/**
 * Market Data Cache repository - data access for cached OHLCV bars
 */

import { Pool } from 'pg';

export interface MarketDataBar {
  id: number;
  symbol: string;
  timeframe: string;
  timestamp: Date;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  raw_json: Record<string, unknown> | null;
  created_at: Date;
}

export interface MarketDataCacheRepository {
  findBars(symbol: string, timeframe: string, start: Date, end: Date): Promise<MarketDataBar[]>;
  upsertBars(bars: Omit<MarketDataBar, 'id' | 'created_at'>[]): Promise<number>;
  findMissingRanges(symbol: string, timeframe: string, start: Date, end: Date): Promise<Array<{ start: Date; end: Date }>>;
  deleteOlderThan(cutoffDate: Date): Promise<number>;
}

export class MarketDataCacheRepositoryImpl implements MarketDataCacheRepository {
  constructor(private pool: Pool) {}

  async findBars(symbol: string, timeframe: string, start: Date, end: Date): Promise<MarketDataBar[]> {
    const result = await this.pool.query<MarketDataBar>(
      `SELECT * FROM market_data_cache
       WHERE symbol = $1 AND timeframe = $2 AND timestamp >= $3 AND timestamp <= $4
       ORDER BY timestamp ASC`,
      [symbol, timeframe, start, end]
    );
    return result.rows;
  }

  async upsertBars(bars: Omit<MarketDataBar, 'id' | 'created_at'>[]): Promise<number> {
    if (bars.length === 0) return 0;

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      let upserted = 0;
      for (const bar of bars) {
        const result = await client.query(
          `INSERT INTO market_data_cache (symbol, timeframe, timestamp, open, high, low, close, volume, raw_json)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT (symbol, timeframe, timestamp) DO UPDATE SET
             open = EXCLUDED.open,
             high = EXCLUDED.high,
             low = EXCLUDED.low,
             close = EXCLUDED.close,
             volume = EXCLUDED.volume,
             raw_json = EXCLUDED.raw_json,
             created_at = NOW()
           RETURNING id`,
          [bar.symbol, bar.timeframe, bar.timestamp, bar.open, bar.high, bar.low, bar.close, bar.volume, bar.raw_json ? JSON.stringify(bar.raw_json) : null]
        );
        if (result.rowCount) upserted++;
      }

      await client.query('COMMIT');
      return upserted;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async findMissingRanges(symbol: string, timeframe: string, start: Date, end: Date): Promise<Array<{ start: Date; end: Date }>> {
    const result = await this.pool.query<{ timestamp: Date }>(
      `SELECT timestamp FROM market_data_cache
       WHERE symbol = $1 AND timeframe = $2 AND timestamp >= $3 AND timestamp <= $4
       ORDER BY timestamp ASC`,
      [symbol, timeframe, start, end]
    );

    return [];
  }

  async deleteOlderThan(cutoffDate: Date): Promise<number> {
    const result = await this.pool.query(
      'DELETE FROM market_data_cache WHERE created_at < $1',
      [cutoffDate]
    );
    return result.rowCount ?? 0;
  }
}