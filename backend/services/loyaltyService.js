import db from '../config/db.js';
import { createNotification } from './auditService.js';
import { syncRegisteredUsersFile } from './userFileStore.js';

export function getLoyaltyRules() {
  return (
    db.prepare('SELECT * FROM loyalty_rules WHERE id = 1').get() || {
      points_per_unit: 5,
      spend_unit: 100,
      first_booking_bonus: 100,
      repeat_booking_bonus: 50,
      point_value_npr: 1,
      max_redeem_percent: 30,
      expiry_days: 365,
      is_active: 1,
    }
  );
}

export function ensureWallet(userId) {
  db.prepare(
    'INSERT OR IGNORE INTO loyalty_wallets (user_id, balance, lifetime_earned, lifetime_redeemed) VALUES (?, 0, 0, 0)'
  ).run(userId);
  return db.prepare('SELECT * FROM loyalty_wallets WHERE user_id = ?').get(userId);
}

function updateVipTier(userId) {
  const wallet = db.prepare('SELECT lifetime_earned FROM loyalty_wallets WHERE user_id = ?').get(userId);
  const earned = wallet?.lifetime_earned || 0;
  let tier = 'Standard';
  if (earned >= 5000) tier = 'Platinum';
  else if (earned >= 2000) tier = 'Gold';
  else if (earned >= 500) tier = 'Silver';
  db.prepare('UPDATE users SET vip_tier = ? WHERE id = ?').run(tier, userId);
  syncRegisteredUsersFile();
}

export function calculateMaxRedeemablePoints(userId, payableAmount) {
  const rules = getLoyaltyRules();
  if (!rules.is_active) return { maxPoints: 0, pointValue: rules.point_value_npr, balance: 0 };
  const wallet = ensureWallet(userId);
  const maxDiscount = (payableAmount * Number(rules.max_redeem_percent || 30)) / 100;
  const maxPointsByRule = Math.floor(maxDiscount / Number(rules.point_value_npr || 1));
  const maxPoints = Math.max(0, Math.min(wallet.balance, maxPointsByRule));
  return {
    balance: wallet.balance,
    maxPoints,
    pointValue: Number(rules.point_value_npr || 1),
    maxDiscount: Number((maxPoints * Number(rules.point_value_npr || 1)).toFixed(2)),
  };
}

export function resolveBookingUserId(booking) {
  if (!booking) return null;
  if (booking.user_id) return booking.user_id;
  if (booking.email) {
    const user = db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').get(String(booking.email).trim());
    if (user) {
      db.prepare('UPDATE bookings SET user_id = ? WHERE id = ? AND user_id IS NULL').run(user.id, booking.id);
      return user.id;
    }
  }
  return null;
}

export function awardLoyaltyForBooking({ userId, bookingId, paymentId = null, amountPaid, reasonLabel = 'Earned automatically from booking' }) {
  if (!userId || !bookingId) return { awarded: 0, bonus: 0, total: 0 };
  const rules = getLoyaltyRules();
  if (!rules.is_active) return { awarded: 0, bonus: 0, total: 0 };

  // Idempotency guard: prevent awarding credits multiple times for the same booking or payment
  const alreadyAwarded = db
    .prepare("SELECT id FROM loyalty_transactions WHERE booking_id = ? AND type IN ('EARN', 'BONUS') LIMIT 1")
    .get(bookingId);
  if (alreadyAwarded) {
    return { awarded: 0, bonus: 0, total: 0, duplicate: true };
  }

  ensureWallet(userId);
  const basePoints = Math.floor(Number(amountPaid || 0) / Number(rules.spend_unit || 100)) * Number(rules.points_per_unit || 5);

  // Check if this is customer's first rewarded booking
  const priorEarnedCount = db
    .prepare(
      "SELECT COUNT(DISTINCT booking_id) AS count FROM loyalty_transactions WHERE user_id = ? AND type IN ('EARN', 'BONUS') AND booking_id IS NOT NULL AND booking_id != ?"
    )
    .get(userId, bookingId).count;

  const bonusPoints =
    priorEarnedCount === 0
      ? Number(rules.first_booking_bonus || 0)
      : Number(rules.repeat_booking_bonus || 0);

  const totalToAdd = Math.max(0, basePoints) + Math.max(0, bonusPoints);
  if (totalToAdd === 0) return { awarded: 0, bonus: 0, total: 0 };

  db.prepare(`
    UPDATE loyalty_wallets
    SET balance = balance + ?, lifetime_earned = lifetime_earned + ?, updated_at = datetime('now')
    WHERE user_id = ?
  `).run(totalToAdd, totalToAdd, userId);

  if (basePoints > 0) {
    db.prepare(`
      INSERT INTO loyalty_transactions (user_id, booking_id, payment_id, type, points, description)
      VALUES (?, ?, ?, 'EARN', ?, ?)
    `).run(userId, bookingId, paymentId, basePoints, reasonLabel);
  }

  if (bonusPoints > 0) {
    const label = priorEarnedCount === 0 ? 'First-time booking bonus credits' : 'Repeat guest bonus credits';
    db.prepare(`
      INSERT INTO loyalty_transactions (user_id, booking_id, payment_id, type, points, description)
      VALUES (?, ?, ?, 'BONUS', ?, ?)
    `).run(userId, bookingId, paymentId, bonusPoints, label);
  }

  updateVipTier(userId);

  createNotification({
    recipientRole: 'customer',
    recipientId: userId,
    title: `You earned +${totalToAdd} loyalty points!`,
    message: `Credits have been automatically added to your wallet for booking #${bookingId}.`,
  });

  return { awarded: basePoints, bonus: bonusPoints, total: totalToAdd };
}

export function awardLoyaltyForVerifiedPayment({ userId, bookingId, paymentId, amountPaid }) {
  return awardLoyaltyForBooking({
    userId,
    bookingId,
    paymentId,
    amountPaid,
    reasonLabel: 'Earned from verified booking payment',
  });
}

export function redeemLoyaltyPoints({ userId, bookingId, paymentId = null, points }) {
  const pts = Math.floor(Number(points || 0));
  if (!userId || pts <= 0) return { redeemed: 0, discount: 0 };

  const rules = getLoyaltyRules();
  const wallet = ensureWallet(userId);
  if (pts > wallet.balance) {
    throw new Error('Insufficient loyalty credit balance');
  }

  db.prepare(`
    UPDATE loyalty_wallets
    SET balance = balance - ?, lifetime_redeemed = lifetime_redeemed + ?, updated_at = datetime('now')
    WHERE user_id = ? AND balance >= ?
  `).run(pts, pts, userId, pts);

  const discount = Number((pts * Number(rules.point_value_npr || 1)).toFixed(2));
  db.prepare(`
    INSERT INTO loyalty_transactions (user_id, booking_id, payment_id, type, points, description)
    VALUES (?, ?, ?, 'REDEEM', ?, ?)
  `).run(userId, bookingId, paymentId, -pts, `Redeemed for booking discount (${discount})`);

  return { redeemed: pts, discount };
}

export function reverseLoyaltyForBooking({ userId, bookingId, paymentId = null }) {
  if (!userId || !bookingId) return;
  const wallet = ensureWallet(userId);

  // Reverse EARN/BONUS credits awarded for this booking/payment
  const earnedRows = db
    .prepare(
      "SELECT SUM(points) AS total FROM loyalty_transactions WHERE user_id = ? AND booking_id = ? AND type IN ('EARN', 'BONUS')"
    )
    .get(userId, bookingId);
  const earnedTotal = Number(earnedRows?.total || 0);

  const alreadyReversed = db
    .prepare("SELECT id FROM loyalty_transactions WHERE user_id = ? AND booking_id = ? AND type = 'REVERSAL'")
    .get(userId, bookingId);

  if (earnedTotal > 0 && !alreadyReversed) {
    const deduct = Math.min(wallet.balance, earnedTotal);
    const lifetimeDeduct = Math.min(wallet.lifetime_earned, earnedTotal);
    db.prepare(`
      UPDATE loyalty_wallets
      SET balance = balance - ?,
          lifetime_earned = MAX(0, lifetime_earned - ?),
          updated_at = datetime('now')
      WHERE user_id = ?
    `).run(deduct, lifetimeDeduct, userId);

    db.prepare(`
      INSERT INTO loyalty_transactions (user_id, booking_id, payment_id, type, points, description)
      VALUES (?, ?, ?, 'REVERSAL', ?, 'Reversed credits due to booking cancellation/refund')
    `).run(userId, bookingId, paymentId, -deduct);
  }

  // Restore REDEEM credits if customer redeemed points on this booking
  const redeemedRows = db
    .prepare(
      "SELECT SUM(ABS(points)) AS total FROM loyalty_transactions WHERE user_id = ? AND booking_id = ? AND type = 'REDEEM'"
    )
    .get(userId, bookingId);
  const redeemedTotal = Number(redeemedRows?.total || 0);

  const alreadyRestored = db
    .prepare("SELECT id FROM loyalty_transactions WHERE user_id = ? AND booking_id = ? AND type = 'REDEEM_RESTORE'")
    .get(userId, bookingId);

  if (redeemedTotal > 0 && !alreadyRestored) {
    db.prepare(`
      UPDATE loyalty_wallets
      SET balance = balance + ?,
          lifetime_redeemed = MAX(0, lifetime_redeemed - ?),
          updated_at = datetime('now')
      WHERE user_id = ?
    `).run(redeemedTotal, redeemedTotal, userId);

    db.prepare(`
      INSERT INTO loyalty_transactions (user_id, booking_id, payment_id, type, points, description)
      VALUES (?, ?, ?, 'REDEEM_RESTORE', ?, 'Restored redeemed credits due to booking cancellation/refund')
    `).run(userId, bookingId, paymentId, redeemedTotal);
  }

  updateVipTier(userId);
}
