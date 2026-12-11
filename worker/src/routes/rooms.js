import { Hono } from 'hono';
import { requireAdminOrStaff } from '../middleware/auth.js';
import { logStaffActivity } from '../services/auditService.js';
import { calculateNights, getTodayDateString, isValidDateString, safeJsonParse } from '../utils/validators.js';

const rooms = new Hono();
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

export async function getEffectiveNightlyRate(db, room, checkInDate, checkOutDate) {
  const basePrice = Number(room.price_per_night);
  if (!checkInDate || !checkOutDate) {
    return { effectivePrice: basePrice, seasonalMultiplier: 1, seasonalRuleName: null };
  }
  const { results: rules } = await db
    .prepare(
      `SELECT name, multiplier FROM seasonal_pricing
       WHERE is_active = 1
         AND (LOWER(room_category) = 'all' OR LOWER(room_category) = LOWER(?))
         AND start_date < ?
         AND end_date >= ?
       ORDER BY multiplier DESC
       LIMIT 1`
    )
    .bind(room.category || 'Standard', checkOutDate, checkInDate)
    .all();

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

export async function hasOverlappingConfirmedBooking(db, roomId, checkInDate, checkOutDate, excludeBookingId = null) {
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

  const conflict = await db.prepare(query).bind(...params).first();
  return Boolean(conflict);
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

rooms.get('/', async (c) => {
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
      const overlap = await hasOverlappingConfirmedBooking(c.env.DB, room.id, checkIn, checkOut);
      if (!overlap) filtered.push(room);
    }
    list = filtered;
  }

  return c.json(list);
});

rooms.get('/:id/availability', async (c) => {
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

  const today = getTodayDateString();
  if (checkIn < today) {
    return c.json({ available: false, reason: 'Check-in date cannot be in the past.', room });
  }
  if (checkOut <= checkIn) {
    return c.json({ available: false, reason: 'Check-out date must be after check-in date.', room });
  }
  if (room.availability_status !== 'Available') {
    return c.json({
      available: false,
      reason: `This room is currently marked as ${room.availability_status}.`,
      room,
    });
  }
  if (guests !== undefined && guests !== '') {
    const guestCount = Number(guests);
    if (Number.isNaN(guestCount) || guestCount < 1) {
      return c.json({ available: false, reason: 'Guest count must be at least 1.', room });
    }
    if (guestCount > room.capacity) {
      return c.json({
        available: false,
        reason: `Guest count exceeds the room capacity of ${room.capacity} guests.`,
        room,
      });
    }
  }

  const overlap = await hasOverlappingConfirmedBooking(c.env.DB, room.id, checkIn, checkOut);
  if (overlap) {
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

rooms.get('/:id', async (c) => {
  const id = Number(c.req.param('id'));
  if (Number.isNaN(id)) return c.json({ error: 'Invalid room ID' }, 400);

  const room = await c.env.DB.prepare('SELECT * FROM rooms WHERE id = ?').bind(id).first();
  if (!room) return c.json({ error: 'Room not found' }, 404);
  return c.json(formatRoom(room));
});

rooms.post('/', requireAdminOrStaff(['Manager']), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const errors = validateRoomPayload(body, false);
  if (errors.length > 0) return c.json({ error: errors.join('. ') }, 400);

  const amenities = Array.isArray(body.amenities)
    ? body.amenities.map((a) => String(a).trim()).filter(Boolean)
    : safeJsonParse(body.amenities, []);

  const roomImage = typeof body.room_image === 'string' ? body.room_image.trim() : '';
  const galleryImages =
    Array.isArray(body.gallery_images) && body.gallery_images.length > 0
      ? body.gallery_images
      : roomImage
        ? [roomImage]
        : [];

  const result = await c.env.DB.prepare(
    `INSERT INTO rooms (
      room_name, category, description, price_per_night, capacity,
      room_image, gallery_images, amenities, availability_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      body.room_name.trim(),
      typeof body.category === 'string' && body.category.trim() ? body.category.trim() : 'Standard',
      typeof body.description === 'string' ? body.description.trim() : '',
      Number(body.price_per_night),
      Number(body.capacity),
      roomImage,
      JSON.stringify(galleryImages),
      JSON.stringify(amenities),
      body.availability_status || 'Available'
    )
    .run();

  const created = await c.env.DB.prepare('SELECT * FROM rooms WHERE id = ?').bind(result.meta.last_row_id).first();
  const staff = c.get('staff');
  if (staff) {
    await logStaffActivity(c.env.DB, staff.id, 'ROOM_CREATED', `Created room "${created.room_name}" (${created.category})`);
  }
  return c.json(formatRoom(created), 201);
});

rooms.put('/:id', requireAdminOrStaff(['Manager']), async (c) => {
  const id = Number(c.req.param('id'));
  if (Number.isNaN(id)) return c.json({ error: 'Invalid room ID' }, 400);

  const existing = await c.env.DB.prepare('SELECT * FROM rooms WHERE id = ?').bind(id).first();
  if (!existing) return c.json({ error: 'Room not found' }, 404);

  const body = await c.req.json().catch(() => ({}));
  const errors = validateRoomPayload(body, true);
  if (errors.length > 0) return c.json({ error: errors.join('. ') }, 400);

  const roomName = body.room_name !== undefined ? body.room_name.trim() : existing.room_name;
  const category = body.category !== undefined ? String(body.category).trim() || 'Standard' : existing.category;
  const description = body.description !== undefined ? String(body.description).trim() : existing.description;
  const pricePerNight = body.price_per_night !== undefined ? Number(body.price_per_night) : Number(existing.price_per_night);
  const capacity = body.capacity !== undefined ? Number(body.capacity) : Number(existing.capacity);
  const roomImage = body.room_image !== undefined ? String(body.room_image).trim() : existing.room_image;
  const availabilityStatus =
    body.availability_status !== undefined ? body.availability_status : existing.availability_status;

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

  await c.env.DB.prepare(
    `UPDATE rooms SET
      room_name = ?, category = ?, description = ?, price_per_night = ?,
      capacity = ?, room_image = ?, gallery_images = ?, amenities = ?, availability_status = ?
     WHERE id = ?`
  )
    .bind(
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
    )
    .run();

  const updated = await c.env.DB.prepare('SELECT * FROM rooms WHERE id = ?').bind(id).first();
  const staff = c.get('staff');
  if (staff) {
    await logStaffActivity(
      c.env.DB,
      staff.id,
      'ROOM_UPDATED',
      `Updated room "${updated.room_name}" (${updated.availability_status})`
    );
  }
  return c.json(formatRoom(updated));
});

rooms.delete('/:id', requireAdminOrStaff(['Manager']), async (c) => {
  const id = Number(c.req.param('id'));
  if (Number.isNaN(id)) return c.json({ error: 'Invalid room ID' }, 400);

  const existing = await c.env.DB.prepare('SELECT id, room_name FROM rooms WHERE id = ?').bind(id).first();
  if (!existing) return c.json({ error: 'Room not found' }, 404);

  const countRow = await c.env.DB.prepare('SELECT COUNT(*) AS count FROM bookings WHERE room_id = ?').bind(id).first();
  if (Number(countRow?.count || 0) > 0) {
    return c.json(
      {
        error: 'Cannot delete a room with existing booking history. Mark it as Unavailable or Under Maintenance instead.',
      },
      409
    );
  }

  await c.env.DB.prepare('DELETE FROM rooms WHERE id = ?').bind(id).run();
  const staff = c.get('staff');
  if (staff) {
    await logStaffActivity(c.env.DB, staff.id, 'ROOM_DELETED', `Deleted room "${existing.room_name}"`);
  }
  return c.json({ message: 'Room deleted successfully', id });
});

export default rooms;
