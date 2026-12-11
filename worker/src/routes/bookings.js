import { Hono } from 'hono';
import {
  optionalCustomerAuth,
  requireAdminAuth,
  requireAdminOrStaff,
  requireCustomerAuth,
} from '../middleware/auth.js';
import { getEffectiveNightlyRate, hasOverlappingConfirmedBooking } from './rooms.js';
import { awardLoyaltyForBooking, resolveBookingUserId, reverseLoyaltyForBooking } from '../services/loyaltyService.js';
import { createNotification, logAudit, logStaffActivity } from '../services/auditService.js';
import { calculateNights, getTodayDateString, isValidDateString, isValidEmail } from '../utils/validators.js';

const bookings = new Hono();
const ALLOWED_BOOKING_STATUSES = ['Pending', 'Confirmed', 'Checked In', 'Checked Out', 'Cancelled'];

function generateBookingRef(id) {
  return `GH-${1000 + Number(id)}`;
}

bookings.post('/', optionalCustomerAuth, async (c) => {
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

  const today = getTodayDateString();
  if (checkInDate < today) return c.json({ error: 'Past booking dates are not allowed' }, 400);
  if (checkOutDate <= checkInDate) return c.json({ error: 'Check-out date must be after check-in date' }, 400);

  const room = await c.env.DB.prepare('SELECT * FROM rooms WHERE id = ?').bind(roomId).first();
  if (!room) return c.json({ error: 'Selected room not found' }, 404);
  if (room.availability_status !== 'Available') {
    return c.json({ error: `Selected room is currently ${room.availability_status} and cannot be booked` }, 400);
  }

  if (!Number.isInteger(numberOfGuests) || numberOfGuests < 1) {
    return c.json({ error: 'Number of guests must be at least 1' }, 400);
  }
  if (numberOfGuests > Number(room.capacity)) {
    return c.json(
      { error: `Guest count (${numberOfGuests}) exceeds the room capacity of ${room.capacity} guests` },
      400
    );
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

  const customer = c.get('customer');
  let matchedUser = customer?.id || null;
  if (!matchedUser) {
    const emailUser = await c.env.DB.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').bind(email).first();
    matchedUser = emailUser?.id || null;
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
  const bookingRef = generateBookingRef(newId);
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
    `SELECT b.*, r.room_name, r.price_per_night
     FROM bookings b
     JOIN rooms r ON b.room_id = r.id
     WHERE b.id = ?`
  )
    .bind(newId)
    .first();

  const currency = settings?.currency || 'NPR';
  const bookingNotice = `${guestName} booked ${room.room_name} (${checkInDate} → ${checkOutDate}, ${nights}n) — ${currency} ${totalPrice}.`;
  await createNotification(c.env.DB, {
    recipientRole: 'admin',
    title: `New Booking (${bookingRef})`,
    message: bookingNotice,
  });
  await createNotification(c.env.DB, {
    recipientRole: 'manager',
    title: `New Booking (${bookingRef})`,
    message: bookingNotice,
  });

  return c.json(
    {
      ...created,
      subtotal,
      tax_percentage: taxPercentage,
      tax_amount: taxAmount,
      seasonal_multiplier: seasonalMultiplier,
      seasonal_rule_name: seasonalRuleName,
      loyalty_awarded: loyaltyAward,
      currency,
    },
    201
  );
});

bookings.get('/stats', requireAdminAuth, async (c) => {
  const [
    totalBookingsRow,
    pendingRow,
    confirmedRow,
    checkedInRow,
    totalRoomsRow,
    availableRoomsRow,
    occupiedRoomsRow,
    totalMessagesRow,
    recentBookingsRes,
  ] = await Promise.all([
    c.env.DB.prepare('SELECT COUNT(*) AS count FROM bookings').first(),
    c.env.DB.prepare("SELECT COUNT(*) AS count FROM bookings WHERE booking_status = 'Pending'").first(),
    c.env.DB.prepare("SELECT COUNT(*) AS count FROM bookings WHERE booking_status = 'Confirmed'").first(),
    c.env.DB.prepare("SELECT COUNT(*) AS count FROM bookings WHERE booking_status = 'Checked In'").first(),
    c.env.DB.prepare('SELECT COUNT(*) AS count FROM rooms').first(),
    c.env.DB.prepare("SELECT COUNT(*) AS count FROM rooms WHERE availability_status = 'Available'").first(),
    c.env.DB.prepare("SELECT COUNT(DISTINCT room_id) AS count FROM bookings WHERE booking_status = 'Checked In'").first(),
    c.env.DB.prepare('SELECT COUNT(*) AS count FROM contact_messages').first(),
    c.env.DB.prepare(
      `SELECT b.*, r.room_name
       FROM bookings b
       JOIN rooms r ON b.room_id = r.id
       ORDER BY b.id DESC
       LIMIT 5`
    ).all(),
  ]);

  return c.json({
    totalBookings: Number(totalBookingsRow?.count || 0),
    totalRooms: Number(totalRoomsRow?.count || 0),
    availableRooms: Number(availableRoomsRow?.count || 0),
    occupiedRooms: Number(occupiedRoomsRow?.count || 0),
    pendingBookings: Number(pendingRow?.count || 0),
    confirmedBookings: Number(confirmedRow?.count || 0),
    checkedInBookings: Number(checkedInRow?.count || 0),
    totalMessages: Number(totalMessagesRow?.count || 0),
    recentBookings: recentBookingsRes.results,
  });
});

bookings.get('/', requireAdminOrStaff(['Receptionist', 'Manager', 'Accountant']), async (c) => {
  const status = c.req.query('status');
  const search = c.req.query('search');
  let query = `
    SELECT b.*, r.room_name, r.category
    FROM bookings b
    JOIN rooms r ON b.room_id = r.id
    WHERE 1=1
  `;
  const params = [];

  if (status && status !== 'All') {
    query += ' AND b.booking_status = ?';
    params.push(String(status).trim());
  }
  if (search && String(search).trim()) {
    const term = `%${String(search).trim()}%`;
    query += ' AND (b.booking_reference LIKE ? OR b.guest_name LIKE ? OR b.email LIKE ? OR r.room_name LIKE ?)';
    params.push(term, term, term, term);
  }
  query += ' ORDER BY b.id DESC';

  const { results } = await c.env.DB.prepare(query).bind(...params).all();
  return c.json(results);
});

bookings.patch('/:id/status', requireAdminOrStaff(['Receptionist', 'Manager']), async (c) => {
  const id = Number(c.req.param('id'));
  if (Number.isNaN(id)) return c.json({ error: 'Invalid booking ID' }, 400);

  const body = await c.req.json().catch(() => ({}));
  const nextStatus = body?.booking_status || body?.status;
  if (!ALLOWED_BOOKING_STATUSES.includes(nextStatus)) {
    return c.json({ error: `Booking status must be one of: ${ALLOWED_BOOKING_STATUSES.join(', ')}` }, 400);
  }

  const booking = await c.env.DB.prepare('SELECT * FROM bookings WHERE id = ?').bind(id).first();
  if (!booking) return c.json({ error: 'Booking not found' }, 404);

  if (
    (nextStatus === 'Confirmed' || nextStatus === 'Checked In') &&
    (await hasOverlappingConfirmedBooking(c.env.DB, booking.room_id, booking.check_in_date, booking.check_out_date, booking.id))
  ) {
    return c.json(
      { error: 'Cannot confirm or check in: dates overlap with another confirmed/in-house reservation for this room' },
      409
    );
  }

  const statements = [c.env.DB.prepare('UPDATE bookings SET booking_status = ? WHERE id = ?').bind(nextStatus, id)];

  if (nextStatus === 'Checked Out') {
    statements.push(c.env.DB.prepare("UPDATE rooms SET cleaning_status = 'Dirty' WHERE id = ?").bind(booking.room_id));
    statements.push(
      c.env.DB.prepare(
        `INSERT INTO housekeeping_tasks (room_id, status, priority, notes)
         VALUES (?, 'Dirty', 'High', ?)`
      ).bind(booking.room_id, `Checkout turnover for ${booking.booking_reference || `#${booking.id}`}`)
    );
  }

  await c.env.DB.batch(statements);

  const resolvedUserId = await resolveBookingUserId(c.env.DB, booking);
  if (['Confirmed', 'Checked In', 'Checked Out'].includes(nextStatus) && resolvedUserId) {
    await awardLoyaltyForBooking(c.env.DB, {
      userId: resolvedUserId,
      bookingId: booking.id,
      amountPaid: booking.total_price,
      reasonLabel: `Auto-earned from booking ${booking.booking_reference || `#${booking.id}`}`,
    });
  }
  if (nextStatus === 'Cancelled' && resolvedUserId) {
    await reverseLoyaltyForBooking(c.env.DB, { userId: resolvedUserId, bookingId: booking.id });
  }

  const actor = c.get('actor');
  const staff = c.get('staff');
  await logAudit(c.env.DB, {
    actorRole: actor?.role || 'admin',
    actorId: actor?.id || null,
    actorName: actor?.name || 'admin',
    action: 'UPDATE_BOOKING_STATUS',
    target: `booking:${id}`,
    details: `${booking.booking_reference || `#${id}`}: ${booking.booking_status} -> ${nextStatus}`,
  });

  if (staff) {
    await logStaffActivity(
      c.env.DB,
      staff.id,
      'BOOKING_STATUS_UPDATED',
      `${booking.booking_reference || `#${id}`} (${booking.guest_name}): ${booking.booking_status} -> ${nextStatus}`
    );
  }

  await createNotification(c.env.DB, {
    recipientRole: 'manager',
    title: `Booking ${nextStatus} (${booking.booking_reference || `#${id}`})`,
    message: `${booking.guest_name}'s reservation status changed from ${booking.booking_status} to ${nextStatus}.`,
  });

  if (booking.user_id) {
    await createNotification(c.env.DB, {
      recipientRole: 'customer',
      recipientId: booking.user_id,
      title: `Booking ${nextStatus} (${booking.booking_reference || `#${id}`})`,
      message: `Your reservation status has been updated to ${nextStatus}.`,
    });
  }

  const updated = await c.env.DB.prepare(
    `SELECT b.*, r.room_name, r.category
     FROM bookings b
     JOIN rooms r ON b.room_id = r.id
     WHERE b.id = ?`
  )
    .bind(id)
    .first();

  return c.json(updated);
});

bookings.post('/:id/cancel', requireCustomerAuth, async (c) => {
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

  await createNotification(c.env.DB, {
    recipientRole: 'admin',
    title: `Booking Cancelled (${booking.booking_reference || `#${id}`})`,
    message: `${booking.guest_name} cancelled reservation ${booking.booking_reference || `#${id}`}.`,
  });
  await createNotification(c.env.DB, {
    recipientRole: 'manager',
    title: `Booking Cancelled (${booking.booking_reference || `#${id}`})`,
    message: `${booking.guest_name} cancelled reservation ${booking.booking_reference || `#${id}`}.`,
  });

  return c.json({ message: 'Booking cancelled successfully', id });
});

bookings.delete('/:id', requireAdminOrStaff(['Manager']), async (c) => {
  const id = Number(c.req.param('id'));
  if (Number.isNaN(id)) return c.json({ error: 'Invalid booking ID' }, 400);

  const existing = await c.env.DB.prepare('SELECT id, booking_reference FROM bookings WHERE id = ?').bind(id).first();
  if (!existing) return c.json({ error: 'Booking not found' }, 404);

  await c.env.DB.prepare('DELETE FROM bookings WHERE id = ?').bind(id).run();
  const staff = c.get('staff');
  const actor = c.get('actor');
  if (staff) {
    await logStaffActivity(c.env.DB, staff.id, 'BOOKING_DELETED', `Deleted booking ${existing.booking_reference || `#${id}`}`);
  }
  await logAudit(c.env.DB, {
    actorRole: actor?.role || 'admin',
    actorId: actor?.id || null,
    actorName: actor?.name || 'admin',
    action: 'DELETE_BOOKING',
    target: `booking:${id}`,
    details: existing.booking_reference || `#${id}`,
  });

  return c.json({ message: 'Booking deleted successfully', id });
});

export default bookings;
