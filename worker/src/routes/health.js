import { Hono } from 'hono';

const health = new Hono();

health.get('/health', async (c) => {
  try {
    const row = await c.env.DB.prepare('SELECT 1 AS ok').first();
    const dbConnected = row?.ok === 1;
    return c.json({
      status: 'ok',
      platform: 'cloudflare-pages',
      message: 'Hotel Management System API is running on Cloudflare Pages',
      database: dbConnected ? 'connected' : 'disconnected',
      storage: c.env.UPLOADS ? 'r2' : 'd1',
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    return c.json(
      {
        status: 'error',
        message: 'Database health check failed',
        error: error.message,
      },
      500
    );
  }
});

export default health;
