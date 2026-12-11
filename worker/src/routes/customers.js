import { Hono } from 'hono';
import { hashPassword, verifyPassword } from '../utils/crypto.js';
import {
  requireAdminAuth,
  requireCustomerAuth,
  signRefreshToken,
  signToken,
  verifyRefreshToken,
} from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { createNotification } from '../services/auditService.js';
import { awardLoyaltyForBooking, ensureWallet } from '../services/loyaltyService.js';
import { isValidEmail } from '../utils/validators.js';

const customers = new Hono();
const authLimiter = createRateLimiter({ windowMs: 15 * 60_000, max: 30, keyPrefix: 'customer-auth' });

function normalizeEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

async function syncUserBookingLoyalty(db, userId, email) {
  if (!userId || !email) return;
  await db
    .prepare('UPDATE bookings SET user_id = ? WHERE user_id IS NULL AND LOWER(email) = LOWER(?)')
    .bind(userId, email)
    .run();

  const { results: eligibleBookings } = await db
    .prepare(
      "SELECT id, booking_reference, total_price FROM bookings WHERE user_id = ? AND booking_status != 'Cancelled'"
    )
    .bind(userId)
    .all();

  for (const b of eligibleBookings) {
    await awardLoyaltyForBooking(db, {
      userId,
      bookingId: b.id,
      amountPaid: b.total_price,
      reasonLabel: `Auto-earned from booking ${b.booking_reference || `#${b.id}`}`,
    });
  }
}

customers.post('/register', authLimiter, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { full_name, email: rawEmail, password, phone } = body || {};
  const fullName = typeof full_name === 'string' ? full_name.trim() : '';
  const email = normalizeEmail(rawEmail);
  const cleanPhone = typeof phone === 'string' ? phone.trim() : '';

  if (!fullName || fullName.length < 2) return c.json({ error: 'Full name is required' }, 400);
  if (!isValidEmail(email)) return c.json({ error: 'Please enter a valid email address' }, 400);
  if (!password || String(password).length < 6) {
    return c.json({ error: 'Password must be at least 6 characters long' }, 400);
  }

  const existing = await c.env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
  if (existing) {
    return c.json({ error: 'An account with this email address already exists. Please sign in.' }, 409);
  }

  const plainPassword = String(password);
  const hashedPassword = await hashPassword(plainPassword);
  const nowIso = new Date().toISOString();

  const insert = await c.env.DB.prepare(
    `INSERT INTO users (full_name, email, password, visible_password, phone, is_verified, last_login)
     VALUES (?, ?, ?, ?, ?, 1, ?)`
  )
    .bind(fullName, email, hashedPassword, plainPassword, cleanPhone, nowIso)
    .run();

  const user = await c.env.DB.prepare(
    'SELECT id, full_name, email, phone, is_verified, vip_tier FROM users WHERE id = ?'
  )
    .bind(insert.meta.last_row_id)
    .first();

  await ensureWallet(c.env.DB, user.id);
  await syncUserBookingLoyalty(c.env.DB, user.id, user.email);

  const token = await signToken(c.env, { id: user.id, email: user.email, type: 'customer' }, '12h');
  const refreshToken = await signRefreshToken(c.env, { id: user.id, email: user.email, type: 'customer' });
  await c.env.DB.prepare('UPDATE users SET refresh_token = ? WHERE id = ?').bind(refreshToken, user.id).run();

  await createNotification(c.env.DB, {
    recipientRole: 'customer',
    recipientId: user.id,
    title: 'Welcome to Loyalty Rewards!',
    message: 'Your account is active. Loyalty points are automatically added to your wallet on every booking.',
  });

  return c.json(
    {
      message: 'Account created successfully! You are now signed in.',
      token,
      refreshToken,
      customer: {
        ...user,
        is_verified: true,
      },
    },
    201
  );
});

customers.post('/login', authLimiter, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const email = normalizeEmail(body?.email);
  const password = body?.password;

  if (!email || !password) return c.json({ error: 'Email address and password are required' }, 400);

  const user = await c.env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
  if (!user || !(await verifyPassword(String(password), user.password))) {
    return c.json({ error: 'Invalid email address or password' }, 401);
  }

  const nowIso = new Date().toISOString();
  await c.env.DB.prepare('UPDATE users SET is_verified = 1, last_login = ?, visible_password = ? WHERE id = ?')
    .bind(nowIso, String(password), user.id)
    .run();

  await ensureWallet(c.env.DB, user.id);
  await syncUserBookingLoyalty(c.env.DB, user.id, user.email);

  const token = await signToken(c.env, { id: user.id, email: user.email, type: 'customer' }, '12h');
  const refreshToken = await signRefreshToken(c.env, { id: user.id, email: user.email, type: 'customer' });
  await c.env.DB.prepare('UPDATE users SET refresh_token = ? WHERE id = ?').bind(refreshToken, user.id).run();

  return c.json({
    token,
    refreshToken,
    customer: {
      id: user.id,
      full_name: user.full_name,
      email: user.email,
      phone: user.phone,
      is_verified: true,
      vip_tier: user.vip_tier,
    },
  });
});

customers.post('/refresh', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { refreshToken } = body || {};
  if (!refreshToken) return c.json({ error: 'Refresh token is required' }, 400);

  try {
    const decoded = await verifyRefreshToken(c.env, refreshToken);
    const user = await c.env.DB.prepare(
      'SELECT id, email, full_name, phone, is_verified, vip_tier, refresh_token FROM users WHERE id = ?'
    )
      .bind(decoded.id)
      .first();

    if (!user || user.refresh_token !== refreshToken) {
      return c.json({ error: 'Invalid refresh token' }, 401);
    }

    const newToken = await signToken(c.env, { id: user.id, email: user.email, type: 'customer' }, '12h');
    const newRefreshToken = await signRefreshToken(c.env, { id: user.id, email: user.email, type: 'customer' });
    await c.env.DB.prepare('UPDATE users SET refresh_token = ? WHERE id = ?').bind(newRefreshToken, user.id).run();

    return c.json({ token: newToken, refreshToken: newRefreshToken });
  } catch {
    return c.json({ error: 'Refresh token expired or invalid' }, 401);
  }
});

customers.post('/reset-password', authLimiter, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const email = normalizeEmail(body?.email);
  const newPassword = body?.new_password;

  if (!isValidEmail(email)) return c.json({ error: 'Please enter a valid email address' }, 400);
  if (!newPassword || String(newPassword).length < 6) {
    return c.json({ error: 'New password must be at least 6 characters long' }, 400);
  }

  const user = await c.env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
  if (!user) return c.json({ error: 'No account found for this email address' }, 404);

  const plainNewPassword = String(newPassword);
  const hashed = await hashPassword(plainNewPassword);
  await c.env.DB.prepare(
    "UPDATE users SET password = ?, visible_password = ?, is_verified = 1, refresh_token = '' WHERE id = ?"
  )
    .bind(hashed, plainNewPassword, user.id)
    .run();

  return c.json({ message: 'Password updated successfully. You can now sign in with your new password.' });
});

customers.get('/dashboard', requireCustomerAuth, async (c) => {
  const customer = c.get('customer');
  const userId = customer.id;
  await ensureWallet(c.env.DB, userId);

  const [wallet, loyaltyRules, loyaltyTxRes, bookingsRes, paymentsRes, notificationsRes] = await Promise.all([
    c.env.DB.prepare('SELECT * FROM loyalty_wallets WHERE user_id = ?').bind(userId).first(),
    c.env.DB.prepare('SELECT * FROM loyalty_rules WHERE id = 1').first(),
    c.env.DB.prepare('SELECT * FROM loyalty_transactions WHERE user_id = ? ORDER BY id DESC LIMIT 30').bind(userId).all(),
    c.env.DB.prepare(
      `SELECT b.*, r.room_name, r.category, r.room_image, r.price_per_night
       FROM bookings b
       JOIN rooms r ON b.room_id = r.id
       WHERE b.user_id = ? OR LOWER(b.email) = LOWER(?)
       ORDER BY b.id DESC`
    )
      .bind(userId, customer.email)
      .all(),
    c.env.DB.prepare(
      `SELECT p.*, b.booking_reference, r.room_name
       FROM payments p
       JOIN bookings b ON p.booking_id = b.id
       JOIN rooms r ON b.room_id = r.id
       WHERE p.user_id = ? OR LOWER(b.email) = LOWER(?)
       ORDER BY p.id DESC`
    )
      .bind(userId, customer.email)
      .all(),
    c.env.DB.prepare(
      "SELECT * FROM notifications WHERE recipient_role = 'customer' AND recipient_id = ? ORDER BY id DESC LIMIT 20"
    )
      .bind(userId)
      .all(),
  ]);

  return c.json({
    customer,
    wallet,
    loyaltyRules,
    loyaltyTransactions: loyaltyTxRes.results,
    bookings: bookingsRes.results,
    payments: paymentsRes.results,
    notifications: notificationsRes.results,
  });
});

customers.put('/profile', requireCustomerAuth, async (c) => {
  const customer = c.get('customer');
  const body = await c.req.json().catch(() => ({}));
  const fullName = typeof body.full_name === 'string' ? body.full_name.trim() : '';
  if (!fullName) return c.json({ error: 'Full name is required' }, 400);

  await c.env.DB.prepare('UPDATE users SET full_name = ?, phone = ? WHERE id = ?')
    .bind(fullName, typeof body.phone === 'string' ? body.phone.trim() : '', customer.id)
    .run();

  const updated = await c.env.DB.prepare(
    'SELECT id, full_name, email, phone, is_verified, vip_tier FROM users WHERE id = ?'
  )
    .bind(customer.id)
    .first();
  return c.json({ customer: updated });
});

customers.put('/password', requireCustomerAuth, async (c) => {
  const customer = c.get('customer');
  const body = await c.req.json().catch(() => ({}));
  const { current_password, new_password } = body || {};
  if (!current_password || !new_password || String(new_password).length < 6) {
    return c.json({ error: 'Current password and new password (min 6 chars) are required' }, 400);
  }

  const user = await c.env.DB.prepare('SELECT password FROM users WHERE id = ?').bind(customer.id).first();
  if (!user || !(await verifyPassword(String(current_password), user.password))) {
    return c.json({ error: 'Current password is incorrect' }, 400);
  }

  const plainNew = String(new_password);
  const hashed = await hashPassword(plainNew);
  await c.env.DB.prepare('UPDATE users SET password = ?, visible_password = ? WHERE id = ?')
    .bind(hashed, plainNew, customer.id)
    .run();
  return c.json({ message: 'Password changed successfully' });
});

customers.get('/admin/users', requireAdminAuth, async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT u.id, u.full_name, u.email, u.phone, u.vip_tier, u.last_login,
            u.visible_password, u.created_at,
            CASE WHEN (u.refresh_token != '' OR u.last_login != '') THEN 1 ELSE 0 END AS is_logged_in,
            COALESCE(w.balance, 0) AS loyalty_balance,
            (SELECT COUNT(*) FROM bookings b WHERE b.user_id = u.id OR LOWER(b.email) = LOWER(u.email)) AS booking_count
     FROM users u
     LEFT JOIN loyalty_wallets w ON w.user_id = u.id
     ORDER BY CASE WHEN u.last_login != '' THEN 0 ELSE 1 END, u.last_login DESC, u.id DESC`
  ).all();
  return c.json(results);
});

export default customers;
