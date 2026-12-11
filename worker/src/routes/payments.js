import { Hono } from 'hono';
import { base64ToBytes, hmacSha256Base64, randomHex, verifyHmacSha256Base64 } from '../utils/crypto.js';
import { optionalCustomerAuth, requireAdminAuth, requireAdminOrStaff } from '../middleware/auth.js';
import { hasOverlappingConfirmedBooking } from './rooms.js';
import {
  awardLoyaltyForVerifiedPayment,
  calculateMaxRedeemablePoints,
  redeemLoyaltyPoints,
  reverseLoyaltyForBooking,
} from '../services/loyaltyService.js';
import { createNotification, logAudit } from '../services/auditService.js';
import { generateBookingQrDataUrl } from '../utils/qr.js';
import { buildBookingInvoicePdf } from '../utils/pdf.js';

const payments = new Hono();

async function getPaymentSettingsRow(db) {
  return db.prepare('SELECT * FROM payment_settings WHERE id = 1').first();
}

function getGatewayCapabilities(env) {
  return {
    khalti_configured: Boolean(env.KHALTI_SECRET_KEY?.trim()),
    esewa_configured: Boolean(env.ESEWA_PRODUCT_CODE?.trim() && env.ESEWA_SECRET_KEY?.trim()),
    stripe_configured: Boolean(env.STRIPE_SECRET_KEY?.trim()),
    paypal_configured: Boolean(env.PAYPAL_CLIENT_ID?.trim() && env.PAYPAL_CLIENT_SECRET?.trim()),
  };
}

async function validateCouponInternal(db, code, baseAmount) {
  if (!code || typeof code !== 'string' || !code.trim()) return null;
  const coupon = await db
    .prepare('SELECT * FROM coupons WHERE UPPER(code) = UPPER(?) AND is_active = 1')
    .bind(code.trim())
    .first();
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

async function finalizeConfirmedPayment(db, { payment, booking, rawResponse = '' }) {
  if (payment.status === 'Completed' && booking.payment_status === 'Paid') {
    const updatedBooking = await db
      .prepare('SELECT b.*, r.room_name FROM bookings b JOIN rooms r ON b.room_id = r.id WHERE b.id = ?')
      .bind(booking.id)
      .first();
    return { payment, booking: updatedBooking, loyalty: { duplicate: true } };
  }

  const conflict = await hasOverlappingConfirmedBooking(
    db,
    booking.room_id,
    booking.check_in_date,
    booking.check_out_date,
    booking.id
  );
  if (conflict) {
    throw new Error('Room was just booked by another guest for these dates. Refund will be initiated.');
  }

  const qrCode = await generateBookingQrDataUrl({ ...booking, booking_status: 'Confirmed' });

  if (booking.user_id && Number(booking.loyalty_points_used) > 0) {
    const alreadyRedeemed = await db
      .prepare("SELECT id FROM loyalty_transactions WHERE booking_id = ? AND type = 'REDEEM'")
      .bind(booking.id)
      .first();
    if (!alreadyRedeemed) {
      await redeemLoyaltyPoints(db, {
        userId: booking.user_id,
        bookingId: booking.id,
        paymentId: payment.id,
        points: booking.loyalty_points_used,
      });
    }
  }

  const statements = [];
  if (booking.coupon_code) {
    statements.push(
      db.prepare('UPDATE coupons SET used_count = used_count + 1 WHERE UPPER(code) = UPPER(?)').bind(booking.coupon_code)
    );
  }
  statements.push(
    db
      .prepare("UPDATE payments SET status = 'Completed', raw_response = ?, verified_at = datetime('now') WHERE id = ?")
      .bind(typeof rawResponse === 'string' ? rawResponse : JSON.stringify(rawResponse), payment.id),
    db
      .prepare(
        `UPDATE bookings
         SET booking_status = 'Confirmed', payment_status = 'Paid', payment_id = ?, qr_code = ?
         WHERE id = ?`
      )
      .bind(payment.id, qrCode, booking.id)
  );
  await db.batch(statements);

  let loyaltyAward = { awarded: 0, bonus: 0, total: 0 };
  if (booking.user_id) {
    loyaltyAward = await awardLoyaltyForVerifiedPayment(db, {
      userId: booking.user_id,
      bookingId: booking.id,
      paymentId: payment.id,
      amountPaid: payment.amount,
    });
  }

  const confirmedBooking = await db
    .prepare('SELECT b.*, r.room_name FROM bookings b JOIN rooms r ON b.room_id = r.id WHERE b.id = ?')
    .bind(booking.id)
    .first();
  const completedPayment = await db.prepare('SELECT * FROM payments WHERE id = ?').bind(payment.id).first();

  await createNotification(db, {
    recipientRole: 'admin',
    title: `Booking Confirmed (${confirmedBooking.booking_reference})`,
    message: `${confirmedBooking.guest_name} paid ${completedPayment.currency} ${completedPayment.amount} via ${completedPayment.provider.toUpperCase()}.`,
  });
  await createNotification(db, {
    recipientRole: 'manager',
    title: `Booking Confirmed (${confirmedBooking.booking_reference})`,
    message: `${confirmedBooking.guest_name} paid ${completedPayment.currency} ${completedPayment.amount} via ${completedPayment.provider.toUpperCase()} for ${confirmedBooking.room_name}.`,
  });
  await createNotification(db, {
    recipientRole: 'accountant',
    title: `Payment Received (${confirmedBooking.booking_reference})`,
    message: `${confirmedBooking.guest_name} paid ${completedPayment.currency} ${completedPayment.amount} via ${completedPayment.provider.toUpperCase()} (${completedPayment.transaction_id}).`,
  });

  if (confirmedBooking.user_id) {
    await createNotification(db, {
      recipientRole: 'customer',
      recipientId: confirmedBooking.user_id,
      title: `Booking Confirmed — ${confirmedBooking.booking_reference}`,
      message: `Your payment of ${completedPayment.currency} ${completedPayment.amount} is verified. Your room is confirmed!`,
    });
  }

  return { payment: completedPayment, booking: confirmedBooking, loyalty: loyaltyAward };
}

payments.get('/settings', async (c) => {
  const settings = await getPaymentSettingsRow(c.env.DB);
  return c.json({
    ...settings,
    capabilities: getGatewayCapabilities(c.env),
  });
});

payments.put('/settings', requireAdminAuth, async (c) => {
  const existing = await getPaymentSettingsRow(c.env.DB);
  const body = await c.req.json().catch(() => ({}));

  await c.env.DB.prepare(
    `UPDATE payment_settings SET
      banner_image = ?, payment_image = ?, qr_image = ?, instructions = ?, bank_details = ?, notice = ?,
      khalti_enabled = ?, esewa_enabled = ?, bank_qr_enabled = ?, stripe_enabled = ?, paypal_enabled = ?,
      updated_at = datetime('now')
     WHERE id = 1`
  )
    .bind(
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
    )
    .run();

  const admin = c.get('admin');
  await logAudit(c.env.DB, {
    actorRole: 'admin',
    actorId: admin?.id,
    actorName: admin?.username || 'admin',
    action: 'UPDATE_PAYMENT_SETTINGS',
    target: 'payment_settings:1',
  });

  return c.json({
    ...(await getPaymentSettingsRow(c.env.DB)),
    capabilities: getGatewayCapabilities(c.env),
  });
});

payments.post('/apply-coupon', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { code, amount } = body || {};
  try {
    const result = await validateCouponInternal(c.env.DB, code, Number(amount || 0));
    if (!result) return c.json({ error: 'Please enter a coupon code' }, 400);
    return c.json({
      valid: true,
      code: result.coupon.code,
      discount_type: result.coupon.discount_type,
      discount_value: result.coupon.discount_value,
      discount_amount: result.discount,
    });
  } catch (err) {
    return c.json({ error: err.message }, 400);
  }
});

payments.get('/booking/:bookingId', optionalCustomerAuth, async (c) => {
  const bookingId = Number(c.req.param('bookingId'));
  if (Number.isNaN(bookingId)) return c.json({ error: 'Invalid booking ID' }, 400);

  const booking = await c.env.DB.prepare(
    `SELECT b.*, r.room_name, r.category, r.room_image, r.price_per_night, r.capacity
     FROM bookings b
     JOIN rooms r ON b.room_id = r.id
     WHERE b.id = ?`
  )
    .bind(bookingId)
    .first();
  if (!booking) return c.json({ error: 'Booking not found' }, 404);

  const [hotelSettings, paymentSettings, latestPayment] = await Promise.all([
    c.env.DB.prepare('SELECT currency, tax_percentage, hotel_name FROM hotel_settings WHERE id = 1').first(),
    getPaymentSettingsRow(c.env.DB),
    c.env.DB.prepare('SELECT * FROM payments WHERE booking_id = ? ORDER BY id DESC LIMIT 1').bind(bookingId).first(),
  ]);

  const subtotal = Number(booking.subtotal || booking.price_per_night * booking.number_of_nights);
  const taxAmount =
    Number(booking.tax_amount) ||
    Number(((subtotal * Number(hotelSettings?.tax_percentage || 0)) / 100).toFixed(2));
  const baseTotal = Number((subtotal + taxAmount).toFixed(2));

  let loyaltyInfo = { balance: 0, maxPoints: 0, pointValue: 1, maxDiscount: 0 };
  const userId = c.get('customer')?.id || booking.user_id;
  if (userId) {
    loyaltyInfo = await calculateMaxRedeemablePoints(c.env.DB, userId, baseTotal);
  }

  return c.json({
    booking: { ...booking, subtotal, tax_amount: taxAmount, base_total: baseTotal },
    currency: hotelSettings?.currency || 'NPR',
    tax_percentage: Number(hotelSettings?.tax_percentage || 0),
    loyalty: loyaltyInfo,
    payment_settings: { ...paymentSettings, capabilities: getGatewayCapabilities(c.env) },
    latest_payment: latestPayment || null,
  });
});

payments.post('/initiate', optionalCustomerAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { booking_id, provider, coupon_code = '', loyalty_points = 0, receipt_note = '' } = body || {};
  const bookingId = Number(booking_id);
  if (Number.isNaN(bookingId)) return c.json({ error: 'Valid booking_id is required' }, 400);

  const allowedProviders = ['khalti', 'esewa', 'bank_qr', 'stripe', 'paypal'];
  if (!allowedProviders.includes(provider)) {
    return c.json({ error: `Unsupported payment provider. Choose one of: ${allowedProviders.join(', ')}` }, 400);
  }

  const paySettings = await getPaymentSettingsRow(c.env.DB);
  if (!paySettings?.[`${provider}_enabled`]) {
    return c.json({ error: `Payment method '${provider}' is currently disabled by the hotel.` }, 400);
  }

  const booking = await c.env.DB.prepare(
    'SELECT b.*, r.room_name, r.price_per_night, r.availability_status FROM bookings b JOIN rooms r ON b.room_id = r.id WHERE b.id = ?'
  )
    .bind(bookingId)
    .first();
  if (!booking) return c.json({ error: 'Booking not found' }, 404);

  if (booking.payment_status === 'Paid' || booking.booking_status === 'Confirmed') {
    return c.json({ error: 'This booking has already been paid and confirmed' }, 409);
  }
  if (booking.availability_status !== 'Available') {
    return c.json({ error: `Room is currently ${booking.availability_status}` }, 400);
  }
  if (await hasOverlappingConfirmedBooking(c.env.DB, booking.room_id, booking.check_in_date, booking.check_out_date, booking.id)) {
    return c.json({ error: 'Selected dates are no longer available for this room' }, 409);
  }

  const hotelSettings = await c.env.DB.prepare('SELECT currency, tax_percentage FROM hotel_settings WHERE id = 1').first();
  const currency = hotelSettings?.currency || 'NPR';
  const subtotal = Number(booking.subtotal || booking.price_per_night * booking.number_of_nights);
  const taxAmount =
    Number(booking.tax_amount) ||
    Number(((subtotal * Number(hotelSettings?.tax_percentage || 0)) / 100).toFixed(2));
  const baseTotal = Number((subtotal + taxAmount).toFixed(2));

  let couponDiscount = 0;
  let appliedCoupon = '';
  if (coupon_code && String(coupon_code).trim()) {
    try {
      const resCoupon = await validateCouponInternal(c.env.DB, coupon_code, baseTotal);
      couponDiscount = resCoupon.discount;
      appliedCoupon = resCoupon.coupon.code;
    } catch (err) {
      return c.json({ error: err.message }, 400);
    }
  }

  const userId = c.get('customer')?.id || booking.user_id || null;
  let pointsUsed = 0;
  let loyaltyDiscount = 0;
  if (Number(loyalty_points) > 0) {
    if (!userId) return c.json({ error: 'Sign in with your guest account to redeem loyalty credits' }, 401);
    const maxInfo = await calculateMaxRedeemablePoints(c.env.DB, userId, Math.max(0, baseTotal - couponDiscount));
    pointsUsed = Math.min(Math.floor(Number(loyalty_points)), maxInfo.maxPoints);
    loyaltyDiscount = Number((pointsUsed * maxInfo.pointValue).toFixed(2));
  }

  if (provider === 'bank_qr' && (!receipt_note || String(receipt_note).trim().length < 4)) {
    return c.json(
      { error: 'Please enter your Bank / QR Transfer reference number or receipt ID (min 4 characters).' },
      400
    );
  }
  if (provider === 'khalti' && !c.env.KHALTI_SECRET_KEY?.trim()) {
    return c.json(
      { error: 'Khalti live/sandbox credentials are not configured yet. Set KHALTI_SECRET_KEY as a Worker secret.', requires_config: true },
      503
    );
  }
  if (provider === 'esewa' && (!c.env.ESEWA_PRODUCT_CODE?.trim() || !c.env.ESEWA_SECRET_KEY?.trim())) {
    return c.json(
      { error: 'eSewa credentials are not configured. Set ESEWA_PRODUCT_CODE and ESEWA_SECRET_KEY in Worker config/secrets.', requires_config: true },
      503
    );
  }
  if (provider === 'stripe' || provider === 'paypal') {
    return c.json(
      { error: `${provider.toUpperCase()} API credentials are not configured. Configure them or use Khalti, eSewa, or Bank/QR Transfer.`, requires_config: true },
      503
    );
  }

  const finalAmount = Math.max(1, Number((baseTotal - couponDiscount - loyaltyDiscount).toFixed(2)));
  const transactionId = `TXN-${Date.now()}-${randomHex(3).toUpperCase()}`;

  await c.env.DB.prepare(
    `UPDATE bookings
     SET user_id = COALESCE(user_id, ?), subtotal = ?, tax_amount = ?, discount_amount = ?,
         coupon_code = ?, loyalty_points_used = ?, loyalty_discount = ?, total_price = ?
     WHERE id = ?`
  )
    .bind(userId, subtotal, taxAmount, couponDiscount, appliedCoupon, pointsUsed, loyaltyDiscount, finalAmount, booking.id)
    .run();

  const paymentResult = await c.env.DB.prepare(
    `INSERT INTO payments (booking_id, user_id, provider, transaction_id, amount, currency, status, receipt_note)
     VALUES (?, ?, ?, ?, ?, ?, 'Initiated', ?)`
  )
    .bind(booking.id, userId, provider, transactionId, finalAmount, currency, String(receipt_note || '').trim())
    .run();

  const payment = await c.env.DB.prepare('SELECT * FROM payments WHERE id = ?').bind(paymentResult.meta.last_row_id).first();
  const origin = new URL(c.req.url).origin;
  const frontendUrl = c.env.FRONTEND_URL || origin;

  if (provider === 'khalti') {
    const secret = c.env.KHALTI_SECRET_KEY.trim();
    try {
      const khaltiRes = await fetch(`${c.env.KHALTI_BASE_URL || 'https://a.khalti.com/api/v2'}/epayment/initiate/`, {
        method: 'POST',
        headers: { Authorization: `Key ${secret}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          return_url: `${frontendUrl}/payment?bookingId=${booking.id}&provider=khalti`,
          website_url: frontendUrl,
          amount: Math.round(finalAmount * 100),
          purchase_order_id: transactionId,
          purchase_order_name: `${booking.room_name} (${booking.booking_reference})`,
          customer_info: { name: booking.guest_name, email: booking.email, phone: booking.phone },
        }),
      });
      const data = await khaltiRes.json();
      if (!khaltiRes.ok || !data.payment_url) {
        await c.env.DB.prepare("UPDATE payments SET status = 'Failed', raw_response = ? WHERE id = ?")
          .bind(JSON.stringify(data), payment.id)
          .run();
        return c.json({ error: data.detail || 'Khalti initiation failed', details: data }, 502);
      }
      await c.env.DB.prepare('UPDATE payments SET pidx = ?, raw_response = ? WHERE id = ?')
        .bind(data.pidx || '', JSON.stringify(data), payment.id)
        .run();
      return c.json({
        provider: 'khalti',
        payment_id: payment.id,
        transaction_id: transactionId,
        pidx: data.pidx,
        payment_url: data.payment_url,
      });
    } catch (err) {
      return c.json({ error: `Khalti connection failed: ${err.message}` }, 502);
    }
  }

  if (provider === 'esewa') {
    const productCode = c.env.ESEWA_PRODUCT_CODE.trim();
    const secretKey = c.env.ESEWA_SECRET_KEY.trim();
    const totalStr = finalAmount.toFixed(2);
    const signedFieldNames = 'total_amount,transaction_uuid,product_code';
    const message = `total_amount=${totalStr},transaction_uuid=${transactionId},product_code=${productCode}`;
    const signature = await hmacSha256Base64(secretKey, message);

    return c.json({
      provider: 'esewa',
      payment_id: payment.id,
      transaction_id: transactionId,
      form_url: c.env.ESEWA_FORM_URL || 'https://rc-epay.esewa.com.np/api/epay/main/v2/form',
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

  if (provider === 'bank_qr') {
    try {
      const updatedBooking = await c.env.DB.prepare('SELECT * FROM bookings WHERE id = ?').bind(booking.id).first();
      const finalized = await finalizeConfirmedPayment(c.env.DB, {
        payment,
        booking: updatedBooking,
        rawResponse: { method: 'bank_qr', receipt_note: String(receipt_note).trim() },
      });
      return c.json({ provider: 'bank_qr', verified: true, ...finalized });
    } catch (err) {
      await c.env.DB.prepare("UPDATE payments SET status = 'Failed', raw_response = ? WHERE id = ?")
        .bind(JSON.stringify({ error: err.message }), payment.id)
        .run();
      return c.json({ error: err.message || 'Unable to finalize payment' }, 409);
    }
  }

  return c.json({ error: 'Unable to initiate payment' }, 400);
});

payments.post('/verify', async (c) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const { provider, pidx, data: esewaEncodedData, transaction_id } = body || {};

    if (provider === 'khalti') {
      const secret = c.env.KHALTI_SECRET_KEY?.trim();
      if (!secret) return c.json({ error: 'KHALTI_SECRET_KEY is not configured' }, 503);
      if (!pidx) return c.json({ error: 'Khalti pidx is required for server-side verification' }, 400);

      const payment = await c.env.DB.prepare('SELECT * FROM payments WHERE pidx = ?').bind(pidx).first();
      if (!payment) return c.json({ error: 'Payment record not found' }, 404);

      const lookupRes = await fetch(`${c.env.KHALTI_BASE_URL || 'https://a.khalti.com/api/v2'}/epayment/lookup/`, {
        method: 'POST',
        headers: { Authorization: `Key ${secret}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ pidx }),
      });
      const lookup = await lookupRes.json();

      if (!lookupRes.ok || lookup.status !== 'Completed') {
        await c.env.DB.prepare("UPDATE payments SET status = 'Failed', raw_response = ? WHERE id = ?")
          .bind(JSON.stringify(lookup), payment.id)
          .run();
        return c.json({ error: `Khalti payment not completed (status: ${lookup.status || 'Unknown'})`, details: lookup }, 400);
      }

      const expectedPaisa = Math.round(Number(payment.amount) * 100);
      if (Number(lookup.total_amount) !== expectedPaisa) {
        return c.json({ error: 'Verified Khalti amount does not match booking total' }, 400);
      }

      const booking = await c.env.DB.prepare('SELECT * FROM bookings WHERE id = ?').bind(payment.booking_id).first();
      const result = await finalizeConfirmedPayment(c.env.DB, { payment, booking, rawResponse: lookup });
      return c.json({ verified: true, ...result });
    }

    if (provider === 'esewa') {
      const secretKey = c.env.ESEWA_SECRET_KEY?.trim();
      if (!secretKey) return c.json({ error: 'ESEWA_SECRET_KEY is not configured' }, 503);
      if (!esewaEncodedData) return c.json({ error: 'Missing eSewa verification payload' }, 400);

      let decoded;
      try {
        decoded = JSON.parse(new TextDecoder().decode(base64ToBytes(esewaEncodedData)));
      } catch {
        return c.json({ error: 'Malformed eSewa response payload' }, 400);
      }

      const signedFields = String(decoded.signed_field_names || '').split(',');
      const message = signedFields.map((f) => `${f}=${decoded[f]}`).join(',');
      const sigOk = await verifyHmacSha256Base64(secretKey, message, decoded.signature);
      if (!sigOk) {
        return c.json({ error: 'eSewa HMAC signature verification failed' }, 400);
      }

      const payment = await c.env.DB.prepare('SELECT * FROM payments WHERE transaction_id = ?')
        .bind(decoded.transaction_uuid)
        .first();
      if (!payment) return c.json({ error: 'Payment transaction not found' }, 404);

      if (decoded.status !== 'COMPLETE') {
        await c.env.DB.prepare("UPDATE payments SET status = 'Failed', raw_response = ? WHERE id = ?")
          .bind(JSON.stringify(decoded), payment.id)
          .run();
        return c.json({ error: `eSewa payment status: ${decoded.status}` }, 400);
      }

      const booking = await c.env.DB.prepare('SELECT * FROM bookings WHERE id = ?').bind(payment.booking_id).first();
      const result = await finalizeConfirmedPayment(c.env.DB, { payment, booking, rawResponse: decoded });
      return c.json({ verified: true, ...result });
    }

    if (transaction_id) {
      const payment = await c.env.DB.prepare('SELECT * FROM payments WHERE transaction_id = ?')
        .bind(transaction_id)
        .first();
      if (!payment) return c.json({ error: 'Transaction not found' }, 404);
      if (payment.status === 'Completed') {
        const booking = await c.env.DB.prepare(
          'SELECT b.*, r.room_name FROM bookings b JOIN rooms r ON b.room_id = r.id WHERE b.id = ?'
        )
          .bind(payment.booking_id)
          .first();
        return c.json({ verified: true, payment, booking });
      }
    }

    return c.json({ error: 'Unsupported or incomplete verification request' }, 400);
  } catch (err) {
    return c.json({ error: err.message || 'Payment verification failed' }, 500);
  }
});

payments.get('/invoice/:bookingId', async (c) => {
  const bookingId = Number(c.req.param('bookingId'));
  if (Number.isNaN(bookingId)) return c.json({ error: 'Invalid booking ID' }, 400);

  const booking = await c.env.DB.prepare(
    `SELECT b.*, r.room_name, r.category, r.price_per_night
     FROM bookings b
     JOIN rooms r ON b.room_id = r.id
     WHERE b.id = ?`
  )
    .bind(bookingId)
    .first();

  if (!booking) return c.json({ error: 'Booking not found' }, 404);

  const [settings, payment] = await Promise.all([
    c.env.DB.prepare('SELECT * FROM hotel_settings WHERE id = 1').first(),
    c.env.DB.prepare('SELECT * FROM payments WHERE booking_id = ? ORDER BY id DESC LIMIT 1').bind(bookingId).first(),
  ]);

  const pdfBytes = buildBookingInvoicePdf({ booking, settings: settings || {}, payment });
  return new Response(pdfBytes, {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="Invoice-${booking.booking_reference || booking.id}.pdf"`,
    },
  });
});

payments.get('/', requireAdminOrStaff(['Accountant', 'Manager']), async (c) => {
  const [paymentsRes, refundsRes] = await Promise.all([
    c.env.DB.prepare(
      `SELECT p.*, b.booking_reference, b.guest_name, b.booking_status, r.room_name
       FROM payments p
       JOIN bookings b ON p.booking_id = b.id
       JOIN rooms r ON b.room_id = r.id
       ORDER BY p.id DESC`
    ).all(),
    c.env.DB.prepare(
      `SELECT rf.*, b.booking_reference, b.guest_name, p.transaction_id, p.provider
       FROM refunds rf
       JOIN bookings b ON rf.booking_id = b.id
       JOIN payments p ON rf.payment_id = p.id
       ORDER BY rf.id DESC`
    ).all(),
  ]);

  return c.json({ payments: paymentsRes.results, refunds: refundsRes.results });
});

payments.post('/:id/refund', requireAdminOrStaff(['Accountant']), async (c) => {
  const paymentId = Number(c.req.param('id'));
  if (Number.isNaN(paymentId)) return c.json({ error: 'Invalid payment ID' }, 400);

  const payment = await c.env.DB.prepare('SELECT * FROM payments WHERE id = ?').bind(paymentId).first();
  if (!payment) return c.json({ error: 'Payment not found' }, 404);
  if (payment.status !== 'Completed') {
    return c.json({ error: `Cannot refund a payment with status '${payment.status}'` }, 400);
  }

  const booking = await c.env.DB.prepare('SELECT * FROM bookings WHERE id = ?').bind(payment.booking_id).first();
  const body = await c.req.json().catch(() => ({}));
  const reason =
    typeof body?.reason === 'string' && body.reason.trim() ? body.reason.trim() : 'Refund processed by hotel';

  const actor = c.get('actor');
  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO refunds (payment_id, booking_id, amount, reason, status, processed_by)
       VALUES (?, ?, ?, ?, 'Completed', ?)`
    ).bind(payment.id, payment.booking_id, payment.amount, reason, actor?.name || 'admin'),
    c.env.DB.prepare("UPDATE payments SET status = 'Refunded' WHERE id = ?").bind(payment.id),
    c.env.DB.prepare("UPDATE bookings SET booking_status = 'Cancelled', payment_status = 'Refunded' WHERE id = ?").bind(
      payment.booking_id
    ),
  ]);

  if (booking?.user_id) {
    await reverseLoyaltyForBooking(c.env.DB, { userId: booking.user_id, bookingId: booking.id, paymentId: payment.id });
  }

  await logAudit(c.env.DB, {
    actorRole: actor?.role || 'admin',
    actorId: actor?.id,
    actorName: actor?.name || 'admin',
    action: 'PROCESS_REFUND',
    target: `payment:${payment.id}`,
    details: `${payment.currency} ${payment.amount} (${reason})`,
  });
  await createNotification(c.env.DB, {
    recipientRole: 'accountant',
    title: `Refund Processed (${booking?.booking_reference || `#${payment.booking_id}`})`,
    message: `Refunded ${payment.currency} ${payment.amount} (${reason}).`,
  });

  return c.json({ message: 'Refund processed and loyalty credits reversed successfully' });
});

export default payments;
