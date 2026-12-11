import { Hono } from 'hono';
import { requireAdminAuth, requireAdminOrStaff, requireCustomerAuth } from '../middleware/auth.js';
import { logAudit, logStaffActivity } from '../services/auditService.js';
import { getTodayDateString } from '../utils/validators.js';
import { buildOperationsReportPdf } from '../utils/pdf.js';
import { storeUploadedObject } from '../utils/storage.js';

const operations = new Hono();

// ==================== ANALYTICS & REPORTS ====================
operations.get('/analytics', requireAdminOrStaff(['Manager', 'Accountant']), async (c) => {
  const today = getTodayDateString();
  const [
    totalBookingsRow,
    totalRevenueRow,
    totalCustomersRow,
    totalStaffRow,
    totalRoomsRow,
    availableRoomsRow,
    occupiedRoomsRow,
    pendingPaymentsRow,
    completedPaymentsRow,
    cancelledBookingsRow,
    todayCheckInsRow,
    todayCheckOutsRow,
    monthlyRevRes,
    yearlyRevRes,
    categoryPopRes,
    paymentMethodRes,
    loyaltySummary,
    recentBookingsRes,
  ] = await Promise.all([
    c.env.DB.prepare('SELECT COUNT(*) AS c FROM bookings').first(),
    c.env.DB.prepare("SELECT COALESCE(SUM(amount), 0) AS s FROM payments WHERE status = 'Completed'").first(),
    c.env.DB.prepare('SELECT COUNT(*) AS c FROM users').first(),
    c.env.DB.prepare('SELECT COUNT(*) AS c FROM staff').first(),
    c.env.DB.prepare('SELECT COUNT(*) AS c FROM rooms').first(),
    c.env.DB.prepare("SELECT COUNT(*) AS c FROM rooms WHERE availability_status = 'Available'").first(),
    c.env.DB.prepare("SELECT COUNT(DISTINCT room_id) AS c FROM bookings WHERE booking_status = 'Checked In'").first(),
    c.env.DB.prepare("SELECT COUNT(*) AS c FROM bookings WHERE payment_status = 'Pending' AND booking_status != 'Cancelled'").first(),
    c.env.DB.prepare("SELECT COUNT(*) AS c FROM payments WHERE status = 'Completed'").first(),
    c.env.DB.prepare("SELECT COUNT(*) AS c FROM bookings WHERE booking_status = 'Cancelled'").first(),
    c.env.DB.prepare("SELECT COUNT(*) AS c FROM bookings WHERE check_in_date = ? AND booking_status IN ('Confirmed', 'Checked In')").bind(today).first(),
    c.env.DB.prepare("SELECT COUNT(*) AS c FROM bookings WHERE check_out_date = ? AND booking_status IN ('Confirmed', 'Checked In')").bind(today).first(),
    c.env.DB.prepare(
      `SELECT substr(created_at, 1, 7) AS month, COALESCE(SUM(amount), 0) AS revenue, COUNT(*) AS count
       FROM payments WHERE status = 'Completed'
       GROUP BY month ORDER BY month DESC LIMIT 12`
    ).all(),
    c.env.DB.prepare(
      `SELECT substr(created_at, 1, 4) AS year, COALESCE(SUM(amount), 0) AS revenue, COUNT(*) AS count
       FROM payments WHERE status = 'Completed'
       GROUP BY year ORDER BY year DESC LIMIT 5`
    ).all(),
    c.env.DB.prepare(
      `SELECT r.category, COUNT(b.id) AS bookings, COALESCE(SUM(b.total_price), 0) AS revenue
       FROM bookings b JOIN rooms r ON b.room_id = r.id
       WHERE b.booking_status != 'Cancelled'
       GROUP BY r.category ORDER BY bookings DESC`
    ).all(),
    c.env.DB.prepare(
      `SELECT provider, COUNT(*) AS count, COALESCE(SUM(amount), 0) AS total
       FROM payments WHERE status = 'Completed'
       GROUP BY provider`
    ).all(),
    c.env.DB.prepare(
      `SELECT COALESCE(SUM(balance), 0) AS total_balance,
              COALESCE(SUM(lifetime_earned), 0) AS total_earned,
              COALESCE(SUM(lifetime_redeemed), 0) AS total_redeemed
       FROM loyalty_wallets`
    ).first(),
    c.env.DB.prepare(
      'SELECT b.*, r.room_name FROM bookings b JOIN rooms r ON b.room_id = r.id ORDER BY b.id DESC LIMIT 8'
    ).all(),
  ]);

  const totalRooms = Number(totalRoomsRow?.c || 0);
  const occupiedRooms = Number(occupiedRoomsRow?.c || 0);

  return c.json({
    overview: {
      totalBookings: Number(totalBookingsRow?.c || 0),
      totalRevenue: Number(totalRevenueRow?.s || 0),
      totalCustomers: Number(totalCustomersRow?.c || 0),
      totalStaff: Number(totalStaffRow?.c || 0),
      totalRooms,
      availableRooms: Number(availableRoomsRow?.c || 0),
      occupiedRooms,
      occupancyRate: totalRooms > 0 ? Math.round((occupiedRooms / totalRooms) * 100) : 0,
      pendingPayments: Number(pendingPaymentsRow?.c || 0),
      completedPayments: Number(completedPaymentsRow?.c || 0),
      cancelledBookings: Number(cancelledBookingsRow?.c || 0),
      todayCheckIns: Number(todayCheckInsRow?.c || 0),
      todayCheckOuts: Number(todayCheckOutsRow?.c || 0),
    },
    monthlyRevenue: [...monthlyRevRes.results].reverse(),
    yearlyRevenue: [...yearlyRevRes.results].reverse(),
    categoryPopularity: categoryPopRes.results,
    paymentMethodStats: paymentMethodRes.results,
    loyaltySummary,
    recentBookings: recentBookingsRes.results,
  });
});

operations.get('/reports/export/csv', requireAdminOrStaff(['Manager', 'Accountant']), async (c) => {
  const from = c.req.query('from');
  const to = c.req.query('to');
  let query = `
    SELECT b.booking_reference, b.guest_name, b.email, r.room_name, r.category,
           b.check_in_date, b.check_out_date, b.number_of_nights, b.total_price,
           b.booking_status, b.payment_status, b.created_date
    FROM bookings b JOIN rooms r ON b.room_id = r.id WHERE 1=1
  `;
  const params = [];
  if (from) {
    query += ' AND b.check_in_date >= ?';
    params.push(from);
  }
  if (to) {
    query += ' AND b.check_in_date <= ?';
    params.push(to);
  }
  query += ' ORDER BY b.id DESC';

  const { results: rows } = await c.env.DB.prepare(query).bind(...params).all();
  const headers = ['Reference', 'Guest', 'Email', 'Room', 'Category', 'CheckIn', 'CheckOut', 'Nights', 'Total', 'Status', 'Payment', 'Created'];
  const csv = [
    headers.join(','),
    ...rows.map((r) =>
      [
        r.booking_reference,
        r.guest_name,
        r.email,
        r.room_name,
        r.category,
        r.check_in_date,
        r.check_out_date,
        r.number_of_nights,
        r.total_price,
        r.booking_status,
        r.payment_status,
        r.created_date,
      ]
        .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`)
        .join(',')
    ),
  ].join('\n');

  return new Response(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="hotel-bookings-report.csv"',
    },
  });
});

operations.get('/reports/export/pdf', requireAdminOrStaff(['Manager', 'Accountant']), async (c) => {
  const [settings, bookingsRes, totalRevRow] = await Promise.all([
    c.env.DB.prepare('SELECT hotel_name, currency FROM hotel_settings WHERE id = 1').first(),
    c.env.DB.prepare(
      `SELECT b.id, b.booking_reference, b.guest_name, r.room_name, b.check_in_date, b.check_out_date, b.total_price, b.booking_status
       FROM bookings b JOIN rooms r ON b.room_id = r.id ORDER BY b.id DESC LIMIT 40`
    ).all(),
    c.env.DB.prepare("SELECT COALESCE(SUM(amount), 0) AS s FROM payments WHERE status = 'Completed'").first(),
  ]);

  const pdfBytes = buildOperationsReportPdf({
    settings: settings || {},
    bookings: bookingsRes.results,
    totalRevenue: Number(totalRevRow?.s || 0),
  });

  return new Response(pdfBytes, {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'attachment; filename="hotel-operations-report.pdf"',
    },
  });
});

// ==================== FRONT DESK ====================
operations.get('/frontdesk', requireAdminOrStaff(['Receptionist', 'Manager']), async (c) => {
  const today = getTodayDateString();
  const [arrivalsRes, departuresRes, inHouseRes] = await Promise.all([
    c.env.DB.prepare(
      `SELECT b.*, r.room_name FROM bookings b JOIN rooms r ON b.room_id = r.id
       WHERE b.check_in_date = ? AND b.booking_status IN ('Confirmed', 'Pending', 'Checked In')
       ORDER BY b.id DESC`
    )
      .bind(today)
      .all(),
    c.env.DB.prepare(
      `SELECT b.*, r.room_name FROM bookings b JOIN rooms r ON b.room_id = r.id
       WHERE b.check_out_date = ? AND b.booking_status IN ('Confirmed', 'Checked In', 'Checked Out')
       ORDER BY b.id DESC`
    )
      .bind(today)
      .all(),
    c.env.DB.prepare(
      `SELECT b.*, r.room_name FROM bookings b JOIN rooms r ON b.room_id = r.id
       WHERE b.booking_status = 'Checked In' ORDER BY b.id DESC`
    ).all(),
  ]);

  return c.json({
    today,
    arrivals: arrivalsRes.results,
    departures: departuresRes.results,
    inHouse: inHouseRes.results,
  });
});

operations.get('/frontdesk/verify-qr/:reference', requireAdminOrStaff(['Receptionist', 'Manager']), async (c) => {
  const ref = String(c.req.param('reference') || '').trim();
  const booking = await c.env.DB.prepare(
    `SELECT b.*, r.room_name, r.category FROM bookings b JOIN rooms r ON b.room_id = r.id
     WHERE UPPER(b.booking_reference) = UPPER(?)`
  )
    .bind(ref)
    .first();
  if (!booking) return c.json({ error: 'Booking reference not found' }, 404);
  return c.json(booking);
});

// ==================== HOUSEKEEPING & MAINTENANCE ====================
operations.get('/housekeeping', requireAdminOrStaff(['Housekeeping', 'Manager', 'Receptionist']), async (c) => {
  const [roomsRes, tasksRes, maintenanceRes, housekeepersRes] = await Promise.all([
    c.env.DB.prepare('SELECT id, room_name, category, availability_status, cleaning_status, assigned_housekeeper_id FROM rooms ORDER BY id ASC').all(),
    c.env.DB.prepare(
      `SELECT t.*, r.room_name, s.full_name AS staff_name
       FROM housekeeping_tasks t
       JOIN rooms r ON t.room_id = r.id
       LEFT JOIN staff s ON t.staff_id = s.id
       ORDER BY t.id DESC LIMIT 60`
    ).all(),
    c.env.DB.prepare(
      'SELECT m.*, r.room_name FROM maintenance_requests m JOIN rooms r ON m.room_id = r.id ORDER BY m.id DESC LIMIT 40'
    ).all(),
    c.env.DB.prepare("SELECT id, full_name FROM staff WHERE role = 'Housekeeping' AND is_active = 1").all(),
  ]);

  return c.json({
    rooms: roomsRes.results,
    tasks: tasksRes.results,
    maintenance: maintenanceRes.results,
    housekeepers: housekeepersRes.results,
  });
});

operations.post('/housekeeping/tasks', requireAdminOrStaff(['Housekeeping', 'Manager', 'Receptionist']), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { room_id, staff_id = null, status = 'Dirty', priority = 'Normal', notes = '' } = body || {};
  const allowedStatuses = ['Clean', 'Dirty', 'In Progress', 'Inspected'];
  const roomIdNum = Number(room_id);
  if (!room_id || Number.isNaN(roomIdNum)) return c.json({ error: 'Valid room_id is required' }, 400);
  if (!allowedStatuses.includes(status)) {
    return c.json({ error: `Invalid cleaning status. Use: ${allowedStatuses.join(', ')}` }, 400);
  }
  const room = await c.env.DB.prepare('SELECT id FROM rooms WHERE id = ?').bind(roomIdNum).first();
  if (!room) return c.json({ error: 'Room not found' }, 404);

  const staffIdNum = staff_id ? Number(staff_id) : null;
  if (staffIdNum !== null) {
    const staffExists = await c.env.DB.prepare('SELECT id FROM staff WHERE id = ?').bind(staffIdNum).first();
    if (!staffExists) return c.json({ error: 'Assigned staff member not found' }, 404);
  }

  const r = await c.env.DB.prepare(
    'INSERT INTO housekeeping_tasks (room_id, staff_id, status, priority, notes) VALUES (?, ?, ?, ?, ?)'
  )
    .bind(roomIdNum, staffIdNum, status, String(priority || 'Normal'), String(notes || '').trim())
    .run();
  await c.env.DB.prepare('UPDATE rooms SET cleaning_status = ?, assigned_housekeeper_id = ? WHERE id = ?')
    .bind(status, staffIdNum, roomIdNum)
    .run();

  return c.json({ id: r.meta.last_row_id }, 201);
});

operations.patch('/housekeeping/rooms/:roomId', requireAdminOrStaff(['Housekeeping', 'Manager', 'Receptionist']), async (c) => {
  const roomId = Number(c.req.param('roomId'));
  if (Number.isNaN(roomId)) return c.json({ error: 'Invalid room ID' }, 400);
  const body = await c.req.json().catch(() => ({}));
  const { cleaning_status, staff_id } = body || {};
  const allowed = ['Clean', 'Dirty', 'In Progress', 'Inspected'];
  if (!allowed.includes(cleaning_status)) return c.json({ error: 'Invalid cleaning status' }, 400);

  const room = await c.env.DB.prepare('SELECT id FROM rooms WHERE id = ?').bind(roomId).first();
  if (!room) return c.json({ error: 'Room not found' }, 404);

  await c.env.DB.prepare(
    'UPDATE rooms SET cleaning_status = ?, assigned_housekeeper_id = COALESCE(?, assigned_housekeeper_id) WHERE id = ?'
  )
    .bind(cleaning_status, staff_id ? Number(staff_id) : null, roomId)
    .run();

  const latestTask = await c.env.DB.prepare('SELECT id FROM housekeeping_tasks WHERE room_id = ? ORDER BY id DESC LIMIT 1')
    .bind(roomId)
    .first();
  if (latestTask) {
    await c.env.DB.prepare("UPDATE housekeeping_tasks SET status = ?, updated_at = datetime('now') WHERE id = ?")
      .bind(cleaning_status, latestTask.id)
      .run();
  }

  const staff = c.get('staff');
  if (staff) {
    await logStaffActivity(c.env.DB, staff.id, 'HOUSEKEEPING_UPDATED', `Updated room #${roomId} cleaning status to ${cleaning_status}`);
  }
  return c.json({ room_id: roomId, cleaning_status });
});

operations.post('/maintenance', requireAdminOrStaff(['Housekeeping', 'Manager', 'Receptionist']), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { room_id, issue, priority = 'Medium' } = body || {};
  if (!room_id || !issue?.trim()) return c.json({ error: 'Room and issue description are required' }, 400);
  const actor = c.get('actor');
  const r = await c.env.DB.prepare(
    'INSERT INTO maintenance_requests (room_id, reported_by, issue, priority) VALUES (?, ?, ?, ?)'
  )
    .bind(Number(room_id), actor?.name || 'staff', issue.trim(), priority)
    .run();
  return c.json({ id: r.meta.last_row_id }, 201);
});

operations.patch('/maintenance/:id', requireAdminOrStaff(['Housekeeping', 'Manager']), async (c) => {
  const id = Number(c.req.param('id'));
  const body = await c.req.json().catch(() => ({}));
  const { status } = body || {};
  if (!['Open', 'In Progress', 'Resolved'].includes(status)) return c.json({ error: 'Invalid status' }, 400);
  await c.env.DB.prepare('UPDATE maintenance_requests SET status = ? WHERE id = ?').bind(status, id).run();
  return c.json({ id, status });
});

// ==================== RESTAURANT & ROOM SERVICE ====================
operations.get('/restaurant/menu', async (c) => {
  const { results } = await c.env.DB.prepare('SELECT * FROM menu_items ORDER BY category ASC, name ASC').all();
  return c.json(results);
});

operations.post('/restaurant/menu', requireAdminOrStaff(['Manager']), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { name, category = 'Main Course', price, description = '' } = body || {};
  if (!name?.trim() || Number(price) <= 0) return c.json({ error: 'Valid item name and price are required' }, 400);
  const r = await c.env.DB.prepare('INSERT INTO menu_items (name, category, price, description) VALUES (?, ?, ?, ?)')
    .bind(name.trim(), category, Number(price), description.trim())
    .run();
  const created = await c.env.DB.prepare('SELECT * FROM menu_items WHERE id = ?').bind(r.meta.last_row_id).first();
  return c.json(created, 201);
});

operations.delete('/restaurant/menu/:id', requireAdminOrStaff(['Manager']), async (c) => {
  await c.env.DB.prepare('DELETE FROM menu_items WHERE id = ?').bind(Number(c.req.param('id'))).run();
  return c.json({ deleted: true });
});

operations.get('/restaurant/orders', requireAdminOrStaff(['Manager', 'Receptionist']), async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT o.*, r.room_name FROM restaurant_orders o LEFT JOIN rooms r ON o.room_id = r.id ORDER BY o.id DESC LIMIT 50'
  ).all();
  return c.json(results.map((o) => ({ ...o, items: JSON.parse(o.items_json || '[]') })));
});

operations.post('/restaurant/orders', requireAdminOrStaff(['Manager', 'Receptionist']), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { booking_id = null, room_id = null, guest_name, items = [] } = body || {};
  if (!guest_name?.trim() || !Array.isArray(items) || items.length === 0) {
    return c.json({ error: 'Guest name and at least one menu item are required' }, 400);
  }
  const total = items.reduce((sum, i) => sum + Number(i.price || 0) * Number(i.qty || 1), 0);
  const r = await c.env.DB.prepare(
    'INSERT INTO restaurant_orders (booking_id, room_id, guest_name, items_json, total_amount) VALUES (?, ?, ?, ?, ?)'
  )
    .bind(booking_id, room_id, guest_name.trim(), JSON.stringify(items), Number(total.toFixed(2)))
    .run();
  return c.json({ id: r.meta.last_row_id, total_amount: total }, 201);
});

operations.patch('/restaurant/orders/:id', requireAdminOrStaff(['Manager', 'Receptionist']), async (c) => {
  const id = Number(c.req.param('id'));
  const body = await c.req.json().catch(() => ({}));
  const { status } = body || {};
  if (!['Pending', 'Preparing', 'Delivered', 'Cancelled'].includes(status)) {
    return c.json({ error: 'Invalid order status' }, 400);
  }
  await c.env.DB.prepare('UPDATE restaurant_orders SET status = ? WHERE id = ?').bind(status, id).run();
  return c.json({ id, status });
});

// ==================== INVENTORY ====================
operations.get('/inventory', requireAdminOrStaff(['Manager', 'Housekeeping']), async (c) => {
  const [itemsRes, txRes] = await Promise.all([
    c.env.DB.prepare('SELECT * FROM inventory_items ORDER BY name ASC').all(),
    c.env.DB.prepare(
      'SELECT t.*, i.name AS item_name FROM inventory_transactions t JOIN inventory_items i ON t.item_id = i.id ORDER BY t.id DESC LIMIT 30'
    ).all(),
  ]);
  return c.json({ items: itemsRes.results, transactions: txRes.results });
});

operations.post('/inventory', requireAdminOrStaff(['Manager']), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { name, category = 'Housekeeping', quantity = 0, unit = 'pcs', min_stock = 10, unit_cost = 0 } = body || {};
  if (!name?.trim()) return c.json({ error: 'Item name is required' }, 400);
  const r = await c.env.DB.prepare(
    'INSERT INTO inventory_items (name, category, quantity, unit, min_stock, unit_cost) VALUES (?, ?, ?, ?, ?, ?)'
  )
    .bind(name.trim(), category, Number(quantity), unit, Number(min_stock), Number(unit_cost))
    .run();
  const created = await c.env.DB.prepare('SELECT * FROM inventory_items WHERE id = ?').bind(r.meta.last_row_id).first();
  return c.json(created, 201);
});

operations.post('/inventory/:id/adjust', requireAdminOrStaff(['Manager', 'Housekeeping']), async (c) => {
  const id = Number(c.req.param('id'));
  const body = await c.req.json().catch(() => ({}));
  const { type = 'PURCHASE', quantity_change, notes = '' } = body || {};
  const delta = Math.trunc(Number(quantity_change));
  if (!delta) return c.json({ error: 'Non-zero quantity_change is required' }, 400);

  const item = await c.env.DB.prepare('SELECT * FROM inventory_items WHERE id = ?').bind(id).first();
  if (!item) return c.json({ error: 'Inventory item not found' }, 404);

  const signedDelta = type === 'USAGE' ? -Math.abs(delta) : delta;
  if (item.quantity + signedDelta < 0) return c.json({ error: 'Stock cannot go below zero' }, 400);

  const actor = c.get('actor');
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE inventory_items SET quantity = quantity + ?, updated_at = datetime('now') WHERE id = ?").bind(
      signedDelta,
      id
    ),
    c.env.DB.prepare(
      'INSERT INTO inventory_transactions (item_id, type, quantity_change, notes, created_by) VALUES (?, ?, ?, ?, ?)'
    ).bind(id, type, signedDelta, notes, actor?.name || 'admin'),
  ]);

  return c.json(await c.env.DB.prepare('SELECT * FROM inventory_items WHERE id = ?').bind(id).first());
});

// ==================== COUPONS & SEASONAL PRICING ====================
operations.get('/coupons', requireAdminAuth, async (c) => {
  const { results } = await c.env.DB.prepare('SELECT * FROM coupons ORDER BY id DESC').all();
  return c.json(results);
});

operations.post('/coupons', requireAdminAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { code, discount_type = 'percentage', discount_value, min_booking_amount = 0, max_uses = 100, expires_at = '' } =
    body || {};
  if (!code?.trim() || Number(discount_value) <= 0) {
    return c.json({ error: 'Valid code and discount_value required' }, 400);
  }
  try {
    const r = await c.env.DB.prepare(
      `INSERT INTO coupons (code, discount_type, discount_value, min_booking_amount, max_uses, expires_at, is_active)
       VALUES (?, ?, ?, ?, ?, ?, 1)`
    )
      .bind(code.trim().toUpperCase(), discount_type, Number(discount_value), Number(min_booking_amount), Number(max_uses), expires_at)
      .run();
    return c.json(await c.env.DB.prepare('SELECT * FROM coupons WHERE id = ?').bind(r.meta.last_row_id).first(), 201);
  } catch {
    return c.json({ error: 'Coupon code already exists' }, 409);
  }
});

operations.delete('/coupons/:id', requireAdminAuth, async (c) => {
  await c.env.DB.prepare('DELETE FROM coupons WHERE id = ?').bind(Number(c.req.param('id'))).run();
  return c.json({ deleted: true });
});

operations.get('/seasonal-pricing', requireAdminAuth, async (c) => {
  const { results } = await c.env.DB.prepare('SELECT * FROM seasonal_pricing ORDER BY start_date ASC').all();
  return c.json(results);
});

operations.post('/seasonal-pricing', requireAdminAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { name, room_category = 'All', start_date, end_date, multiplier = 1.2 } = body || {};
  if (!name?.trim() || !start_date || !end_date) {
    return c.json({ error: 'Name, start_date, and end_date are required' }, 400);
  }
  const r = await c.env.DB.prepare(
    'INSERT INTO seasonal_pricing (name, room_category, start_date, end_date, multiplier) VALUES (?, ?, ?, ?, ?)'
  )
    .bind(name.trim(), room_category, start_date, end_date, Number(multiplier))
    .run();
  return c.json(
    await c.env.DB.prepare('SELECT * FROM seasonal_pricing WHERE id = ?').bind(r.meta.last_row_id).first(),
    201
  );
});

operations.delete('/seasonal-pricing/:id', requireAdminAuth, async (c) => {
  await c.env.DB.prepare('DELETE FROM seasonal_pricing WHERE id = ?').bind(Number(c.req.param('id'))).run();
  return c.json({ deleted: true });
});

// ==================== GUEST REVIEWS ====================
operations.get('/reviews/:roomId', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT rv.*, u.full_name AS guest_name FROM reviews rv JOIN users u ON rv.user_id = u.id
     WHERE rv.room_id = ? ORDER BY rv.id DESC`
  )
    .bind(Number(c.req.param('roomId')))
    .all();
  return c.json(results);
});

operations.post('/reviews', requireCustomerAuth, async (c) => {
  const customer = c.get('customer');
  const body = await c.req.json().catch(() => ({}));
  const { room_id, booking_id = null, rating, comment } = body || {};
  const roomIdNum = Number(room_id);
  const r = Number(rating);
  if (!room_id || Number.isNaN(roomIdNum) || !Number.isInteger(r) || r < 1 || r > 5 || !comment?.trim()) {
    return c.json({ error: 'Valid room, rating (1-5), and comment are required' }, 400);
  }

  const booking = booking_id
    ? await c.env.DB.prepare('SELECT id, room_id, user_id, email, booking_status FROM bookings WHERE id = ? AND room_id = ?')
        .bind(Number(booking_id), roomIdNum)
        .first()
    : await c.env.DB.prepare(
        "SELECT id, room_id, user_id, email, booking_status FROM bookings WHERE room_id = ? AND (user_id = ? OR LOWER(email) = LOWER(?)) AND booking_status != 'Cancelled' ORDER BY id DESC LIMIT 1"
      )
        .bind(roomIdNum, customer.id, customer.email)
        .first();

  if (
    !booking ||
    (booking.user_id !== customer.id && booking.email.toLowerCase() !== customer.email.toLowerCase())
  ) {
    return c.json({ error: 'You can only review rooms from your own reservations' }, 403);
  }

  const existingReview = await c.env.DB.prepare('SELECT id FROM reviews WHERE user_id = ? AND booking_id = ?')
    .bind(customer.id, booking.id)
    .first();
  if (existingReview) return c.json({ error: 'You have already submitted a review for this stay' }, 409);

  const ins = await c.env.DB.prepare(
    'INSERT INTO reviews (user_id, room_id, booking_id, rating, comment) VALUES (?, ?, ?, ?, ?)'
  )
    .bind(customer.id, roomIdNum, booking.id, r, comment.trim())
    .run();
  return c.json(await c.env.DB.prepare('SELECT * FROM reviews WHERE id = ?').bind(ins.meta.last_row_id).first(), 201);
});

// ==================== AUDIT LOGS, NOTIFICATIONS & BACKUP ====================
operations.get('/audit-logs', requireAdminAuth, async (c) => {
  const { results } = await c.env.DB.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 100').all();
  return c.json(results);
});

operations.get('/notifications/admin', requireAdminAuth, async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT * FROM notifications WHERE recipient_role = 'admin' ORDER BY id DESC LIMIT 30"
  ).all();
  return c.json(results);
});

operations.post('/backup', requireAdminAuth, async (c) => {
  try {
    const tables = [
      'hotel_settings',
      'rooms',
      'bookings',
      'payments',
      'refunds',
      'users',
      'staff',
      'coupons',
      'seasonal_pricing',
      'loyalty_rules',
      'loyalty_wallets',
      'menu_items',
      'inventory_items',
      'contact_messages',
    ];
    const snapshot = { exported_at: new Date().toISOString(), tables: {} };
    for (const table of tables) {
      const { results } = await c.env.DB.prepare(`SELECT * FROM ${table}`).all();
      snapshot.tables[table] = results;
    }

    const filename = `hotel-backup-${Date.now()}.json`;
    const bytes = new TextEncoder().encode(JSON.stringify(snapshot));
    await storeUploadedObject(c.env, filename, bytes, 'application/json');

    const admin = c.get('admin');
    await logAudit(c.env.DB, {
      actorRole: 'admin',
      actorId: admin?.id,
      actorName: admin?.username || 'admin',
      action: 'DATABASE_BACKUP',
      target: filename,
    });
    return c.json({ message: 'Database backup created successfully', filename });
  } catch (err) {
    return c.json({ error: `Backup failed: ${err.message}` }, 500);
  }
});

export default operations;
