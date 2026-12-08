import db from '../config/db.js';
import { logStaffActivity } from './staffController.js';
import {
  calculateNights,
  getTodayDateString,
  isValidDateString,
  safeJsonParse,
} from '../utils/validators.js';

const ALLOWED_STATUSES = ['Available', 'Occupied', 'Unavailable', 'Under Maintenance', 'Out of Service'];

export function formatRoom(row) {
  if (!row) return null;
  return {
    ...row,
    price_per_night: Number(row.price_per_night),
    capacity: Number(row.capacity),
    amenities: safeJsonParse(row.amenities, []),
    gallery_images: safeJsonParse(row.gallery_images, []),
  };
}

export function getEffectiveNightlyRate(room, checkInDate, checkOutDate) {
  const basePrice = Number(room.price_per_night);
  if (!checkInDate || !checkOutDate) {
    return { effectivePrice: basePrice, seasonalMultiplier: 1, seasonalRuleName: null };
  }
  const rules = db
    .prepare(`
      SELECT name, multiplier FROM seasonal_pricing
      WHERE is_active = 1
        AND (LOWER(room_category) = 'all' OR LOWER(room_category) = LOWER(?))
        AND start_date < ?
        AND end_date >= ?
      ORDER BY multiplier DESC
      LIMIT 1
    `)
    .all(room.category || 'Standard', checkOutDate, checkInDate);

  if (rules.length > 0 && Number(rules[0].multiplier) > 0) {
    const mult = Number(rules[0].multiplier);
    return {
      effectivePrice: Number((basePrice * mult).toFixed(2)),
      seasonalMultiplier: mult,
      seasonalRuleName: rules[0].name,
    };
  }
  return { effectivePrice: basePrice, seasonalMultiplier: 1, seasonalRuleName: null };
}

export function hasOverlappingConfirmedBooking(roomId, checkInDate, checkOutDate, excludeBookingId = null) {
  let query = `
    SELECT id FROM bookings
    WHERE room_id = ?
      AND booking_status IN ('Confirmed', 'Checked In')
      AND check_in_date < ?
      AND check_out_date > ?
  `;
  const params = [roomId, checkOutDate, checkInDate];

  if (excludeBookingId !== null) {
    query += ' AND id != ?';
    params.push(excludeBookingId);
  }

  const conflict = db.prepare(query).get(...params);
  return Boolean(conflict);
}

export function getAllRooms(req, res) {
  const { category, status, checkIn, checkOut, guests } = req.query;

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

  let rooms = db.prepare(query).all(...params).map(formatRoom);

  if (checkIn && checkOut) {
    if (!isValidDateString(checkIn) || !isValidDateString(checkOut) || checkOut <= checkIn) {
      return res.status(400).json({ error: 'Invalid check-in or check-out date range' });
    }
    rooms = rooms.filter(
      (room) =>
        room.availability_status === 'Available' &&
        !hasOverlappingConfirmedBooking(room.id, checkIn, checkOut)
    );
  }

  return res.json(rooms);
}

export function getRoomById(req, res) {
  const id = Number(req.params.id);
  if (Number.isNaN(id)) {
    return res.status(400).json({ error: 'Invalid room ID' });
  }

  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(id);
  if (!room) {
    return res.status(404).json({ error: 'Room not found' });
  }

  return res.json(formatRoom(room));
}

export function checkRoomAvailability(req, res) {
  const id = Number(req.params.id);
  if (Number.isNaN(id)) {
    return res.status(400).json({ error: 'Invalid room ID' });
  }

  const roomRow = db.prepare('SELECT * FROM rooms WHERE id = ?').get(id);
  if (!roomRow) {
    return res.status(404).json({ error: 'Room not found' });
  }
  const room = formatRoom(roomRow);

  const { checkIn, checkOut, guests } = req.query;
  if (!isValidDateString(checkIn) || !isValidDateString(checkOut)) {
    return res.status(400).json({ error: 'Valid checkIn and checkOut dates (YYYY-MM-DD) are required' });
  }

  const today = getTodayDateString();
  if (checkIn < today) {
    return res.json({
      available: false,
      reason: 'Check-in date cannot be in the past.',
      room,
    });
  }

  if (checkOut <= checkIn) {
    return res.json({
      available: false,
      reason: 'Check-out date must be after check-in date.',
      room,
    });
  }

  if (room.availability_status !== 'Available') {
    return res.json({
      available: false,
      reason: `This room is currently marked as ${room.availability_status}.`,
      room,
    });
  }

  if (guests !== undefined && guests !== '') {
    const guestCount = Number(guests);
    if (Number.isNaN(guestCount) || guestCount < 1) {
      return res.json({ available: false, reason: 'Guest count must be at least 1.', room });
    }
    if (guestCount > room.capacity) {
      return res.json({
        available: false,
        reason: `Guest count exceeds the room capacity of ${room.capacity} guests.`,
        room,
      });
    }
  }

  const overlap = hasOverlappingConfirmedBooking(room.id, checkIn, checkOut);
  if (overlap) {
    return res.json({
      available: false,
      reason: 'This room is already booked for the selected dates.',
      room,
    });
  }

  const settings = db.prepare('SELECT tax_percentage, currency FROM hotel_settings WHERE id = 1').get();
  const taxPercentage = Number(settings?.tax_percentage ?? 0);
  const nights = calculateNights(checkIn, checkOut);
  const { effectivePrice, seasonalMultiplier, seasonalRuleName } = getEffectiveNightlyRate(room, checkIn, checkOut);
  const subtotal = Number((nights * effectivePrice).toFixed(2));
  const taxAmount = Number(((subtotal * taxPercentage) / 100).toFixed(2));
  const totalPrice = Number((subtotal + taxAmount).toFixed(2));

  return res.json({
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
}

function validateRoomPayload(body, isUpdate = false) {
  const errors = [];

  if (!isUpdate || body.room_name !== undefined) {
    if (typeof body.room_name !== 'string' || !body.room_name.trim()) {
      errors.push('Room name is required');
    }
  }

  if (!isUpdate || body.price_per_night !== undefined) {
    const price = Number(body.price_per_night);
    if (Number.isNaN(price) || price <= 0) {
      errors.push('Price per night must be greater than 0');
    }
  }

  if (!isUpdate || body.capacity !== undefined) {
    const cap = Number(body.capacity);
    if (!Number.isInteger(cap) || cap < 1 || cap > 20) {
      errors.push('Capacity must be a whole number between 1 and 20');
    }
  }

  if (body.availability_status !== undefined && !ALLOWED_STATUSES.includes(body.availability_status)) {
    errors.push(`Availability status must be one of: ${ALLOWED_STATUSES.join(', ')}`);
  }

  return errors;
}

export function createRoom(req, res) {
  const body = req.body || {};
  const errors = validateRoomPayload(body, false);
  if (errors.length > 0) {
    return res.status(400).json({ error: errors.join('. ') });
  }

  const amenities = Array.isArray(body.amenities)
    ? body.amenities.map((a) => String(a).trim()).filter(Boolean)
    : safeJsonParse(body.amenities, []);

  const roomImage = typeof body.room_image === 'string' ? body.room_image.trim() : '';
  const galleryImages = Array.isArray(body.gallery_images) && body.gallery_images.length > 0
    ? body.gallery_images
    : roomImage
      ? [roomImage]
      : [];

  const result = db.prepare(`
    INSERT INTO rooms (
      room_name, category, description, price_per_night, capacity,
      room_image, gallery_images, amenities, availability_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    body.room_name.trim(),
    typeof body.category === 'string' && body.category.trim() ? body.category.trim() : 'Standard',
    typeof body.description === 'string' ? body.description.trim() : '',
    Number(body.price_per_night),
    Number(body.capacity),
    roomImage,
    JSON.stringify(galleryImages),
    JSON.stringify(amenities),
    body.availability_status || 'Available'
  );

  const created = db.prepare('SELECT * FROM rooms WHERE id = ?').get(result.lastInsertRowid);
  if (req.staff) {
    logStaffActivity(req.staff.id, 'ROOM_CREATED', `Created room "${created.room_name}" (${created.category})`);
  }
  return res.status(201).json(formatRoom(created));
}

export function updateRoom(req, res) {
  const id = Number(req.params.id);
  if (Number.isNaN(id)) {
    return res.status(400).json({ error: 'Invalid room ID' });
  }

  const existing = db.prepare('SELECT * FROM rooms WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Room not found' });
  }

  const body = req.body || {};
  const errors = validateRoomPayload(body, true);
  if (errors.length > 0) {
    return res.status(400).json({ error: errors.join('. ') });
  }

  const roomName = body.room_name !== undefined ? body.room_name.trim() : existing.room_name;
  const category = body.category !== undefined ? String(body.category).trim() || 'Standard' : existing.category;
  const description = body.description !== undefined ? String(body.description).trim() : existing.description;
  const pricePerNight = body.price_per_night !== undefined ? Number(body.price_per_night) : Number(existing.price_per_night);
  const capacity = body.capacity !== undefined ? Number(body.capacity) : Number(existing.capacity);
  const roomImage = body.room_image !== undefined ? String(body.room_image).trim() : existing.room_image;
  const availabilityStatus = body.availability_status !== undefined ? body.availability_status : existing.availability_status;

  let amenitiesJson = existing.amenities;
  if (body.amenities !== undefined) {
    const parsedAmenities = Array.isArray(body.amenities)
      ? body.amenities.map((a) => String(a).trim()).filter(Boolean)
      : safeJsonParse(body.amenities, []);
    amenitiesJson = JSON.stringify(parsedAmenities);
  }

  let galleryJson = existing.gallery_images;
  if (body.gallery_images !== undefined) {
    const parsedGallery = Array.isArray(body.gallery_images)
      ? body.gallery_images.map((g) => String(g).trim()).filter(Boolean)
      : safeJsonParse(body.gallery_images, []);
    galleryJson = JSON.stringify(parsedGallery);
  } else if (body.room_image !== undefined && roomImage) {
    const currentGallery = safeJsonParse(existing.gallery_images, []);
    if (!currentGallery.includes(roomImage)) {
      galleryJson = JSON.stringify([roomImage, ...currentGallery]);
    }
  }

  db.prepare(`
    UPDATE rooms SET
      room_name = ?,
      category = ?,
      description = ?,
      price_per_night = ?,
      capacity = ?,
      room_image = ?,
      gallery_images = ?,
      amenities = ?,
      availability_status = ?
    WHERE id = ?
  `).run(
    roomName,
    category,
    description,
    pricePerNight,
    capacity,
    roomImage,
    galleryJson,
    amenitiesJson,
    availabilityStatus,
    id
  );

  const updated = db.prepare('SELECT * FROM rooms WHERE id = ?').get(id);
  if (req.staff) {
    logStaffActivity(req.staff.id, 'ROOM_UPDATED', `Updated room "${updated.room_name}" (${updated.availability_status})`);
  }
  return res.json(formatRoom(updated));
}

export function deleteRoom(req, res) {
  const id = Number(req.params.id);
  if (Number.isNaN(id)) {
    return res.status(400).json({ error: 'Invalid room ID' });
  }

  const existing = db.prepare('SELECT id, room_name FROM rooms WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Room not found' });
  }

  const bookingCount = db.prepare('SELECT COUNT(*) AS count FROM bookings WHERE room_id = ?').get(id).count;
  if (bookingCount > 0) {
    return res.status(409).json({
      error: 'Cannot delete a room with existing booking history. Mark it as Unavailable or Under Maintenance instead.',
    });
  }

  db.prepare('DELETE FROM rooms WHERE id = ?').run(id);
  if (req.staff) {
    logStaffActivity(req.staff.id, 'ROOM_DELETED', `Deleted room "${existing.room_name}"`);
  }
  return res.json({ message: 'Room deleted successfully', id });
}
