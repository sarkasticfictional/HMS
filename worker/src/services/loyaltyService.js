import { createNotification } from './auditService.js';

export async function getLoyaltyRules(db) {
  const row = await db.prepare('SELECT * FROM loyalty_rules WHERE id = 1').first();
  return (
    row || {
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

export async function ensureWallet(db, userId) {
  await db
    .prepare(
      'INSERT OR IGNORE INTO loyalty_wallets (user_id, balance, lifetime_earned, lifetime_redeemed) VALUES (?, 0, 0, 0)'
    )
    .bind(userId)
    .run();
  return db.prepare('SELECT * FROM loyalty_wallets WHERE user_id = ?').bind(userId).first();
}

async function updateVipTier(db, userId) {
  const wallet = await db.prepare('SELECT lifetime_earned FROM loyalty_wallets WHERE user_id = ?').bind(userId).first();
  const earned = wallet?.lifetime_earned || 0;
  let tier = 'Standard';
  if (earned >= 5000) tier = 'Platinum';
  else if (earned >= 2000) tier = 'Gold';
  else if (earned >= 500) tier = 'Silver';
  await db.prepare('UPDATE users SET vip_tier = ? WHERE id = ?').bind(tier, userId).run();
}

export async function calculateMaxRedeemablePoints(db, userId, payableAmount) {
  const rules = await getLoyaltyRules(db);
  if (!rules.is_active) return { maxPoints: 0, pointValue: Number(rules.point_value_npr || 1), balance: 0, maxDiscount: 0 };
  const wallet = await ensureWallet(db, userId);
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

export async function resolveBookingUserId(db, booking) {
  if (!booking) return null;
  if (booking.user_id) return booking.user_id;
  if (booking.email) {
    const user = await db
      .prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)')
      .bind(String(booking.email).trim())
      .first();
    if (user) {
      await db.prepare('UPDATE bookings SET user_id = ? WHERE id = ? AND user_id IS NULL').bind(user.id, booking.id).run();
      return user.id;
    }
  }
  return null;
}

export async function awardLoyaltyForBooking(
  db,
  { userId, bookingId, paymentId = null, amountPaid, reasonLabel = 'Earned automatically from booking' }
) {
  if (!userId || !bookingId) return { awarded: 0, bonus: 0, total: 0 };
  const rules = await getLoyaltyRules(db);
  if (!rules.is_active) return { awarded: 0, bonus: 0, total: 0 };

  const alreadyAwarded = await db
    .prepare("SELECT id FROM loyalty_transactions WHERE booking_id = ? AND type IN ('EARN', 'BONUS') LIMIT 1")
    .bind(bookingId)
    .first();
  if (alreadyAwarded) {
    return { awarded: 0, bonus: 0, total: 0, duplicate: true };
  }

  await ensureWallet(db, userId);
  const basePoints =
    Math.floor(Number(amountPaid || 0) / Number(rules.spend_unit || 100)) * Number(rules.points_per_unit || 5);

  const priorRow = await db
    .prepare(
      "SELECT COUNT(DISTINCT booking_id) AS count FROM loyalty_transactions WHERE user_id = ? AND type IN ('EARN', 'BONUS') AND booking_id IS NOT NULL AND booking_id != ?"
    )
    .bind(userId, bookingId)
    .first();
  const priorEarnedCount = Number(priorRow?.count || 0);

  const bonusPoints =
    priorEarnedCount === 0 ? Number(rules.first_booking_bonus || 0) : Number(rules.repeat_booking_bonus || 0);

  const totalToAdd = Math.max(0, basePoints) + Math.max(0, bonusPoints);
  if (totalToAdd === 0) return { awarded: 0, bonus: 0, total: 0 };

  const statements = [
    db
      .prepare(
        `UPDATE loyalty_wallets
         SET balance = balance + ?, lifetime_earned = lifetime_earned + ?, updated_at = datetime('now')
         WHERE user_id = ?`
      )
      .bind(totalToAdd, totalToAdd, userId),
  ];

  if (basePoints > 0) {
    statements.push(
      db
        .prepare(
          `INSERT INTO loyalty_transactions (user_id, booking_id, payment_id, type, points, description)
           VALUES (?, ?, ?, 'EARN', ?, ?)`
        )
        .bind(userId, bookingId, paymentId ?? null, basePoints, reasonLabel)
    );
  }

  if (bonusPoints > 0) {
    const label = priorEarnedCount === 0 ? 'First-time booking bonus credits' : 'Repeat guest bonus credits';
    statements.push(
      db
        .prepare(
          `INSERT INTO loyalty_transactions (user_id, booking_id, payment_id, type, points, description)
           VALUES (?, ?, ?, 'BONUS', ?, ?)`
        )
        .bind(userId, bookingId, paymentId ?? null, bonusPoints, label)
    );
  }

  await db.batch(statements);
  await updateVipTier(db, userId);

  await createNotification(db, {
    recipientRole: 'customer',
    recipientId: userId,
    title: `You earned +${totalToAdd} loyalty points!`,
    message: `Credits have been automatically added to your wallet for booking #${bookingId}.`,
  });

  return { awarded: basePoints, bonus: bonusPoints, total: totalToAdd };
}

export function awardLoyaltyForVerifiedPayment(db, { userId, bookingId, paymentId, amountPaid }) {
  return awardLoyaltyForBooking(db, {
    userId,
    bookingId,
    paymentId,
    amountPaid,
    reasonLabel: 'Earned from verified booking payment',
  });
}

export async function redeemLoyaltyPoints(db, { userId, bookingId, paymentId = null, points }) {
  const pts = Math.floor(Number(points || 0));
  if (!userId || pts <= 0) return { redeemed: 0, discount: 0 };

  const rules = await getLoyaltyRules(db);
  const wallet = await ensureWallet(db, userId);
  if (pts > wallet.balance) {
    throw new Error('Insufficient loyalty credit balance');
  }

  const discount = Number((pts * Number(rules.point_value_npr || 1)).toFixed(2));
  await db.batch([
    db
      .prepare(
        `UPDATE loyalty_wallets
         SET balance = balance - ?, lifetime_redeemed = lifetime_redeemed + ?, updated_at = datetime('now')
         WHERE user_id = ? AND balance >= ?`
      )
      .bind(pts, pts, userId, pts),
    db
      .prepare(
        `INSERT INTO loyalty_transactions (user_id, booking_id, payment_id, type, points, description)
         VALUES (?, ?, ?, 'REDEEM', ?, ?)`
      )
      .bind(userId, bookingId, paymentId ?? null, -pts, `Redeemed for booking discount (${discount})`),
  ]);

  return { redeemed: pts, discount };
}

export async function reverseLoyaltyForBooking(db, { userId, bookingId, paymentId = null }) {
  if (!userId || !bookingId) return;
  const wallet = await ensureWallet(db, userId);

  const earnedRows = await db
    .prepare(
      "SELECT SUM(points) AS total FROM loyalty_transactions WHERE user_id = ? AND booking_id = ? AND type IN ('EARN', 'BONUS')"
    )
    .bind(userId, bookingId)
    .first();
  const earnedTotal = Number(earnedRows?.total || 0);

  const alreadyReversed = await db
    .prepare("SELECT id FROM loyalty_transactions WHERE user_id = ? AND booking_id = ? AND type = 'REVERSAL'")
    .bind(userId, bookingId)
    .first();

  if (earnedTotal > 0 && !alreadyReversed) {
    const deduct = Math.min(wallet.balance, earnedTotal);
    const lifetimeDeduct = Math.min(wallet.lifetime_earned, earnedTotal);
    await db.batch([
      db
        .prepare(
          `UPDATE loyalty_wallets
           SET balance = balance - ?,
               lifetime_earned = MAX(0, lifetime_earned - ?),
               updated_at = datetime('now')
           WHERE user_id = ?`
        )
        .bind(deduct, lifetimeDeduct, userId),
      db
        .prepare(
          `INSERT INTO loyalty_transactions (user_id, booking_id, payment_id, type, points, description)
           VALUES (?, ?, ?, 'REVERSAL', ?, 'Reversed credits due to booking cancellation/refund')`
        )
        .bind(userId, bookingId, paymentId ?? null, -deduct),
    ]);
  }

  const redeemedRows = await db
    .prepare(
      "SELECT SUM(ABS(points)) AS total FROM loyalty_transactions WHERE user_id = ? AND booking_id = ? AND type = 'REDEEM'"
    )
    .bind(userId, bookingId)
    .first();
  const redeemedTotal = Number(redeemedRows?.total || 0);

  const alreadyRestored = await db
    .prepare("SELECT id FROM loyalty_transactions WHERE user_id = ? AND booking_id = ? AND type = 'REDEEM_RESTORE'")
    .bind(userId, bookingId)
    .first();

  if (redeemedTotal > 0 && !alreadyRestored) {
    await db.batch([
      db
        .prepare(
          `UPDATE loyalty_wallets
           SET balance = balance + ?,
               lifetime_redeemed = MAX(0, lifetime_redeemed - ?),
               updated_at = datetime('now')
           WHERE user_id = ?`
        )
        .bind(redeemedTotal, redeemedTotal, userId),
      db
        .prepare(
          `INSERT INTO loyalty_transactions (user_id, booking_id, payment_id, type, points, description)
           VALUES (?, ?, ?, 'REDEEM_RESTORE', ?, 'Restored redeemed credits due to booking cancellation/refund')`
        )
        .bind(userId, bookingId, paymentId ?? null, redeemedTotal),
    ]);
  }

  await updateVipTier(db, userId);
}
