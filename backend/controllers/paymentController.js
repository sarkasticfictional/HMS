import crypto from 'node:crypto';
import db from '../config/db.js';
import { hasOverlappingConfirmedBooking } from './roomController.js';
import {
  awardLoyaltyForVerifiedPayment,
  calculateMaxRedeemablePoints,
  redeemLoyaltyPoints,
  reverseLoyaltyForBooking,
} from '../services/loyaltyService.js';
import { generateBookingQrDataUrl, streamBookingInvoicePdf } from '../services/invoiceService.js';
import { sendTransactionalEmailSafe } from '../services/emailService.js';
import { logAudit, createNotification } from '../services/auditService.js';

function getPaymentSettingsRow() {
  return db.prepare('SELECT * FROM payment_settings WHERE id = 1').get();
}

function getGatewayCapabilities() {
  return {
    khalti_configured: Boolean(process.env.KHALTI_SECRET_KEY?.trim()),
    esewa_configured: Boolean(process.env.ESEWA_PRODUCT_CODE?.trim() && process.env.ESEWA_SECRET_KEY?.trim()),
    stripe_configured: Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
    paypal_configured: Boolean(process.env.PAYPAL_CLIENT_ID?.trim() && process.env.PAYPAL_CLIENT_SECRET?.trim()),
  };
}

export function getPaymentSettings(req, res) {
  const settings = getPaymentSettingsRow();
  return res.json({
    ...settings,
    capabilities: getGatewayCapabilities(),
  });
}

export function updatePaymentSettings(req, res) {
  const existing = getPaymentSettingsRow();
  const body = req.body || {};

  db.prepare(`
    UPDATE payment_settings SET
      banner_image = ?,
      payment_image = ?,
      qr_image = ?,
      instructions = ?,
      bank_details = ?,
      notice = ?,
      khalti_enabled = ?,
      esewa_enabled = ?,
      bank_qr_enabled = ?,
      stripe_enabled = ?,
      paypal_enabled = ?,
      updated_at = datetime('now')
    WHERE id = 1
  `).run(
    body.banner_image !== undefined ? String(body.banner_image).trim() : existing.banner_image,
    body.payment_image !== undefined ? String(body.payment_image).trim() : existing.payment_image,
    body.qr_image !== undefined ? String(body.qr_image).trim() : existing.qr_image,
    body.instructions !== undefined ? String(body.instructions) : existing.instructions,
    body.bank_details !== undefined ? String(body.bank_details) : existing.bank_details,
    body.notice !== undefined ? String(body.notice) : existing.notice,
    body.khalti_enabled !== undefined ? (body.khalti_enabled ? 1 : 0) : existing.khalti_enabled,
    body.esewa_enabled !== undefined ? (body.esewa_enabled ? 1 : 0) : existing.esewa_enabled,
    body.bank_qr_enabled !== undefined ? (body.bank_qr_enabled ? 1 : 0) : existing.bank_qr_enabled,
    body.stripe_enabled !== undefined ? (body.stripe_enabled ? 1 : 0) : existing.stripe_enabled,
    body.paypal_enabled !== undefined ? (body.paypal_enabled ? 1 : 0) : existing.paypal_enabled
  );

  logAudit({
    actorRole: 'admin',
    actorId: req.admin?.id,
    actorName: req.admin?.username || 'admin',
    action: 'UPDATE_PAYMENT_SETTINGS',
    target: 'payment_settings:1',
  });

  return res.json({ ...getPaymentSettingsRow(), capabilities: getGatewayCapabilities() });
}

function validateCouponInternal(code, baseAmount) {
  if (!code || typeof code !== 'string' || !code.trim()) return null;
  const coupon = db
    .prepare('SELECT * FROM coupons WHERE UPPER(code) = UPPER(?) AND is_active = 1')
    .get(code.trim());
  if (!coupon) throw new Error('Invalid or inactive coupon code');
  if (coupon.expires_at && coupon.expires_at < new Date().toISOString().split('T')[0]) {
    throw new Error('This coupon has expired');
  }
  if (coupon.used_count >= coupon.max_uses) {
    throw new Error('This coupon has reached its maximum usage limit');
  }
  if (baseAmount < Number(coupon.min_booking_amount || 0)) {
    throw new Error(`Minimum booking amount of ${coupon.min_booking_amount} is required for this coupon`);
  }

  const discount =
    coupon.discount_type === 'percentage'
      ? Number(((baseAmount * Number(coupon.discount_value)) / 100).toFixed(2))
      : Math.min(baseAmount, Number(coupon.discount_value));

  return { coupon, discount };
}

export function previewCoupon(req, res) {
  const { code, amount } = req.body || {};
  try {
    const result = validateCouponInternal(code, Number(amount || 0));
    if (!result) return res.status(400).json({ error: 'Please enter a coupon code' });
    return res.json({
      valid: true,
      code: result.coupon.code,
      discount_type: result.coupon.discount_type,
      discount_value: result.coupon.discount_value,
      discount_amount: result.discount,
    });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
}

export function getPaymentSummaryForBooking(req, res) {
  const bookingId = Number(req.params.bookingId);
  if (Number.isNaN(bookingId)) return res.status(400).json({ error: 'Invalid booking ID' });

  const booking = db
    .prepare(`
      SELECT b.*, r.room_name, r.category, r.room_image, r.price_per_night, r.capacity
      FROM bookings b
      JOIN rooms r ON b.room_id = r.id
      WHERE b.id = ?
    `)
    .get(bookingId);

  if (!booking) return res.status(404).json({ error: 'Booking not found' });

  const hotelSettings = db.prepare('SELECT currency, tax_percentage, hotel_name FROM hotel_settings WHERE id = 1').get();
  const paymentSettings = getPaymentSettingsRow();
  const subtotal = Number(booking.subtotal || booking.price_per_night * booking.number_of_nights);
  const taxAmount =
    Number(booking.tax_amount) ||
    Number(((subtotal * Number(hotelSettings?.tax_percentage || 0)) / 100).toFixed(2));
  const baseTotal = Number((subtotal + taxAmount).toFixed(2));

  let loyaltyInfo = { balance: 0, maxPoints: 0, pointValue: 1, maxDiscount: 0 };
  const userId = req.customer?.id || booking.user_id;
  if (userId) {
    loyaltyInfo = calculateMaxRedeemablePoints(userId, baseTotal);
  }

  const latestPayment = db
    .prepare('SELECT * FROM payments WHERE booking_id = ? ORDER BY id DESC LIMIT 1')
    .get(bookingId);

  return res.json({
    booking: { ...booking, subtotal, tax_amount: taxAmount, base_total: baseTotal },
    currency: hotelSettings?.currency || 'NPR',
    tax_percentage: Number(hotelSettings?.tax_percentage || 0),
    loyalty: loyaltyInfo,
    payment_settings: { ...paymentSettings, capabilities: getGatewayCapabilities() },
    latest_payment: latestPayment || null,
  });
}

async function finalizeConfirmedPayment({ payment, booking, rawResponse = '' }) {
  // Prevent duplicate processing
  if (payment.status === 'Completed' && booking.payment_status === 'Paid') {
    const updatedBooking = db
      .prepare('SELECT b.*, r.room_name FROM bookings b JOIN rooms r ON b.room_id = r.id WHERE b.id = ?')
      .get(booking.id);
    return { payment, booking: updatedBooking, loyalty: { duplicate: true } };
  }

  // Generate QR pass for confirmed booking
  const qrCode = await generateBookingQrDataUrl({ ...booking, booking_status: 'Confirmed' });

  let loyaltyAward = { awarded: 0, bonus: 0, total: 0 };

  db.exec('BEGIN IMMEDIATE;');
  try {
    // Final concurrency-safe overlap check before confirming
    const conflict = hasOverlappingConfirmedBooking(
      booking.room_id,
      booking.check_in_date,
      booking.check_out_date,
      booking.id
    );
    if (conflict) {
      throw new Error('Room was just booked by another guest for these dates. Refund will be initiated.');
    }

    // Deduct redeemed loyalty points now if any were requested
    if (booking.user_id && Number(booking.loyalty_points_used) > 0) {
      const alreadyRedeemed = db
        .prepare("SELECT id FROM loyalty_transactions WHERE booking_id = ? AND type = 'REDEEM'")
        .get(booking.id);
      if (!alreadyRedeemed) {
        redeemLoyaltyPoints({
          userId: booking.user_id,
          bookingId: booking.id,
          paymentId: payment.id,
          points: booking.loyalty_points_used,
        });
      }
    }

    // Increment coupon usage if applied
    if (booking.coupon_code) {
      db.prepare('UPDATE coupons SET used_count = used_count + 1 WHERE UPPER(code) = UPPER(?)').run(
        booking.coupon_code
      );
    }

    db.prepare(`
      UPDATE payments
      SET status = 'Completed', raw_response = ?, verified_at = datetime('now')
      WHERE id = ?
    `).run(typeof rawResponse === 'string' ? rawResponse : JSON.stringify(rawResponse), payment.id);

    db.prepare(`
      UPDATE bookings
      SET booking_status = 'Confirmed',
          payment_status = 'Paid',
          payment_id = ?,
          qr_code = ?
      WHERE id = ?
    `).run(payment.id, qrCode, booking.id);

    if (booking.user_id) {
      loyaltyAward = awardLoyaltyForVerifiedPayment({
        userId: booking.user_id,
        bookingId: booking.id,
        paymentId: payment.id,
        amountPaid: payment.amount,
      });
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  const confirmedBooking = db
    .prepare('SELECT b.*, r.room_name FROM bookings b JOIN rooms r ON b.room_id = r.id WHERE b.id = ?')
    .get(booking.id);
  const completedPayment = db.prepare('SELECT * FROM payments WHERE id = ?').get(payment.id);

  createNotification({
    recipientRole: 'admin',
    title: `Booking Confirmed (${confirmedBooking.booking_reference})`,
    message: `${confirmedBooking.guest_name} paid ${completedPayment.currency} ${completedPayment.amount} via ${completedPayment.provider.toUpperCase()}.`,
  });
  createNotification({
    recipientRole: 'manager',
    title: `Booking Confirmed (${confirmedBooking.booking_reference})`,
    message: `${confirmedBooking.guest_name} paid ${completedPayment.currency} ${completedPayment.amount} via ${completedPayment.provider.toUpperCase()} for ${confirmedBooking.room_name}.`,
  });
  createNotification({
    recipientRole: 'accountant',
    title: `Payment Received (${confirmedBooking.booking_reference})`,
    message: `${confirmedBooking.guest_name} paid ${completedPayment.currency} ${completedPayment.amount} via ${completedPayment.provider.toUpperCase()} (${completedPayment.transaction_id}).`,
  });

  if (confirmedBooking.user_id) {
    createNotification({
      recipientRole: 'customer',
      recipientId: confirmedBooking.user_id,
      title: `Booking Confirmed — ${confirmedBooking.booking_reference}`,
      message: `Your payment of ${completedPayment.currency} ${completedPayment.amount} is verified. Your room is confirmed!`,
    });
  }

  await sendTransactionalEmailSafe({
    to: confirmedBooking.email,
    subject: `Booking Confirmed — ${confirmedBooking.booking_reference}`,
    text: `Hi ${confirmedBooking.guest_name}, your booking ${confirmedBooking.booking_reference} for ${confirmedBooking.room_name} (${confirmedBooking.check_in_date} to ${confirmedBooking.check_out_date}) is confirmed! Total paid: ${completedPayment.currency} ${completedPayment.amount}. Transaction ID: ${completedPayment.transaction_id}.`,
    html: `<p>Hi <strong>${confirmedBooking.guest_name}</strong>,</p><p>Your reservation <strong>${confirmedBooking.booking_reference}</strong> for <strong>${confirmedBooking.room_name}</strong> (${confirmedBooking.check_in_date} to ${confirmedBooking.check_out_date}) is <strong>Confirmed</strong>.</p><p>Amount Paid: <strong>${completedPayment.currency} ${completedPayment.amount}</strong><br/>Transaction ID: <code>${completedPayment.transaction_id}</code></p>`,
  });

  return { payment: completedPayment, booking: confirmedBooking, loyalty: loyaltyAward };
}

export async function initiatePayment(req, res) {
  const { booking_id, provider, coupon_code = '', loyalty_points = 0, receipt_note = '' } = req.body || {};
  const bookingId = Number(booking_id);
  if (Number.isNaN(bookingId)) return res.status(400).json({ error: 'Valid booking_id is required' });

  const allowedProviders = ['khalti', 'esewa', 'bank_qr', 'stripe', 'paypal'];
  if (!allowedProviders.includes(provider)) {
    return res.status(400).json({ error: `Unsupported payment provider. Choose one of: ${allowedProviders.join(', ')}` });
  }

  const paySettings = getPaymentSettingsRow();
  if (!paySettings?.[`${provider}_enabled`]) {
    return res.status(400).json({ error: `Payment method '${provider}' is currently disabled by the hotel.` });
  }

  const booking = db
    .prepare('SELECT b.*, r.room_name, r.price_per_night, r.availability_status FROM bookings b JOIN rooms r ON b.room_id = r.id WHERE b.id = ?')
    .get(bookingId);
  if (!booking) return res.status(404).json({ error: 'Booking not found' });

  if (booking.payment_status === 'Paid' || booking.booking_status === 'Confirmed') {
    return res.status(409).json({ error: 'This booking has already been paid and confirmed' });
  }
  if (booking.availability_status !== 'Available') {
    return res.status(400).json({ error: `Room is currently ${booking.availability_status}` });
  }
  if (hasOverlappingConfirmedBooking(booking.room_id, booking.check_in_date, booking.check_out_date, booking.id)) {
    return res.status(409).json({ error: 'Selected dates are no longer available for this room' });
  }

  const hotelSettings = db.prepare('SELECT currency, tax_percentage FROM hotel_settings WHERE id = 1').get();
  const currency = hotelSettings?.currency || 'NPR';
  const subtotal = Number(booking.subtotal || booking.price_per_night * booking.number_of_nights);
  const taxAmount =
    Number(booking.tax_amount) ||
    Number(((subtotal * Number(hotelSettings?.tax_percentage || 0)) / 100).toFixed(2));
  const baseTotal = Number((subtotal + taxAmount).toFixed(2));

  // Coupon discount
  let couponDiscount = 0;
  let appliedCoupon = '';
  if (coupon_code && String(coupon_code).trim()) {
    try {
      const c = validateCouponInternal(coupon_code, baseTotal);
      couponDiscount = c.discount;
      appliedCoupon = c.coupon.code;
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  }

  // Loyalty credit redemption
  const userId = req.customer?.id || booking.user_id || null;
  let pointsUsed = 0;
  let loyaltyDiscount = 0;
  if (Number(loyalty_points) > 0) {
    if (!userId) {
      return res.status(401).json({ error: 'Sign in with your guest account to redeem loyalty credits' });
    }
    const maxInfo = calculateMaxRedeemablePoints(userId, Math.max(0, baseTotal - couponDiscount));
    pointsUsed = Math.min(Math.floor(Number(loyalty_points)), maxInfo.maxPoints);
    loyaltyDiscount = Number((pointsUsed * maxInfo.pointValue).toFixed(2));
  }

  // Validate provider-specific prerequisites BEFORE mutating booking totals or inserting an Initiated payment
  if (provider === 'bank_qr' && (!receipt_note || String(receipt_note).trim().length < 4)) {
    return res.status(400).json({
      error: 'Please enter your Bank / QR Transfer reference number or receipt ID (min 4 characters).',
    });
  }
  if (provider === 'khalti' && !process.env.KHALTI_SECRET_KEY?.trim()) {
    return res.status(503).json({
      error: 'Khalti live/sandbox credentials are not configured yet. Set KHALTI_SECRET_KEY in backend/.env.',
      requires_config: true,
    });
  }
  if (provider === 'esewa' && (!process.env.ESEWA_PRODUCT_CODE?.trim() || !process.env.ESEWA_SECRET_KEY?.trim())) {
    return res.status(503).json({
      error: 'eSewa credentials are not configured. Set ESEWA_PRODUCT_CODE and ESEWA_SECRET_KEY in backend/.env.',
      requires_config: true,
    });
  }
  if (provider === 'stripe' || provider === 'paypal') {
    return res.status(503).json({
      error: `${provider.toUpperCase()} API credentials are not configured in backend/.env. Configure them or use Khalti, eSewa, or Bank/QR Transfer.`,
      requires_config: true,
    });
  }

  const finalAmount = Math.max(1, Number((baseTotal - couponDiscount - loyaltyDiscount).toFixed(2)));
  const transactionId = `TXN-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  // Save final calculated totals on booking
  db.prepare(`
    UPDATE bookings
    SET user_id = COALESCE(user_id, ?),
        subtotal = ?,
        tax_amount = ?,
        discount_amount = ?,
        coupon_code = ?,
        loyalty_points_used = ?,
        loyalty_discount = ?,
        total_price = ?
    WHERE id = ?
  `).run(userId, subtotal, taxAmount, couponDiscount, appliedCoupon, pointsUsed, loyaltyDiscount, finalAmount, booking.id);

  const paymentResult = db.prepare(`
    INSERT INTO payments (booking_id, user_id, provider, transaction_id, amount, currency, status, receipt_note)
    VALUES (?, ?, ?, ?, ?, ?, 'Initiated', ?)
  `).run(booking.id, userId, provider, transactionId, finalAmount, currency, String(receipt_note || '').trim());

  const payment = db.prepare('SELECT * FROM payments WHERE id = ?').get(paymentResult.lastInsertRowid);
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';

  // Provider-specific initiation
  if (provider === 'khalti') {
    const secret = process.env.KHALTI_SECRET_KEY?.trim();
    if (!secret) {
      return res.status(503).json({
        error: 'Khalti live/sandbox credentials are not configured yet. Set KHALTI_SECRET_KEY in backend/.env.',
        requires_config: true,
        payment,
      });
    }

    try {
      const khaltiRes = await fetch(`${process.env.KHALTI_BASE_URL || 'https://a.khalti.com/api/v2'}/epayment/initiate/`, {
        method: 'POST',
        headers: {
          Authorization: `Key ${secret}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          return_url: `${frontendUrl}/payment?bookingId=${booking.id}&provider=khalti`,
          website_url: frontendUrl,
          amount: Math.round(finalAmount * 100), // Khalti expects paisa
          purchase_order_id: transactionId,
          purchase_order_name: `${booking.room_name} (${booking.booking_reference})`,
          customer_info: { name: booking.guest_name, email: booking.email, phone: booking.phone },
        }),
      });
      const data = await khaltiRes.json();
      if (!khaltiRes.ok || !data.payment_url) {
        db.prepare("UPDATE payments SET status = 'Failed', raw_response = ? WHERE id = ?").run(JSON.stringify(data), payment.id);
        return res.status(502).json({ error: data.detail || 'Khalti initiation failed', details: data });
      }
      db.prepare('UPDATE payments SET pidx = ?, raw_response = ? WHERE id = ?').run(data.pidx || '', JSON.stringify(data), payment.id);
      return res.json({
        provider: 'khalti',
        payment_id: payment.id,
        transaction_id: transactionId,
        pidx: data.pidx,
        payment_url: data.payment_url,
      });
    } catch (err) {
      return res.status(502).json({ error: `Khalti connection failed: ${err.message}` });
    }
  }

  if (provider === 'esewa') {
    const productCode = process.env.ESEWA_PRODUCT_CODE?.trim();
    const secretKey = process.env.ESEWA_SECRET_KEY?.trim();
    if (!productCode || !secretKey) {
      return res.status(503).json({
        error: 'eSewa credentials are not configured. Set ESEWA_PRODUCT_CODE and ESEWA_SECRET_KEY in backend/.env.',
        requires_config: true,
      });
    }

    const totalStr = finalAmount.toFixed(2);
    const signedFieldNames = 'total_amount,transaction_uuid,product_code';
    const message = `total_amount=${totalStr},transaction_uuid=${transactionId},product_code=${productCode}`;
    const signature = crypto.createHmac('sha256', secretKey).update(message).digest('base64');

    return res.json({
      provider: 'esewa',
      payment_id: payment.id,
      transaction_id: transactionId,
      form_url: process.env.ESEWA_FORM_URL || 'https://rc-epay.esewa.com.np/api/epay/main/v2/form',
      fields: {
        amount: totalStr,
        tax_amount: '0',
        total_amount: totalStr,
        transaction_uuid: transactionId,
        product_code: productCode,
        product_service_charge: '0',
        product_delivery_charge: '0',
        success_url: `${frontendUrl}/payment?bookingId=${booking.id}&provider=esewa&status=success`,
        failure_url: `${frontendUrl}/payment?bookingId=${booking.id}&provider=esewa&status=failed`,
        signed_field_names: signedFieldNames,
        signature,
      },
    });
  }

  if (provider === 'stripe' || provider === 'paypal') {
    return res.status(503).json({
      error: `${provider.toUpperCase()} API credentials are not configured in backend/.env. Configure them or use Khalti, eSewa, or Bank/QR Transfer.`,
      requires_config: true,
    });
  }

  // Bank / QR Transfer: record receipt reference & finalize booking (student demo workflow)
  if (provider === 'bank_qr') {
    try {
      const updatedBooking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(booking.id);
      const finalized = await finalizeConfirmedPayment({
        payment,
        booking: updatedBooking,
        rawResponse: { method: 'bank_qr', receipt_note: String(receipt_note).trim() },
      });
      return res.json({
        provider: 'bank_qr',
        verified: true,
        ...finalized,
      });
    } catch (err) {
      db.prepare("UPDATE payments SET status = 'Failed', raw_response = ? WHERE id = ?").run(
        JSON.stringify({ error: err.message }),
        payment.id
      );
      return res.status(409).json({ error: err.message || 'Unable to finalize payment' });
    }
  }

  return res.status(400).json({ error: 'Unable to initiate payment' });
}

export async function verifyPayment(req, res) {
  try {
    const { provider, pidx, data: esewaEncodedData, transaction_id } = req.body || {};

    if (provider === 'khalti') {
      const secret = process.env.KHALTI_SECRET_KEY?.trim();
      if (!secret) return res.status(503).json({ error: 'KHALTI_SECRET_KEY is not configured' });
      if (!pidx) return res.status(400).json({ error: 'Khalti pidx is required for server-side verification' });

      const payment = db.prepare('SELECT * FROM payments WHERE pidx = ?').get(pidx);
      if (!payment) return res.status(404).json({ error: 'Payment record not found' });

      const lookupRes = await fetch(`${process.env.KHALTI_BASE_URL || 'https://a.khalti.com/api/v2'}/epayment/lookup/`, {
        method: 'POST',
        headers: { Authorization: `Key ${secret}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ pidx }),
      });
      const lookup = await lookupRes.json();

      if (!lookupRes.ok || lookup.status !== 'Completed') {
        db.prepare("UPDATE payments SET status = 'Failed', raw_response = ? WHERE id = ?").run(JSON.stringify(lookup), payment.id);
        return res.status(400).json({ error: `Khalti payment not completed (status: ${lookup.status || 'Unknown'})`, details: lookup });
      }

      const expectedPaisa = Math.round(Number(payment.amount) * 100);
      if (Number(lookup.total_amount) !== expectedPaisa) {
        return res.status(400).json({ error: 'Verified Khalti amount does not match booking total' });
      }

      const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(payment.booking_id);
      const result = await finalizeConfirmedPayment({ payment, booking, rawResponse: lookup });
      return res.json({ verified: true, ...result });
    }

    if (provider === 'esewa') {
      const secretKey = process.env.ESEWA_SECRET_KEY?.trim();
      if (!secretKey) return res.status(503).json({ error: 'ESEWA_SECRET_KEY is not configured' });
      if (!esewaEncodedData) return res.status(400).json({ error: 'Missing eSewa verification payload' });

      let decoded;
      try {
        decoded = JSON.parse(Buffer.from(esewaEncodedData, 'base64').toString('utf8'));
      } catch {
        return res.status(400).json({ error: 'Malformed eSewa response payload' });
      }

      const signedFields = String(decoded.signed_field_names || '').split(',');
      const message = signedFields.map((f) => `${f}=${decoded[f]}`).join(',');
      const expectedSig = crypto.createHmac('sha256', secretKey).update(message).digest('base64');

      if (expectedSig !== decoded.signature) {
        return res.status(400).json({ error: 'eSewa HMAC signature verification failed' });
      }

      const payment = db.prepare('SELECT * FROM payments WHERE transaction_id = ?').get(decoded.transaction_uuid);
      if (!payment) return res.status(404).json({ error: 'Payment transaction not found' });

      if (decoded.status !== 'COMPLETE') {
        db.prepare("UPDATE payments SET status = 'Failed', raw_response = ? WHERE id = ?").run(JSON.stringify(decoded), payment.id);
        return res.status(400).json({ error: `eSewa payment status: ${decoded.status}` });
      }

      const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(payment.booking_id);
      const result = await finalizeConfirmedPayment({ payment, booking, rawResponse: decoded });
      return res.json({ verified: true, ...result });
    }

    if (transaction_id) {
      const payment = db.prepare('SELECT * FROM payments WHERE transaction_id = ?').get(transaction_id);
      if (!payment) return res.status(404).json({ error: 'Transaction not found' });
      if (payment.status === 'Completed') {
        const booking = db
          .prepare('SELECT b.*, r.room_name FROM bookings b JOIN rooms r ON b.room_id = r.id WHERE b.id = ?')
          .get(payment.booking_id);
        return res.json({ verified: true, payment, booking });
      }
    }

    return res.status(400).json({ error: 'Unsupported or incomplete verification request' });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Payment verification failed' });
  }
}

export function listAllPayments(req, res) {
  const payments = db
    .prepare(`
      SELECT p.*, b.booking_reference, b.guest_name, b.booking_status, r.room_name
      FROM payments p
      JOIN bookings b ON p.booking_id = b.id
      JOIN rooms r ON b.room_id = r.id
      ORDER BY p.id DESC
    `)
    .all();

  const refunds = db
    .prepare(`
      SELECT rf.*, b.booking_reference, b.guest_name, p.transaction_id, p.provider
      FROM refunds rf
      JOIN bookings b ON rf.booking_id = b.id
      JOIN payments p ON rf.payment_id = p.id
      ORDER BY rf.id DESC
    `)
    .all();

  return res.json({ payments, refunds });
}

export async function processRefund(req, res) {
  const paymentId = Number(req.params.id);
  if (Number.isNaN(paymentId)) return res.status(400).json({ error: 'Invalid payment ID' });

  const payment = db.prepare('SELECT * FROM payments WHERE id = ?').get(paymentId);
  if (!payment) return res.status(404).json({ error: 'Payment not found' });
  if (payment.status !== 'Completed') {
    return res.status(400).json({ error: `Cannot refund a payment with status '${payment.status}'` });
  }

  const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(payment.booking_id);
  const reason = typeof req.body?.reason === 'string' && req.body.reason.trim() ? req.body.reason.trim() : 'Refund processed by hotel';

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare(`
      INSERT INTO refunds (payment_id, booking_id, amount, reason, status, processed_by)
      VALUES (?, ?, ?, ?, 'Completed', ?)
    `).run(payment.id, payment.booking_id, payment.amount, reason, req.actor?.name || 'admin');

    db.prepare("UPDATE payments SET status = 'Refunded' WHERE id = ?").run(payment.id);
    db.prepare("UPDATE bookings SET booking_status = 'Cancelled', payment_status = 'Refunded' WHERE id = ?").run(
      payment.booking_id
    );

    if (booking?.user_id) {
      reverseLoyaltyForBooking({ userId: booking.user_id, bookingId: booking.id, paymentId: payment.id });
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    return res.status(500).json({ error: err.message });
  }

  logAudit({
    actorRole: req.actor?.role || 'admin',
    actorId: req.actor?.id,
    actorName: req.actor?.name || 'admin',
    action: 'PROCESS_REFUND',
    target: `payment:${payment.id}`,
    details: `${payment.currency} ${payment.amount} (${reason})`,
  });
  createNotification({
    recipientRole: 'accountant',
    title: `Refund Processed (${booking?.booking_reference || `#${payment.booking_id}`})`,
    message: `Refunded ${payment.currency} ${payment.amount} (${reason}).`,
  });

  if (booking?.email) {
    await sendTransactionalEmailSafe({
      to: booking.email,
      subject: `Refund Processed — ${booking.booking_reference}`,
      text: `Your payment of ${payment.currency} ${payment.amount} for booking ${booking.booking_reference} has been refunded. Reason: ${reason}.`,
      html: `<p>Your payment of <strong>${payment.currency} ${payment.amount}</strong> for booking <strong>${booking.booking_reference}</strong> has been refunded.</p><p>Reason: ${reason}</p>`,
    });
  }

  return res.json({ message: 'Refund processed and loyalty credits reversed successfully' });
}

export function downloadInvoice(req, res) {
  const bookingId = Number(req.params.bookingId);
  if (Number.isNaN(bookingId)) return res.status(400).json({ error: 'Invalid booking ID' });
  return streamBookingInvoicePdf(res, bookingId);
}
