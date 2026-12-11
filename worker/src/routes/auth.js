import { Hono } from 'hono';
import { verifyPassword } from '../utils/crypto.js';
import { requireAdminAuth, signAdminToken } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

const auth = new Hono();

const adminLoginLimiter = createRateLimiter({
  windowMs: 15 * 60_000,
  max: 20,
  keyPrefix: 'admin-login',
  message: 'Too many admin login attempts. Please wait a few minutes.',
});

auth.post('/login', adminLoginLimiter, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { username, password } = body || {};

  if (!username || !password || typeof username !== 'string' || typeof password !== 'string') {
    return c.json({ error: 'Username and password are required' }, 400);
  }

  const admin = await c.env.DB.prepare('SELECT id, username, password FROM admins WHERE username = ?')
    .bind(username.trim())
    .first();

  if (!admin) {
    return c.json({ error: 'Invalid username or password' }, 401);
  }

  const passwordValid = await verifyPassword(password, admin.password);
  if (!passwordValid) {
    return c.json({ error: 'Invalid username or password' }, 401);
  }

  const token = await signAdminToken(c.env, admin);
  return c.json({
    token,
    admin: {
      id: admin.id,
      username: admin.username,
    },
  });
});

auth.get('/me', requireAdminAuth, (c) => {
  const admin = c.get('admin');
  return c.json({
    admin: {
      id: admin.id,
      username: admin.username,
    },
  });
});

export default auth;
