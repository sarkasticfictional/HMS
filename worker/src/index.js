import { Hono } from 'hono';
import { cors } from 'hono/cors';
import healthRoutes from './routes/health.js';
import authRoutes from './routes/auth.js';
import settingsRoutes from './routes/settings.js';
import roomRoutes from './routes/rooms.js';
import bookingRoutes from './routes/bookings.js';
import contactRoutes from './routes/contact.js';
import uploadRoutes, { serveUploadedFile } from './routes/upload.js';
import staffRoutes from './routes/staff.js';
import customerRoutes from './routes/customers.js';
import loyaltyRoutes from './routes/loyalty.js';
import paymentRoutes from './routes/payments.js';
import operationsRoutes from './routes/operations.js';

const app = new Hono();

// Security headers & structured JSON request logging
app.use('*', async (c, next) => {
  const start = Date.now();
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'SAMEORIGIN');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');

  const url = new URL(c.req.url);
  if (url.pathname.startsWith('/api/')) {
    console.log(
      JSON.stringify({
        message: 'api_request',
        method: c.req.method,
        path: url.pathname,
        status: c.res.status,
        duration_ms: Date.now() - start,
      })
    );
  }
});

// CORS for API routes
app.use(
  '/api/*',
  cors({
    origin: (origin, c) => {
      if (!origin) return '*';
      const configured = c.env?.FRONTEND_URL;
      if (configured && origin === configured) return origin;
      if (origin.endsWith('.workers.dev') || origin.startsWith('http://localhost:')) return origin;
      return origin;
    },
    credentials: true,
    allowHeaders: ['Content-Type', 'Authorization'],
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  })
);

// Uploaded images served from R2 (or D1 fallback)
app.get('/uploads/:filename', serveUploadedFile);

// API Routes
app.route('/api', healthRoutes);
app.route('/api/auth', authRoutes);
app.route('/api/settings', settingsRoutes);
app.route('/api/rooms', roomRoutes);
app.route('/api/bookings', bookingRoutes);
app.route('/api/contact', contactRoutes);
app.route('/api/upload', uploadRoutes);
app.route('/api/staff', staffRoutes);
app.route('/api/customers', customerRoutes);
app.route('/api/loyalty', loyaltyRoutes);
app.route('/api/payments', paymentRoutes);
app.route('/api/operations', operationsRoutes);

app.notFound(async (c) => {
  const url = new URL(c.req.url);
  if (url.pathname.startsWith('/api/')) {
    return c.json({ error: 'API endpoint not found' }, 404);
  }
  if (c.env?.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw);
  }
  return c.text('Not Found', 404);
});

app.onError((err, c) => {
  console.error(
    JSON.stringify({
      message: 'unhandled_worker_error',
      path: new URL(c.req.url).pathname,
      error: err instanceof Error ? err.message : String(err),
    })
  );
  const status = err?.status || 500;
  return c.json({ error: err?.message || 'Internal server error' }, status);
});

export default app;
