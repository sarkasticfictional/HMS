import { Hono } from 'hono';
import { cors } from 'hono/cors';
import healthRoutes from './routes/health.js';
import { serveUploadedFile } from './routes/upload.js';
import { formatRoom, getEffectiveNightlyRate, hasOverlappingConfirmedBooking } from './routes/rooms.js';
import { calculateNights, getTodayDateString, isValidDateString, isValidEmail, safeJsonParse } from './utils/validators.js';
import { hashPassword, verifyPassword } from './utils/crypto.js';
import {
  optionalCustomerAuth,
  requireCustomerAuth,
  signRefreshToken,
  signToken,
  verifyRefreshToken,
} from './middleware/auth.js';
import { createRateLimiter } from './middleware/rateLimit.js';
import { createNotification } from './services/auditService.js';
import {
  awardLoyaltyForBooking,
  ensureWallet,
  getLoyaltyRules,
  reverseLoyaltyForBooking,
} from './services/loyaltyService.js';
import paymentRoutes from './routes/payments.js';

const app = new Hono();
const authLimiter = createRateLimiter({ windowMs: 15 * 60_000, max: 30, keyPrefix: 'public-customer-auth' });

// Security headers & structured JSON logs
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
        message: 'public_api_request',
        method: c.req.method,
        path: url.pathname,
        status: c.res.status,
        duration_ms: Date.now() - start,
      })
    );
  }
});

// Block private Admin and Staff portals on the public-only deployment
app.all('/admin-portal', (c) => c.redirect('/', 302));
app.all('/admin-portal/*', (c) => c.redirect('/', 302));
app.all('/staff-portal', (c) => c.redirect('/', 302));
app.all('/staff-portal/*', (c) => c.redirect('/', 302));

// CORS for public API routes
app.use(
  '/api/*',
  cors({
    origin: (origin) => origin || '*',
    credentials: true,
    allowHeaders: ['Content-Type', 'Authorization'],
    allowMethods: ['GET', 'POST', 'PUT', 'OPTIONS'],
  })
);

// Public uploaded assets
app.get('/uploads/:filename', serveUploadedFile);

// Health check
app.route('/api', healthRoutes);

// Public hotel settings (read-only)
app.get('/api/settings', async (c) => {
  const row = await c.env.DB.prepare('SELECT * FROM hotel_settings WHERE id = 1').first();
  if (!row) return c.json({ error: 'Hotel settings not found' }, 404);
  return c.json({
    ...row,
    tax_percentage: Number(row.tax_percentage ?? 0),
    facilities: safeJsonParse(row.facilities, []),
    testimonials: safeJsonParse(row.testimonials, []),
    faqs: safeJsonParse(row.faqs, []),
    promotions: safeJsonParse(row.promotions, []),
    social_links: (() => {
      try {
        return typeof row.social_links === 'string' ? JSON.parse(row.social_links) : row.social_links || {};
      } catch {
        return {};
      }
    })(),
  });
});

// Public rooms & availability (read-only)
app.get('/api/rooms', async (c) => {
  const category = c.req.query('category');
  const status = c.req.query('status');
  const checkIn = c.req.query('checkIn');
  const checkOut = c.req.query('checkOut');
  const guests = c.req.query('guests');

  let query = 'SELECT * FROM rooms WHERE 1=1';
  const params = [];
  if (category && category !== 'All') {
    query += ' AND LOWER(category) = LOWER(?)';
    params.push(category.trim());
  }
  if (status && status !== 'All') {
    query += ' AND availability_status = ?';
    params.push(status.trim());
  }
  if (guests !== undefined && guests !== '') {
    const guestCount = Number(guests);
    if (!Number.isNaN(guestCount) && guestCount > 0) {
      query += ' AND capacity >= ?';
      params.push(guestCount);
    }
  }
  query += ' ORDER BY id ASC';

  const { results } = await c.env.DB.prepare(query).bind(...params).all();
  let list = results.map(formatRoom);

  if (checkIn && checkOut) {
    if (!isValidDateString(checkIn) || !isValidDateString(checkOut) || checkOut <= checkIn) {
      return c.json({ error: 'Invalid check-in or check-out date range' }, 400);
    }
    const filtered = [];
    for (const room of list) {
      if (room.availability_status !== 'Available') continue;
      if (!(await hasOverlappingConfirmedBooking(c.env.DB, room.id, checkIn, checkOut))) {
        filtered.push(room);
      }
    }
    list = filtered;
  }

  return c.json(list);
});

app.get('/api/rooms/:id/availability', async (c) => {
  const id = Number(c.req.param('id'));
  if (Number.isNaN(id)) return c.json({ error: 'Invalid room ID' }, 400);

  const roomRow = await c.env.DB.prepare('SELECT * FROM rooms WHERE id = ?').bind(id).first();
  if (!roomRow) return c.json({ error: 'Room not found' }, 404);
  const room = formatRoom(roomRow);

  const checkIn = c.req.query('checkIn');
  const checkOut = c.req.query('checkOut');
  const guests = c.req.query('guests');

  if (!isValidDateString(checkIn) || !isValidDateString(checkOut)) {
    return c.json({ error: 'Valid checkIn and checkOut dates (YYYY-MM-DD) are required' }, 400);
  }
  if (checkIn < getTodayDateString()) {
    return c.json({ available: false, reason: 'Check-in date cannot be in the past.', room });
  }
  if (checkOut <= checkIn) {
    return c.json({ available: false, reason: 'Check-out date must be after check-in date.', room });
  }
  if (room.availability_status !== 'Available') {
    return c.json({ available: false, reason: `This room is currently marked as ${room.availability_status}.`, room });
  }
  if (guests !== undefined && guests !== '') {
    const guestCount = Number(guests);
    if (Number.isNaN(guestCount) || guestCount < 1) {
      return c.json({ available: false, reason: 'Guest count must be at least 1.', room });
    }
    if (guestCount > room.capacity) {
      return c.json({ available: false, reason: `Guest count exceeds the room capacity of ${room.capacity} guests.`, room });
    }
  }
  if (await hasOverlappingConfirmedBooking(c.env.DB, room.id, checkIn, checkOut)) {
    return c.json({ available: false, reason: 'This room is already booked for the selected dates.', room });
  }

  const settings = await c.env.DB.prepare('SELECT tax_percentage, currency FROM hotel_settings WHERE id = 1').first();
  const taxPercentage = Number(settings?.tax_percentage ?? 0);
  const nights = calculateNights(checkIn, checkOut);
  const { effectivePrice, seasonalMultiplier, seasonalRuleName } = await getEffectiveNightlyRate(
    c.env.DB,
    room,
    checkIn,
    checkOut
  );
  const subtotal = Number((nights * effectivePrice).toFixed(2));
  const taxAmount = Number(((subtotal * taxPercentage) / 100).toFixed(2));
  const totalPrice = Number((subtotal + taxAmount).toFixed(2));

  return c.json({
    available: true,
    room,
    nights,
    pricePerNight: effectivePrice,
    basePricePerNight: room.price_per_night,
    seasonalMultiplier,
    seasonalRuleName,
    subtotal,
    taxPercentage,
    taxAmount,
    totalPrice,
    currency: settings?.currency || 'NPR',
  });
});

app.get('/api/rooms/:id', async (c) => {
  const id = Number(c.req.param('id'));
  if (Number.isNaN(id)) return c.json({ error: 'Invalid room ID' }, 400);
  const room = await c.env.DB.prepare('SELECT * FROM rooms WHERE id = ?').bind(id).first();
  if (!room) return c.json({ error: 'Room not found' }, 404);
  return c.json(formatRoom(room));
});

// Public guest booking creation & customer self-cancellation
app.post('/api/bookings', optionalCustomerAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const guestName = typeof body.guest_name === 'string' ? body.guest_name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const roomId = Number(body.room_id);
  const checkInDate = body.check_in_date;
  const checkOutDate = body.check_out_date;
  const numberOfGuests = Number(body.number_of_guests);

  if (!guestName) return c.json({ error: 'Guest full name is required' }, 400);
  if (!isValidEmail(email)) return c.json({ error: 'Valid email address is required' }, 400);
  if (!phone || phone.length < 5) return c.json({ error: 'Valid phone number is required' }, 400);
  if (Number.isNaN(roomId)) return c.json({ error: 'Please select a valid room' }, 400);
  if (!isValidDateString(checkInDate) || !isValidDateString(checkOutDate)) {
    return c.json({ error: 'Valid check-in and check-out dates (YYYY-MM-DD) are required' }, 400);
  }
  if (checkInDate < getTodayDateString()) return c.json({ error: 'Past booking dates are not allowed' }, 400);
  if (checkOutDate <= checkInDate) return c.json({ error: 'Check-out date must be after check-in date' }, 400);

  const room = await c.env.DB.prepare('SELECT * FROM rooms WHERE id = ?').bind(roomId).first();
  if (!room) return c.json({ error: 'Selected room not found' }, 404);
  if (room.availability_status !== 'Available') {
    return c.json({ error: `Selected room is currently ${room.availability_status} and cannot be booked` }, 400);
  }
  if (!Number.isInteger(numberOfGuests) || numberOfGuests < 1 || numberOfGuests > Number(room.capacity)) {
    return c.json({ error: `Guest count must be between 1 and ${room.capacity}` }, 400);
  }
  if (await hasOverlappingConfirmedBooking(c.env.DB, room.id, checkInDate, checkOutDate)) {
    return c.json({ error: 'Selected dates overlap with an existing confirmed booking for this room' }, 409);
  }

  const settings = await c.env.DB.prepare('SELECT tax_percentage, currency FROM hotel_settings WHERE id = 1').first();
  const taxPercentage = Number(settings?.tax_percentage ?? 0);
  const nights = calculateNights(checkInDate, checkOutDate);
  const { effectivePrice, seasonalMultiplier, seasonalRuleName } = await getEffectiveNightlyRate(
    c.env.DB,
    room,
    checkInDate,
    checkOutDate
  );
  const subtotal = Number((nights * effectivePrice).toFixed(2));
  const taxAmount = Number(((subtotal * taxPercentage) / 100).toFixed(2));
  const totalPrice = Number((subtotal + taxAmount).toFixed(2));

  let matchedUser = c.get('customer')?.id || null;
  if (!matchedUser) {
    const u = await c.env.DB.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').bind(email).first();
    matchedUser = u?.id || null;
  }

  const result = await c.env.DB.prepare(
    `INSERT INTO bookings (
      user_id, guest_name, email, phone, room_id, check_in_date, check_out_date,
      number_of_guests, number_of_nights, subtotal, tax_amount, total_price,
      booking_status, payment_status, special_requests
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', 'Pending', ?)`
  )
    .bind(
      matchedUser,
      guestName,
      email,
      phone,
      room.id,
      checkInDate,
      checkOutDate,
      numberOfGuests,
      nights,
      subtotal,
      taxAmount,
      totalPrice,
      typeof body.special_requests === 'string' ? body.special_requests.trim() : ''
    )
    .run();

  const newId = result.meta.last_row_id;
  const bookingRef = `GH-${1000 + Number(newId)}`;
  await c.env.DB.prepare('UPDATE bookings SET booking_reference = ? WHERE id = ?').bind(bookingRef, newId).run();

  let loyaltyAward = { awarded: 0, bonus: 0, total: 0 };
  if (matchedUser) {
    loyaltyAward = await awardLoyaltyForBooking(c.env.DB, {
      userId: matchedUser,
      bookingId: Number(newId),
      amountPaid: totalPrice,
      reasonLabel: `Auto-earned from booking ${bookingRef}`,
    });
  }

  const created = await c.env.DB.prepare(
    'SELECT b.*, r.room_name, r.price_per_night FROM bookings b JOIN rooms r ON b.room_id = r.id WHERE b.id = ?'
  )
    .bind(newId)
    .first();

  return c.json(
    {
      ...created,
      subtotal,
      tax_percentage: taxPercentage,
      tax_amount: taxAmount,
      seasonal_multiplier: seasonalMultiplier,
      seasonal_rule_name: seasonalRuleName,
      loyalty_awarded: loyaltyAward,
      currency: settings?.currency || 'NPR',
    },
    201
  );
});

app.post('/api/bookings/:id/cancel', requireCustomerAuth, async (c) => {
  const id = Number(c.req.param('id'));
  if (Number.isNaN(id)) return c.json({ error: 'Invalid booking ID' }, 400);
  const customer = c.get('customer');
  const booking = await c.env.DB.prepare('SELECT * FROM bookings WHERE id = ?').bind(id).first();
  if (!booking) return c.json({ error: 'Booking not found' }, 404);
  if (booking.user_id !== customer.id && booking.email.toLowerCase() !== customer.email.toLowerCase()) {
    return c.json({ error: 'You can only cancel your own bookings' }, 403);
  }
  if (['Checked In', 'Checked Out', 'Cancelled'].includes(booking.booking_status)) {
    return c.json({ error: `Cannot cancel a booking with status '${booking.booking_status}'` }, 400);
  }
  await c.env.DB.prepare("UPDATE bookings SET booking_status = 'Cancelled' WHERE id = ?").bind(id).run();
  if (booking.user_id) {
    await reverseLoyaltyForBooking(c.env.DB, { userId: booking.user_id, bookingId: booking.id });
  }
  return c.json({ message: 'Booking cancelled successfully', id });
});

// Public contact form submission
app.post('/api/contact', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
  const message = typeof body.message === 'string' ? body.message.trim() : '';

  if (!name) return c.json({ error: 'Name is required' }, 400);
  if (!isValidEmail(email)) return c.json({ error: 'Valid email address is required' }, 400);
  if (!subject) return c.json({ error: 'Subject is required' }, 400);
  if (!message || message.length < 5) return c.json({ error: 'Message must be at least 5 characters long' }, 400);

  const result = await c.env.DB.prepare(
    'INSERT INTO contact_messages (name, email, subject, message) VALUES (?, ?, ?, ?)'
  )
    .bind(name, email, subject, message)
    .run();
  const created = await c.env.DB.prepare('SELECT * FROM contact_messages WHERE id = ?')
    .bind(result.meta.last_row_id)
    .first();
  return c.json(created, 201);
});

// Public Customer Account Auth & Dashboard (no admin user listing)
app.post('/api/customers/register', authLimiter, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const fullName = typeof body.full_name === 'string' ? body.full_name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = body.password;
  const cleanPhone = typeof body.phone === 'string' ? body.phone.trim() : '';

  if (!fullName || fullName.length < 2) return c.json({ error: 'Full name is required' }, 400);
  if (!isValidEmail(email)) return c.json({ error: 'Please enter a valid email address' }, 400);
  if (!password || String(password).length < 6) {
    return c.json({ error: 'Password must be at least 6 characters long' }, 400);
  }

  const existing = await c.env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
  if (existing) return c.json({ error: 'An account with this email address already exists. Please sign in.' }, 409);

  const hashedPassword = await hashPassword(String(password));
  const nowIso = new Date().toISOString();
  const insert = await c.env.DB.prepare(
    `INSERT INTO users (full_name, email, password, phone, is_verified, last_login)
     VALUES (?, ?, ?, ?, 1, ?)`
  )
    .bind(fullName, email, hashedPassword, cleanPhone, nowIso)
    .run();

  const user = await c.env.DB.prepare(
    'SELECT id, full_name, email, phone, is_verified, vip_tier FROM users WHERE id = ?'
  )
    .bind(insert.meta.last_row_id)
    .first();

  await ensureWallet(c.env.DB, user.id);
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
      customer: { ...user, is_verified: true },
    },
    201
  );
});

app.post('/api/customers/login', authLimiter, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = body.password;
  if (!email || !password) return c.json({ error: 'Email address and password are required' }, 400);

  const user = await c.env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
  if (!user || !(await verifyPassword(String(password), user.password))) {
    return c.json({ error: 'Invalid email address or password' }, 401);
  }

  await c.env.DB.prepare('UPDATE users SET is_verified = 1, last_login = ? WHERE id = ?')
    .bind(new Date().toISOString(), user.id)
    .run();
  await ensureWallet(c.env.DB, user.id);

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

app.post('/api/customers/refresh', async (c) => {
  const { refreshToken } = (await c.req.json().catch(() => ({}))) || {};
  if (!refreshToken) return c.json({ error: 'Refresh token is required' }, 400);
  try {
    const decoded = await verifyRefreshToken(c.env, refreshToken);
    const user = await c.env.DB.prepare('SELECT id, email, refresh_token FROM users WHERE id = ?').bind(decoded.id).first();
    if (!user || user.refresh_token !== refreshToken) return c.json({ error: 'Invalid refresh token' }, 401);
    const newToken = await signToken(c.env, { id: user.id, email: user.email, type: 'customer' }, '12h');
    const newRefreshToken = await signRefreshToken(c.env, { id: user.id, email: user.email, type: 'customer' });
    await c.env.DB.prepare('UPDATE users SET refresh_token = ? WHERE id = ?').bind(newRefreshToken, user.id).run();
    return c.json({ token: newToken, refreshToken: newRefreshToken });
  } catch {
    return c.json({ error: 'Refresh token expired or invalid' }, 401);
  }
});

app.post('/api/customers/reset-password', authLimiter, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const newPassword = body.new_password;
  if (!isValidEmail(email)) return c.json({ error: 'Please enter a valid email address' }, 400);
  if (!newPassword || String(newPassword).length < 6) {
    return c.json({ error: 'New password must be at least 6 characters long' }, 400);
  }
  const user = await c.env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
  if (!user) return c.json({ error: 'No account found for this email address' }, 404);
  const hashed = await hashPassword(String(newPassword));
  await c.env.DB.prepare("UPDATE users SET password = ?, is_verified = 1, refresh_token = '' WHERE id = ?")
    .bind(hashed, user.id)
    .run();
  return c.json({ message: 'Password updated successfully. You can now sign in with your new password.' });
});

app.get('/api/customers/dashboard', requireCustomerAuth, async (c) => {
  const customer = c.get('customer');
  await ensureWallet(c.env.DB, customer.id);
  const [wallet, loyaltyRules, loyaltyTxRes, bookingsRes, paymentsRes, notificationsRes] = await Promise.all([
    c.env.DB.prepare('SELECT * FROM loyalty_wallets WHERE user_id = ?').bind(customer.id).first(),
    c.env.DB.prepare('SELECT * FROM loyalty_rules WHERE id = 1').first(),
    c.env.DB.prepare('SELECT * FROM loyalty_transactions WHERE user_id = ? ORDER BY id DESC LIMIT 30').bind(customer.id).all(),
    c.env.DB.prepare(
      `SELECT b.*, r.room_name, r.category, r.room_image, r.price_per_night
       FROM bookings b JOIN rooms r ON b.room_id = r.id
       WHERE b.user_id = ? OR LOWER(b.email) = LOWER(?) ORDER BY b.id DESC`
    )
      .bind(customer.id, customer.email)
      .all(),
    c.env.DB.prepare(
      `SELECT p.*, b.booking_reference, r.room_name
       FROM payments p JOIN bookings b ON p.booking_id = b.id JOIN rooms r ON b.room_id = r.id
       WHERE p.user_id = ? OR LOWER(b.email) = LOWER(?) ORDER BY p.id DESC`
    )
      .bind(customer.id, customer.email)
      .all(),
    c.env.DB.prepare(
      "SELECT * FROM notifications WHERE recipient_role = 'customer' AND recipient_id = ? ORDER BY id DESC LIMIT 20"
    )
      .bind(customer.id)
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

app.put('/api/customers/profile', requireCustomerAuth, async (c) => {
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

app.put('/api/customers/password', requireCustomerAuth, async (c) => {
  const customer = c.get('customer');
  const { current_password, new_password } = (await c.req.json().catch(() => ({}))) || {};
  if (!current_password || !new_password || String(new_password).length < 6) {
    return c.json({ error: 'Current password and new password (min 6 chars) are required' }, 400);
  }
  const user = await c.env.DB.prepare('SELECT password FROM users WHERE id = ?').bind(customer.id).first();
  if (!user || !(await verifyPassword(String(current_password), user.password))) {
    return c.json({ error: 'Current password is incorrect' }, 400);
  }
  const hashed = await hashPassword(String(new_password));
  await c.env.DB.prepare('UPDATE users SET password = ? WHERE id = ?').bind(hashed, customer.id).run();
  return c.json({ message: 'Password changed successfully' });
});

// Public loyalty rules & customer wallet
app.get('/api/loyalty/rules', async (c) => c.json(await getLoyaltyRules(c.env.DB)));
app.get('/api/loyalty/me', requireCustomerAuth, async (c) => {
  const customer = c.get('customer');
  const wallet = await ensureWallet(c.env.DB, customer.id);
  const { results: transactions } = await c.env.DB.prepare(
    'SELECT * FROM loyalty_transactions WHERE user_id = ? ORDER BY id DESC LIMIT 50'
  )
    .bind(customer.id)
    .all();
  return c.json({ wallet, rules: await getLoyaltyRules(c.env.DB), transactions });
});

// Public payments (block admin PUT/list/refund on public-only worker)
app.put('/api/payments/settings', (c) => c.json({ error: 'Not available on public website' }, 403));
app.get('/api/payments', (c) => c.json({ error: 'Not available on public website' }, 403));
app.post('/api/payments/:id/refund', (c) => c.json({ error: 'Not available on public website' }, 403));
app.route('/api/payments', paymentRoutes);

// Public reviews & restaurant menu
app.get('/api/operations/restaurant/menu', async (c) => {
  const { results } = await c.env.DB.prepare('SELECT * FROM menu_items ORDER BY category ASC, name ASC').all();
  return c.json(results);
});

app.get('/api/operations/reviews/:roomId', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT rv.*, u.full_name AS guest_name FROM reviews rv JOIN users u ON rv.user_id = u.id
     WHERE rv.room_id = ? ORDER BY rv.id DESC`
  )
    .bind(Number(c.req.param('roomId')))
    .all();
  return c.json(results);
});

app.post('/api/operations/reviews', requireCustomerAuth, async (c) => {
  const customer = c.get('customer');
  const { room_id, booking_id = null, rating, comment } = (await c.req.json().catch(() => ({}))) || {};
  const roomIdNum = Number(room_id);
  const r = Number(rating);
  if (!room_id || Number.isNaN(roomIdNum) || !Number.isInteger(r) || r < 1 || r > 5 || !comment?.trim()) {
    return c.json({ error: 'Valid room, rating (1-5), and comment are required' }, 400);
  }
  const booking = booking_id
    ? await c.env.DB.prepare('SELECT id, room_id, user_id, email FROM bookings WHERE id = ? AND room_id = ?')
        .bind(Number(booking_id), roomIdNum)
        .first()
    : await c.env.DB.prepare(
        "SELECT id, room_id, user_id, email FROM bookings WHERE room_id = ? AND (user_id = ? OR LOWER(email) = LOWER(?)) AND booking_status != 'Cancelled' ORDER BY id DESC LIMIT 1"
      )
        .bind(roomIdNum, customer.id, customer.email)
        .first();
  if (!booking || (booking.user_id !== customer.id && booking.email.toLowerCase() !== customer.email.toLowerCase())) {
    return c.json({ error: 'You can only review rooms from your own reservations' }, 403);
  }
  const existing = await c.env.DB.prepare('SELECT id FROM reviews WHERE user_id = ? AND booking_id = ?')
    .bind(customer.id, booking.id)
    .first();
  if (existing) return c.json({ error: 'You have already submitted a review for this stay' }, 409);
  const ins = await c.env.DB.prepare(
    'INSERT INTO reviews (user_id, room_id, booking_id, rating, comment) VALUES (?, ?, ?, ?, ?)'
  )
    .bind(customer.id, roomIdNum, booking.id, r, comment.trim())
    .run();
  return c.json(await c.env.DB.prepare('SELECT * FROM reviews WHERE id = ?').bind(ins.meta.last_row_id).first(), 201);
});

app.notFound(async (c) => {
  const url = new URL(c.req.url);
  if (url.pathname.startsWith('/api/')) {
    return c.json({ error: 'Not found on public website' }, 404);
  }
  if (c.env?.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw);
  }
  return c.text('Not Found', 404);
});

app.onError((err, c) => {
  console.error(
    JSON.stringify({
      message: 'public_worker_error',
      path: new URL(c.req.url).pathname,
      error: err instanceof Error ? err.message : String(err),
    })
  );
  return c.json({ error: err?.message || 'Internal server error' }, err?.status || 500);
});

export default app;
