// API App - Fastify server
import Fastify from 'fastify';
import { createPool, runMigrations } from '@profitable/db';
import { sessionRoutes } from './routes/sessions';
import { marketDataRoutes } from './routes/marketData';
import { orderRoutes } from './routes/orders';
import { positionRoutes } from './routes/position';
import { tradesRoutes } from './routes/trades';
import { serializerCompiler, validatorCompiler, jsonSchemaTransform } from 'fastify-type-provider-zod';

const fastify = Fastify({
  logger: {
    transport: {
      target: 'pino-pretty',
      options: { colorize: true },
    },
  },
});

// Register Zod type provider for schema validation
fastify.setValidatorCompiler(validatorCompiler);
fastify.setSerializerCompiler(serializerCompiler);

// Decorate fastify with db pool
declare module 'fastify' {
  interface FastifyInstance {
    dbPool: ReturnType<typeof createPool>;
  }
}

// Health check endpoint
fastify.get('/health', async () => {
  return { status: 'ok', timestamp: new Date().toISOString() };
});

// Register routes
fastify.register(async (app) => {
  app.register(sessionRoutes, { prefix: '/api/sessions' });
  app.register(marketDataRoutes, { prefix: '/api/sessions' });
  app.register(orderRoutes, { prefix: '/api/sessions' });
  app.register(positionRoutes, { prefix: '/api/sessions' });
  app.register(tradesRoutes, { prefix: '/api/sessions' });
});

// Graceful shutdown
const shutdown = async () => {
  fastify.log.info('Shutting down...');
  await fastify.close();
  await fastify.dbPool.end();
  process.exit(0);
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

// Start server
const start = async () => {
  try {
    // Parse DATABASE_URL if present, otherwise use individual env vars
    let dbConfig: { host: string; port: number; database: string; user: string; password: string };
    
    if (process.env.DATABASE_URL) {
      const url = new URL(process.env.DATABASE_URL);
      dbConfig = {
        host: url.hostname,
        port: parseInt(url.port || '5432', 10),
        database: url.pathname.slice(1), // remove leading '/'
        user: url.username,
        password: url.password,
      };
    } else {
      dbConfig = {
        host: process.env.DB_HOST || 'localhost',
        port: parseInt(process.env.DB_PORT || '5432', 10),
        database: process.env.DB_NAME || 'profitable',
        user: process.env.DB_USER || 'profitable',
        password: process.env.DB_PASSWORD || 'profitable',
      };
    }

    // Create database pool
    const pool = createPool({
      ...dbConfig,
      max: 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 2000,
    });

    // Decorate fastify instance
    fastify.decorate('dbPool', pool);

    // Run migrations
    fastify.log.info('Running database migrations...');
    await runMigrations(pool);
    fastify.log.info('Migrations completed');

    // Test connection
    await pool.query('SELECT 1');
    fastify.log.info('Database connection verified');

    const port = parseInt(process.env.PORT || '3001', 10);
    await fastify.listen({ port, host: '0.0.0.0' });
    fastify.log.info(`Server listening on port ${port}`);
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }
};

start();