// Database package - placeholder
import { Pool, PoolConfig } from 'pg';

export interface DatabaseConfig extends PoolConfig {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
}

export function createPool(config: DatabaseConfig) {
  return new Pool(config);
}

export async function runMigrations(pool: ReturnType<typeof createPool>): Promise<void> {
  // Placeholder for migration runner
  console.log('Migrations would run here');
}