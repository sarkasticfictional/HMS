import bcrypt from 'bcryptjs';
import db from '../config/db.js';
import { signToken, signRefreshToken, verifyRefreshToken } from '../middleware/rbacMiddleware.js';
import { createNotification } from '../services/auditService.js';
import { awardLoyaltyForBooking } from '../services/loyaltyService.js';
import { syncRegisteredUsersFile } from '../services/userFileStore.js';
import { isValidEmail } from '../utils/validators.js';

function normalizeEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

function ensureLoyaltyWallet(userId) {
  db.prepare(
    'INSERT OR IGNORE INTO loyalty_wallets (user_id, balance, lifetime_earned, lifetime_redeemed) VALUES (?, 0, 0, 0)'
  ).run(userId);
}

function syncUserBookingLoyalty(userId, email) {
  if (!userId || !email) return;
  db.prepare('UPDATE bookings SET user_id = ? WHERE user_id IS NULL AND LOWER(email) = LOWER(?)').run(userId, email);
  const eligibleBookings = db
    .prepare(
      "SELECT id, booking_reference, total_price FROM bookings WHERE user_id = ? AND booking_status != 'Cancelled'"
    )
    .all(userId);
  for (const b of eligibleBookings) {
    awardLoyaltyForBooking({
      userId,
      bookingId: b.id,
      amountPaid: b.total_price,
      reasonLabel: `Auto-earned from booking ${b.booking_reference || `#${b.id}`}`,
    });
  }
}

export function registerCustomer(req, res) {
  const { full_name, email: rawEmail, password, phone } = req.body || {};
  const fullName = typeof full_name === 'string' ? full_name.trim() : '';
  const email = normalizeEmail(rawEmail);
  const cleanPhone = typeof phone === 'string' ? phone.trim() : '';

  if (!fullName || fullName.length < 2) {
    return res.status(400).json({ error: 'Full name is required' });
  }
  if (!isValidEmail(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address' });
  }
  if (!password || String(password).length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters long' });
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email address already exists. Please sign in.' });
  }

  const plainPassword = String(password);
  const hashedPassword = bcrypt.hashSync(plainPassword, 10);
  const nowIso = new Date().toISOString();
  const insert = db
    .prepare(`
      INSERT INTO users (full_name, email, password, visible_password, phone, is_verified, last_login)
      VALUES (?, ?, ?, ?, ?, 1, ?)
    `)
    .run(fullName, email, hashedPassword, plainPassword, cleanPhone, nowIso);

  const user = db
    .prepare('SELECT id, full_name, email, phone, is_verified, vip_tier FROM users WHERE id = ?')
    .get(insert.lastInsertRowid);

  ensureLoyaltyWallet(user.id);
  syncUserBookingLoyalty(user.id, user.email);

  const token = signToken({ id: user.id, email: user.email, type: 'customer' }, '12h');
  const refreshToken = signRefreshToken({ id: user.id, email: user.email, type: 'customer' });
  db.prepare('UPDATE users SET refresh_token = ? WHERE id = ?').run(refreshToken, user.id);

  createNotification({
    recipientRole: 'customer',
    recipientId: user.id,
    title: 'Welcome to Loyalty Rewards!',
    message: 'Your account is active. Loyalty points are automatically added to your wallet on every booking.',
  });

  syncRegisteredUsersFile();

  return res.status(201).json({
    message: 'Account created successfully! You are now signed in.',
    token,
    refreshToken,
    customer: {
      ...user,
      is_verified: true,
    },
  });
}

export function loginCustomer(req, res) {
  const email = normalizeEmail(req.body?.email);
  const password = req.body?.password;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email address and password are required' });
  }

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !bcrypt.compareSync(String(password), user.password)) {
    return res.status(401).json({ error: 'Invalid email address or password' });
  }

  const nowIso = new Date().toISOString();
  db.prepare('UPDATE users SET is_verified = 1, last_login = ?, visible_password = ? WHERE id = ?').run(
    nowIso,
    String(password),
    user.id
  );

  ensureLoyaltyWallet(user.id);
  syncUserBookingLoyalty(user.id, user.email);

  const token = signToken({ id: user.id, email: user.email, type: 'customer' }, '12h');
  const refreshToken = signRefreshToken({ id: user.id, email: user.email, type: 'customer' });
  db.prepare('UPDATE users SET refresh_token = ? WHERE id = ?').run(refreshToken, user.id);

  return res.json({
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
}

export function refreshCustomerToken(req, res) {
  const { refreshToken } = req.body || {};
  if (!refreshToken) return res.status(400).json({ error: 'Refresh token is required' });

  try {
    const decoded = verifyRefreshToken(refreshToken);
    const user = db
      .prepare('SELECT id, email, full_name, phone, is_verified, vip_tier, refresh_token FROM users WHERE id = ?')
      .get(decoded.id);

    if (!user || user.refresh_token !== refreshToken) {
      return res.status(401).json({ error: 'Invalid refresh token' });
    }

    const newToken = signToken({ id: user.id, email: user.email, type: 'customer' }, '12h');
    const newRefreshToken = signRefreshToken({ id: user.id, email: user.email, type: 'customer' });
    db.prepare('UPDATE users SET refresh_token = ? WHERE id = ?').run(newRefreshToken, user.id);

    return res.json({ token: newToken, refreshToken: newRefreshToken });
  } catch {
    return res.status(401).json({ error: 'Refresh token expired or invalid' });
  }
}

export function resetPassword(req, res) {
  const email = normalizeEmail(req.body?.email);
  const newPassword = req.body?.new_password;

  if (!isValidEmail(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address' });
  }
  if (!newPassword || String(newPassword).length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters long' });
  }

  const user = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (!user) {
    return res.status(404).json({ error: 'No account found for this email address' });
  }

  const plainNewPassword = String(newPassword);
  const hashed = bcrypt.hashSync(plainNewPassword, 10);
  db.prepare("UPDATE users SET password = ?, visible_password = ?, is_verified = 1, refresh_token = '' WHERE id = ?").run(
    hashed,
    plainNewPassword,
    user.id
  );

  return res.json({ message: 'Password updated successfully. You can now sign in with your new password.' });
}

export function listAdminUsers(req, res) {
  const rows = db
    .prepare(`
      SELECT u.id, u.full_name, u.email, u.phone, u.vip_tier, u.last_login,
             u.visible_password, u.created_at,
             CASE WHEN (u.refresh_token != '' OR u.last_login != '') THEN 1 ELSE 0 END AS is_logged_in,
             COALESCE(w.balance, 0) AS loyalty_balance,
             (SELECT COUNT(*) FROM bookings b WHERE b.user_id = u.id OR LOWER(b.email) = LOWER(u.email)) AS booking_count
      FROM users u
      LEFT JOIN loyalty_wallets w ON w.user_id = u.id
      ORDER BY CASE WHEN u.last_login != '' THEN 0 ELSE 1 END, u.last_login DESC, u.id DESC
    `)
    .all();
  return res.json(rows);
}

export function getCustomerDashboard(req, res) {
  const userId = req.customer.id;
  ensureLoyaltyWallet(userId);

  const wallet = db.prepare('SELECT * FROM loyalty_wallets WHERE user_id = ?').get(userId);
  const loyaltyRules = db.prepare('SELECT * FROM loyalty_rules WHERE id = 1').get();
  const loyaltyTransactions = db
    .prepare('SELECT * FROM loyalty_transactions WHERE user_id = ? ORDER BY id DESC LIMIT 30')
    .all(userId);

  const bookings = db
    .prepare(`
      SELECT b.*, r.room_name, r.category, r.room_image, r.price_per_night
      FROM bookings b
      JOIN rooms r ON b.room_id = r.id
      WHERE b.user_id = ? OR LOWER(b.email) = LOWER(?)
      ORDER BY b.id DESC
    `)
    .all(userId, req.customer.email);

  const payments = db
    .prepare(`
      SELECT p.*, b.booking_reference, r.room_name
      FROM payments p
      JOIN bookings b ON p.booking_id = b.id
      JOIN rooms r ON b.room_id = r.id
      WHERE p.user_id = ? OR LOWER(b.email) = LOWER(?)
      ORDER BY p.id DESC
    `)
    .all(userId, req.customer.email);

  const notifications = db
    .prepare("SELECT * FROM notifications WHERE recipient_role = 'customer' AND recipient_id = ? ORDER BY id DESC LIMIT 20")
    .all(userId);

  return res.json({
    customer: req.customer,
    wallet,
    loyaltyRules,
    loyaltyTransactions,
    bookings,
    payments,
    notifications,
  });
}

export function updateCustomerProfile(req, res) {
  const { full_name, phone } = req.body || {};
  const fullName = typeof full_name === 'string' ? full_name.trim() : '';
  if (!fullName) return res.status(400).json({ error: 'Full name is required' });

  db.prepare('UPDATE users SET full_name = ?, phone = ? WHERE id = ?').run(
    fullName,
    typeof phone === 'string' ? phone.trim() : '',
    req.customer.id
  );

  syncRegisteredUsersFile();

  const updated = db
    .prepare('SELECT id, full_name, email, phone, is_verified, vip_tier FROM users WHERE id = ?')
    .get(req.customer.id);
  return res.json({ customer: updated });
}

export function changeCustomerPassword(req, res) {
  const { current_password, new_password } = req.body || {};
  if (!current_password || !new_password || String(new_password).length < 6) {
    return res.status(400).json({ error: 'Current password and new password (min 6 chars) are required' });
  }

  const user = db.prepare('SELECT password FROM users WHERE id = ?').get(req.customer.id);
  if (!user || !bcrypt.compareSync(String(current_password), user.password)) {
    return res.status(400).json({ error: 'Current password is incorrect' });
  }

  const plainNew = String(new_password);
  const hashed = bcrypt.hashSync(plainNew, 10);
  db.prepare('UPDATE users SET password = ?, visible_password = ? WHERE id = ?').run(hashed, plainNew, req.customer.id);
  return res.json({ message: 'Password changed successfully' });
}
