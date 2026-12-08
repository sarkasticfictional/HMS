import { Router } from 'express';
import db from '../config/db.js';
import { requireAdminAuth } from '../middleware/authMiddleware.js';
import { requireCustomerAuth } from '../middleware/rbacMiddleware.js';
import { ensureWallet, getLoyaltyRules } from '../services/loyaltyService.js';
import { logAudit } from '../services/auditService.js';

const router = Router();

// Public/Customer loyalty rules
router.get('/rules', (req, res) => {
  return res.json(getLoyaltyRules());
});

// Customer wallet & ledger
router.get('/me', requireCustomerAuth, (req, res) => {
  const wallet = ensureWallet(req.customer.id);
  const transactions = db
    .prepare('SELECT * FROM loyalty_transactions WHERE user_id = ? ORDER BY id DESC LIMIT 50')
    .all(req.customer.id);
  return res.json({ wallet, rules: getLoyaltyRules(), transactions });
});

// Admin: update loyalty rules
router.put('/rules', requireAdminAuth, (req, res) => {
  const body = req.body || {};
  const current = getLoyaltyRules();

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

  db.prepare(`
    UPDATE loyalty_rules SET
      points_per_unit = ?, spend_unit = ?, first_booking_bonus = ?, repeat_booking_bonus = ?,
      point_value_npr = ?, max_redeem_percent = ?, expiry_days = ?, is_active = ?
    WHERE id = 1
  `).run(
    updated.points_per_unit,
    updated.spend_unit,
    updated.first_booking_bonus,
    updated.repeat_booking_bonus,
    updated.point_value_npr,
    updated.max_redeem_percent,
    updated.expiry_days,
    updated.is_active
  );

  logAudit({
    actorRole: 'admin',
    actorId: req.admin?.id,
    actorName: req.admin?.username || 'admin',
    action: 'UPDATE_LOYALTY_RULES',
    target: 'loyalty_rules:1',
    details: JSON.stringify(updated),
  });

  return res.json(getLoyaltyRules());
});

// Admin: list customer wallets (includes login status & demo password for Admin portal)
router.get('/wallets', requireAdminAuth, (req, res) => {
  const rows = db.prepare(`
    SELECT u.id AS user_id, u.full_name, u.email, u.phone, u.vip_tier, u.is_verified,
           u.last_login, u.visible_password, u.created_at,
           CASE WHEN (u.refresh_token != '' OR u.last_login != '') THEN 1 ELSE 0 END AS is_logged_in,
           COALESCE(w.balance, 0) AS balance,
           COALESCE(w.lifetime_earned, 0) AS lifetime_earned,
           COALESCE(w.lifetime_redeemed, 0) AS lifetime_redeemed
    FROM users u
    LEFT JOIN loyalty_wallets w ON w.user_id = u.id
    ORDER BY u.id DESC
  `).all();
  return res.json(rows);
});

// Admin: manually add or deduct credits
router.post('/adjust', requireAdminAuth, (req, res) => {
  const { user_id, points, reason } = req.body || {};
  const userId = Number(user_id);
  const delta = Math.trunc(Number(points));
  if (Number.isNaN(userId) || !delta) {
    return res.status(400).json({ error: 'Valid user_id and non-zero points adjustment are required' });
  }

  const user = db.prepare('SELECT id, full_name FROM users WHERE id = ?').get(userId);
  if (!user) return res.status(404).json({ error: 'Customer not found' });

  const wallet = ensureWallet(userId);
  if (wallet.balance + delta < 0) {
    return res.status(400).json({ error: 'Cannot deduct more credits than customer balance (negative balance not allowed)' });
  }

  db.prepare(`
    UPDATE loyalty_wallets
    SET balance = balance + ?,
        lifetime_earned = lifetime_earned + ?,
        updated_at = datetime('now')
    WHERE user_id = ?
  `).run(delta, delta > 0 ? delta : 0, userId);

  db.prepare(`
    INSERT INTO loyalty_transactions (user_id, type, points, description)
    VALUES (?, ?, ?, ?)
  `).run(userId, delta > 0 ? 'ADMIN_ADD' : 'ADMIN_DEDUCT', delta, reason?.trim() || 'Manual adjustment by admin');

  logAudit({
    actorRole: 'admin',
    actorId: req.admin?.id,
    actorName: req.admin?.username || 'admin',
    action: 'ADJUST_LOYALTY_CREDITS',
    target: `user:${userId}`,
    details: `${delta > 0 ? '+' : ''}${delta} pts (${reason || 'Manual'})`,
  });

  return res.json({ wallet: ensureWallet(userId) });
});

export default router;
