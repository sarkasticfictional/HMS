import db from '../config/db.js';
import { getEffectiveNightlyRate, hasOverlappingConfirmedBooking } from './roomController.js';
import { awardLoyaltyForBooking, resolveBookingUserId, reverseLoyaltyForBooking } from '../services/loyaltyService.js';
import { logAudit, createNotification } from '../services/auditService.js';
import { logStaffActivity } from './staffController.js';
import {
  calculateNights,
  getTodayDateString,
  isValidDateString,
  isValidEmail,
} from '../utils/validators.js';

const ALLOWED_BOOKING_STATUSES = ['Pending', 'Confirmed', 'Checked In', 'Checked Out', 'Cancelled'];

function generateBookingRef(id) {
  return `GH-${1000 + Number(id)}`;
}

export function createBooking(req, res) {
  const body = req.body || {};
  const guestName = typeof body.guest_name === 'string' ? body.guest_name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const roomId = Number(body.room_id);
  const checkInDate = body.check_in_date;
  const checkOutDate = body.check_out_date;
  const numberOfGuests = Number(body.number_of_guests);

  if (!guestName) {
    return res.status(400).json({ error: 'Guest full name is required' });
  }
  if (!isValidEmail(email)) {
    return res.status(400).json({ error: 'Valid email address is required' });
  }
  if (!phone || phone.length < 5) {
    return res.status(400).json({ error: 'Valid phone number is required' });
  }
  if (Number.isNaN(roomId)) {
    return res.status(400).json({ error: 'Please select a valid room' });
  }
  if (!isValidDateString(checkInDate) || !isValidDateString(checkOutDate)) {
    return res.status(400).json({ error: 'Valid check-in and check-out dates (YYYY-MM-DD) are required' });
  }

  const today = getTodayDateString();
  if (checkInDate < today) {
    return res.status(400).json({ error: 'Past booking dates are not allowed' });
  }
  if (checkOutDate <= checkInDate) {
    return res.status(400).json({ error: 'Check-out date must be after check-in date' });
  }

  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(roomId);
  if (!room) {
    return res.status(404).json({ error: 'Selected room not found' });
  }

  if (room.availability_status !== 'Available') {
    return res.status(400).json({
      error: `Selected room is currently ${room.availability_status} and cannot be booked`,
    });
  }

  if (!Number.isInteger(numberOfGuests) || numberOfGuests < 1) {
    return res.status(400).json({ error: 'Number of guests must be at least 1' });
  }
  if (numberOfGuests > Number(room.capacity)) {
    return res.status(400).json({
      error: `Guest count (${numberOfGuests}) exceeds the room capacity of ${room.capacity} guests`,
    });
  }

  if (hasOverlappingConfirmedBooking(room.id, checkInDate, checkOutDate)) {
    return res.status(409).json({
      error: 'Selected dates overlap with an existing confirmed booking for this room',
    });
  }

  const settings = db.prepare('SELECT tax_percentage, currency FROM hotel_settings WHERE id = 1').get();
  const taxPercentage = Number(settings?.tax_percentage ?? 0);
  const nights = calculateNights(checkInDate, checkOutDate);
  const { effectivePrice, seasonalMultiplier, seasonalRuleName } = getEffectiveNightlyRate(room, checkInDate, checkOutDate);
  const subtotal = Number((nights * effectivePrice).toFixed(2));
  const taxAmount = Number(((subtotal * taxPercentage) / 100).toFixed(2));
  const totalPrice = Number((subtotal + taxAmount).toFixed(2));

  const matchedUser =
    req.customer?.id ||
    db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').get(email)?.id ||
    null;

  const result = db.prepare(`
    INSERT INTO bookings (
      user_id, guest_name, email, phone, room_id, check_in_date, check_out_date,
      number_of_guests, number_of_nights, subtotal, tax_amount, total_price,
      booking_status, payment_status, special_requests
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', 'Pending', ?)
  `).run(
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
  );

  const newId = result.lastInsertRowid;
  const bookingRef = generateBookingRef(newId);
  db.prepare('UPDATE bookings SET booking_reference = ? WHERE id = ?').run(bookingRef, newId);

  // Auto-add loyalty points directly to the user's wallet on booking
  let loyaltyAward = { awarded: 0, bonus: 0, total: 0 };
  if (matchedUser) {
    loyaltyAward = awardLoyaltyForBooking({
      userId: matchedUser,
      bookingId: Number(newId),
      amountPaid: totalPrice,
      reasonLabel: `Auto-earned from booking ${bookingRef}`,
    });
  }

  const created = db.prepare(`
    SELECT b.*, r.room_name, r.price_per_night
    FROM bookings b
    JOIN rooms r ON b.room_id = r.id
    WHERE b.id = ?
  `).get(newId);

  const currency = settings?.currency || 'NPR';
  const bookingNotice = `${guestName} booked ${room.room_name} (${checkInDate} → ${checkOutDate}, ${nights}n) — ${currency} ${totalPrice}.`;
  createNotification({
    recipientRole: 'admin',
    title: `New Booking (${bookingRef})`,
    message: bookingNotice,
  });
  createNotification({
    recipientRole: 'manager',
    title: `New Booking (${bookingRef})`,
    message: bookingNotice,
  });

  return res.status(201).json({
    ...created,
    subtotal,
    tax_percentage: taxPercentage,
    tax_amount: taxAmount,
    seasonal_multiplier: seasonalMultiplier,
    seasonal_rule_name: seasonalRuleName,
    loyalty_awarded: loyaltyAward,
    currency,
  });
}

export function getAllBookings(req, res) {
  const { status, search } = req.query;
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
  const rows = db.prepare(query).all(...params);
  return res.json(rows);
}

export function updateBookingStatus(req, res) {
  const id = Number(req.params.id);
  if (Number.isNaN(id)) return res.status(400).json({ error: 'Invalid booking ID' });

  const nextStatus = req.body?.booking_status || req.body?.status;
  if (!ALLOWED_BOOKING_STATUSES.includes(nextStatus)) {
    return res.status(400).json({
      error: `Booking status must be one of: ${ALLOWED_BOOKING_STATUSES.join(', ')}`,
    });
  }

  const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
  if (!booking) return res.status(404).json({ error: 'Booking not found' });

  if (
    (nextStatus === 'Confirmed' || nextStatus === 'Checked In') &&
    hasOverlappingConfirmedBooking(booking.room_id, booking.check_in_date, booking.check_out_date, booking.id)
  ) {
    return res.status(409).json({
      error: 'Cannot confirm or check in: dates overlap with another confirmed/in-house reservation for this room',
    });
  }

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare('UPDATE bookings SET booking_status = ? WHERE id = ?').run(nextStatus, id);

    // Automatically mark room dirty for housekeeping upon guest checkout
    if (nextStatus === 'Checked Out') {
      db.prepare("UPDATE rooms SET cleaning_status = 'Dirty' WHERE id = ?").run(booking.room_id);
      db.prepare(`
        INSERT INTO housekeeping_tasks (room_id, status, priority, notes)
        VALUES (?, 'Dirty', 'High', ?)
      `).run(booking.room_id, `Checkout turnover for ${booking.booking_reference || `#${booking.id}`}`);
    }

    const resolvedUserId = resolveBookingUserId(booking);

    // Ensure loyalty points are automatically credited when booking is Confirmed / Checked In / Checked Out
    if (['Confirmed', 'Checked In', 'Checked Out'].includes(nextStatus) && resolvedUserId) {
      awardLoyaltyForBooking({
        userId: resolvedUserId,
        bookingId: booking.id,
        amountPaid: booking.total_price,
        reasonLabel: `Auto-earned from booking ${booking.booking_reference || `#${booking.id}`}`,
      });
    }

    // Reverse any earned/redeemed loyalty credits when a booking is cancelled
    if (nextStatus === 'Cancelled' && resolvedUserId) {
      reverseLoyaltyForBooking({ userId: resolvedUserId, bookingId: booking.id });
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    return res.status(500).json({ error: err.message || 'Failed to update booking status' });
  }

  logAudit({
    actorRole: req.actor?.role || 'admin',
    actorId: req.actor?.id || null,
    actorName: req.actor?.name || 'admin',
    action: 'UPDATE_BOOKING_STATUS',
    target: `booking:${id}`,
    details: `${booking.booking_reference || `#${id}`}: ${booking.booking_status} -> ${nextStatus}`,
  });

  if (req.staff) {
    logStaffActivity(
      req.staff.id,
      'BOOKING_STATUS_UPDATED',
      `${booking.booking_reference || `#${id}`} (${booking.guest_name}): ${booking.booking_status} -> ${nextStatus}`
    );
  }

  createNotification({
    recipientRole: 'manager',
    title: `Booking ${nextStatus} (${booking.booking_reference || `#${id}`})`,
    message: `${booking.guest_name}'s reservation status changed from ${booking.booking_status} to ${nextStatus}.`,
  });

  if (booking.user_id) {
    createNotification({
      recipientRole: 'customer',
      recipientId: booking.user_id,
      title: `Booking ${nextStatus} (${booking.booking_reference || `#${id}`})`,
      message: `Your reservation status has been updated to ${nextStatus}.`,
    });
  }

  const updated = db
    .prepare(`
      SELECT b.*, r.room_name, r.category
      FROM bookings b
      JOIN rooms r ON b.room_id = r.id
      WHERE b.id = ?
    `)
    .get(id);

  return res.json(updated);
}

export function deleteBooking(req, res) {
  const id = Number(req.params.id);
  if (Number.isNaN(id)) return res.status(400).json({ error: 'Invalid booking ID' });

  const existing = db.prepare('SELECT id, booking_reference FROM bookings WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Booking not found' });

  db.prepare('DELETE FROM bookings WHERE id = ?').run(id);
  if (req.staff) {
    logStaffActivity(req.staff.id, 'BOOKING_DELETED', `Deleted booking ${existing.booking_reference || `#${id}`}`);
  }
  logAudit({
    actorRole: req.actor?.role || 'admin',
    actorId: req.actor?.id || null,
    actorName: req.actor?.name || 'admin',
    action: 'DELETE_BOOKING',
    target: `booking:${id}`,
    details: existing.booking_reference || `#${id}`,
  });

  return res.json({ message: 'Booking deleted successfully', id });
}

export function getDashboardStats(req, res) {
  const totalBookings = db.prepare('SELECT COUNT(*) AS count FROM bookings').get().count;
  const pendingBookings = db.prepare("SELECT COUNT(*) AS count FROM bookings WHERE booking_status = 'Pending'").get().count;
  const confirmedBookings = db.prepare("SELECT COUNT(*) AS count FROM bookings WHERE booking_status = 'Confirmed'").get().count;
  const checkedInBookings = db.prepare("SELECT COUNT(*) AS count FROM bookings WHERE booking_status = 'Checked In'").get().count;

  const totalRooms = db.prepare('SELECT COUNT(*) AS count FROM rooms').get().count;
  const availableRooms = db.prepare("SELECT COUNT(*) AS count FROM rooms WHERE availability_status = 'Available'").get().count;
  const occupiedRooms = db.prepare(
    "SELECT COUNT(DISTINCT room_id) AS count FROM bookings WHERE booking_status = 'Checked In'"
  ).get().count;

  const totalMessages = db.prepare('SELECT COUNT(*) AS count FROM contact_messages').get().count;

  const recentBookings = db.prepare(`
    SELECT b.*, r.room_name
    FROM bookings b
    JOIN rooms r ON b.room_id = r.id
    ORDER BY b.id DESC
    LIMIT 5
  `).all();

  return res.json({
    totalBookings,
    totalRooms,
    availableRooms,
    occupiedRooms,
    pendingBookings,
    confirmedBookings,
    checkedInBookings,
    totalMessages,
    recentBookings,
  });
}

export function cancelCustomerBooking(req, res) {
  const id = Number(req.params.id);
  if (Number.isNaN(id)) return res.status(400).json({ error: 'Invalid booking ID' });

  const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
  if (!booking) return res.status(404).json({ error: 'Booking not found' });

  if (booking.user_id !== req.customer.id && booking.email.toLowerCase() !== req.customer.email.toLowerCase()) {
    return res.status(403).json({ error: 'You can only cancel your own bookings' });
  }
  if (['Checked In', 'Checked Out', 'Cancelled'].includes(booking.booking_status)) {
    return res.status(400).json({ error: `Cannot cancel a booking with status '${booking.booking_status}'` });
  }

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare("UPDATE bookings SET booking_status = 'Cancelled' WHERE id = ?").run(id);
    if (booking.user_id) {
      reverseLoyaltyForBooking({ userId: booking.user_id, bookingId: booking.id });
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    return res.status(500).json({ error: err.message || 'Failed to cancel booking' });
  }

  createNotification({
    recipientRole: 'admin',
    title: `Booking Cancelled (${booking.booking_reference || `#${id}`})`,
    message: `${booking.guest_name} cancelled reservation ${booking.booking_reference || `#${id}`}.`,
  });
  createNotification({
    recipientRole: 'manager',
    title: `Booking Cancelled (${booking.booking_reference || `#${id}`})`,
    message: `${booking.guest_name} cancelled reservation ${booking.booking_reference || `#${id}`}.`,
  });

  return res.json({ message: 'Booking cancelled successfully', id });
}
