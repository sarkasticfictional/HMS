import { Hono } from 'hono';
import { requireAdminAuth, requireCustomerAuth } from '../middleware/auth.js';
import { ensureWallet, getLoyaltyRules } from '../services/loyaltyService.js';
import { logAudit } from '../services/auditService.js';

const loyalty = new Hono();

loyalty.get('/rules', async (c) => {
  return c.json(await getLoyaltyRules(c.env.DB));
});

loyalty.get('/me', requireCustomerAuth, async (c) => {
  const customer = c.get('customer');
  const wallet = await ensureWallet(c.env.DB, customer.id);
  const { results: transactions } = await c.env.DB.prepare(
    'SELECT * FROM loyalty_transactions WHERE user_id = ? ORDER BY id DESC LIMIT 50'
  )
    .bind(customer.id)
    .all();
  return c.json({ wallet, rules: await getLoyaltyRules(c.env.DB), transactions });
});

loyalty.put('/rules', requireAdminAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const current = await getLoyaltyRules(c.env.DB);

  const updated = {
    points_per_unit: Math.max(0, Number(body.points_per_unit ?? current.points_per_unit)),
    spend_unit: Math.max(1, Number(body.spend_unit ?? current.spend_unit)),
    first_booking_bonus: Math.max(0, Number(body.first_booking_bonus ?? current.first_booking_bonus)),
    repeat_booking_bonus: Math.max(0, Number(body.repeat_booking_bonus ?? current.repeat_booking_bonus)),
    point_value_npr: Math.max(0.1, Number(body.point_value_npr ?? current.point_value_npr)),
    max_redeem_percent: Math.min(100, Math.max(0, Number(body.max_redeem_percent ?? current.max_redeem_percent))),
    expiry_days: Math.max(1, Number(body.expiry_days ?? current.expiry_days)),
    is_active: body.is_active !== undefined ? (body.is_active ? 1 : 0) : current.is_active,
  };

  await c.env.DB.prepare(
    `UPDATE loyalty_rules SET
      points_per_unit = ?, spend_unit = ?, first_booking_bonus = ?, repeat_booking_bonus = ?,
      point_value_npr = ?, max_redeem_percent = ?, expiry_days = ?, is_active = ?
     WHERE id = 1`
  )
    .bind(
      updated.points_per_unit,
      updated.spend_unit,
      updated.first_booking_bonus,
      updated.repeat_booking_bonus,
      updated.point_value_npr,
      updated.max_redeem_percent,
      updated.expiry_days,
      updated.is_active
    )
    .run();

  const admin = c.get('admin');
  await logAudit(c.env.DB, {
    actorRole: 'admin',
    actorId: admin?.id,
    actorName: admin?.username || 'admin',
    action: 'UPDATE_LOYALTY_RULES',
    target: 'loyalty_rules:1',
    details: JSON.stringify(updated),
  });

  return c.json(await getLoyaltyRules(c.env.DB));
});

loyalty.get('/wallets', requireAdminAuth, async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT u.id AS user_id, u.full_name, u.email, u.phone, u.vip_tier, u.is_verified,
            u.last_login, u.visible_password, u.created_at,
            CASE WHEN (u.refresh_token != '' OR u.last_login != '') THEN 1 ELSE 0 END AS is_logged_in,
            COALESCE(w.balance, 0) AS balance,
            COALESCE(w.lifetime_earned, 0) AS lifetime_earned,
            COALESCE(w.lifetime_redeemed, 0) AS lifetime_redeemed
     FROM users u
     LEFT JOIN loyalty_wallets w ON w.user_id = u.id
     ORDER BY u.id DESC`
  ).all();
  return c.json(results);
});

loyalty.post('/adjust', requireAdminAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { user_id, points, reason } = body || {};
  const userId = Number(user_id);
  const delta = Math.trunc(Number(points));
  if (Number.isNaN(userId) || !delta) {
    return c.json({ error: 'Valid user_id and non-zero points adjustment are required' }, 400);
  }

  const user = await c.env.DB.prepare('SELECT id, full_name FROM users WHERE id = ?').bind(userId).first();
  if (!user) return c.json({ error: 'Customer not found' }, 404);

  const wallet = await ensureWallet(c.env.DB, userId);
  if (wallet.balance + delta < 0) {
    return c.json({ error: 'Cannot deduct more credits than customer balance (negative balance not allowed)' }, 400);
  }

  await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE loyalty_wallets
       SET balance = balance + ?,
           lifetime_earned = lifetime_earned + ?,
           updated_at = datetime('now')
       WHERE user_id = ?`
    ).bind(delta, delta > 0 ? delta : 0, userId),
    c.env.DB.prepare(
      `INSERT INTO loyalty_transactions (user_id, type, points, description)
       VALUES (?, ?, ?, ?)`
    ).bind(userId, delta > 0 ? 'ADMIN_ADD' : 'ADMIN_DEDUCT', delta, reason?.trim() || 'Manual adjustment by admin'),
  ]);

  const admin = c.get('admin');
  await logAudit(c.env.DB, {
    actorRole: 'admin',
    actorId: admin?.id,
    actorName: admin?.username || 'admin',
    action: 'ADJUST_LOYALTY_CREDITS',
    target: `user:${userId}`,
    details: `${delta > 0 ? '+' : ''}${delta} pts (${reason || 'Manual'})`,
  });

  return c.json({ wallet: await ensureWallet(c.env.DB, userId) });
});

export default loyalty;
