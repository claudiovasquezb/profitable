/**
 * Migration runner for @profitable/db
 * Runs SQL migrations in order, tracks applied migrations in schema_migrations table
 */

import { Pool, PoolConfig } from 'pg';
import { readFileSync, readdirSync } from 'fs';
import { join, resolve } from 'path';
import { createHash } from 'crypto';

export interface DatabaseConfig extends PoolConfig {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
}

export interface Migration {
  version: number;
  name: string;
  sql: string;
  checksum: string;
}

export function createPool(config: DatabaseConfig) {
  return new Pool(config);
}

function getMigrationsDir(): string {
  return resolve(__dirname, 'migrations');
}

function calculateChecksum(sql: string): string {
  return createHash('sha256').update(sql).digest('hex').substring(0, 16);
}

function loadMigrations(): Migration[] {
  const dir = getMigrationsDir();
  const files = readdirSync(dir)
    .filter(f => f.endsWith('.sql'))
    .sort(); // Assumes format: 001_name.sql, 002_name.sql, etc.

  return files.map(file => {
    const sql = readFileSync(join(dir, file), 'utf-8');
    const match = file.match(/^(\d+)_(.+)\.sql$/);
    if (!match) {
      throw new Error(`Invalid migration filename: ${file}. Expected format: NNN_name.sql`);
    }
    const version = parseInt(match[1], 10);
    const name = match[2];
    return {
      version,
      name,
      sql,
      checksum: calculateChecksum(sql),
    };
  });
}

async function ensureMigrationsTable(pool: ReturnType<typeof createPool>): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      checksum VARCHAR(64)
    );
  `);
}

async function getAppliedMigrations(pool: ReturnType<typeof createPool>): Promise<Map<number, { checksum: string; appliedAt: Date }>> {
  const result = await pool.query('SELECT version, checksum, applied_at FROM schema_migrations ORDER BY version');
  const map = new Map();
  for (const row of result.rows) {
    map.set(row.version, { checksum: row.checksum, appliedAt: row.applied_at });
  }
  return map;
}

export async function runMigrations(pool: ReturnType<typeof createPool>): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Ensure migrations table exists
    await ensureMigrationsTable(pool);

    const migrations = loadMigrations();
    const applied = await getAppliedMigrations(pool);

    console.log(`Found ${migrations.length} migration(s), ${applied.size} already applied`);

    for (const migration of migrations) {
      const existing = applied.get(migration.version);

      if (existing) {
        // Verify checksum matches
        if (existing.checksum !== migration.checksum) {
          throw new Error(
            `Migration ${migration.version} (${migration.name}) has been modified! ` +
            `Expected checksum: ${existing.checksum}, got: ${migration.checksum}. ` +
            `Manual intervention required.`
          );
        }
        console.log(`  ✓ Migration ${migration.version} (${migration.name}) already applied at ${existing.appliedAt}`);
        continue;
      }

      console.log(`  → Applying migration ${migration.version}: ${migration.name}...`);

      try {
        await client.query(migration.sql);

        await client.query(
          'INSERT INTO schema_migrations (version, name, checksum) VALUES ($1, $2, $3) ON CONFLICT (version) DO NOTHING',
          [migration.version, migration.name, migration.checksum]
        );

        console.log(`  ✓ Migration ${migration.version} applied successfully`);
      } catch (err) {
        console.error(`  ✗ Failed to apply migration ${migration.version}:`, err);
        throw err;
      }
    }

    await client.query('COMMIT');
    console.log('All migrations applied successfully!');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function rollbackMigration(pool: ReturnType<typeof createPool>, targetVersion: number): Promise<void> {
  // This would require down migrations - not implemented for MVP
  throw new Error('Rollback not implemented. Use manual SQL if needed.');
}

export async function getMigrationStatus(pool: ReturnType<typeof createPool>): Promise<{
  total: number;
  applied: number;
  pending: Migration[];
}> {
  await ensureMigrationsTable(pool);
  const migrations = loadMigrations();
  const applied = await getAppliedMigrations(pool);

  const pending = migrations.filter(m => !applied.has(m.version));

  return {
    total: migrations.length,
    applied: applied.size,
    pending,
  };
}

// CLI entry point
async function main() {
  // CommonJS compatible check for direct execution
  const isMainModule = require.main === module;
  if (isMainModule) {
    const config: DatabaseConfig = {
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT || '5432', 10),
      database: process.env.DB_NAME || 'profitable',
      user: process.env.DB_USER || 'profitable',
      password: process.env.DB_PASSWORD || 'profitable',
    };

    const pool = createPool(config);

    try {
      await runMigrations(pool);
    } catch (err) {
      console.error('Migration failed:', err);
      process.exit(1);
    } finally {
      await pool.end();
    }
  }
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});