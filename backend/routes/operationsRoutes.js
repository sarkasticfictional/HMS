import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import PDFDocument from 'pdfkit';
import db from '../config/db.js';
import { requireAdminAuth } from '../middleware/authMiddleware.js';
import { requireAdminOrStaff, requireCustomerAuth } from '../middleware/rbacMiddleware.js';
import { logAudit } from '../services/auditService.js';
import { logStaffActivity } from '../controllers/staffController.js';
import { getTodayDateString } from '../utils/validators.js';

const router = Router();

// ==================== ANALYTICS & REPORTS ====================
router.get('/analytics', requireAdminOrStaff(['Manager', 'Accountant']), (req, res) => {
  const today = getTodayDateString();
  const totalBookings = db.prepare('SELECT COUNT(*) AS c FROM bookings').get().c;
  const totalRevenue = db.prepare("SELECT COALESCE(SUM(amount), 0) AS s FROM payments WHERE status = 'Completed'").get().s;
  const totalCustomers = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  const totalStaff = db.prepare('SELECT COUNT(*) AS c FROM staff').get().c;
  const totalRooms = db.prepare('SELECT COUNT(*) AS c FROM rooms').get().c;
  const availableRooms = db.prepare("SELECT COUNT(*) AS c FROM rooms WHERE availability_status = 'Available'").get().c;
  const occupiedRooms = db.prepare("SELECT COUNT(DISTINCT room_id) AS c FROM bookings WHERE booking_status = 'Checked In'").get().c;
  const pendingPayments = db.prepare("SELECT COUNT(*) AS c FROM bookings WHERE payment_status = 'Pending' AND booking_status != 'Cancelled'").get().c;
  const completedPayments = db.prepare("SELECT COUNT(*) AS c FROM payments WHERE status = 'Completed'").get().c;
  const cancelledBookings = db.prepare("SELECT COUNT(*) AS c FROM bookings WHERE booking_status = 'Cancelled'").get().c;
  const todayCheckIns = db.prepare("SELECT COUNT(*) AS c FROM bookings WHERE check_in_date = ? AND booking_status IN ('Confirmed', 'Checked In')").get(today).c;
  const todayCheckOuts = db.prepare("SELECT COUNT(*) AS c FROM bookings WHERE check_out_date = ? AND booking_status IN ('Confirmed', 'Checked In')").get(today).c;

  const monthlyRevenue = db.prepare(`
    SELECT substr(created_at, 1, 7) AS month, COALESCE(SUM(amount), 0) AS revenue, COUNT(*) AS count
    FROM payments WHERE status = 'Completed'
    GROUP BY month ORDER BY month DESC LIMIT 12
  `).all().reverse();

  const yearlyRevenue = db.prepare(`
    SELECT substr(created_at, 1, 4) AS year, COALESCE(SUM(amount), 0) AS revenue, COUNT(*) AS count
    FROM payments WHERE status = 'Completed'
    GROUP BY year ORDER BY year DESC LIMIT 5
  `).all().reverse();

  const categoryPopularity = db.prepare(`
    SELECT r.category, COUNT(b.id) AS bookings, COALESCE(SUM(b.total_price), 0) AS revenue
    FROM bookings b JOIN rooms r ON b.room_id = r.id
    WHERE b.booking_status != 'Cancelled'
    GROUP BY r.category ORDER BY bookings DESC
  `).all();

  const paymentMethodStats = db.prepare(`
    SELECT provider, COUNT(*) AS count, COALESCE(SUM(amount), 0) AS total
    FROM payments WHERE status = 'Completed'
    GROUP BY provider
  `).all();

  const loyaltySummary = db.prepare(`
    SELECT COALESCE(SUM(balance), 0) AS total_balance,
           COALESCE(SUM(lifetime_earned), 0) AS total_earned,
           COALESCE(SUM(lifetime_redeemed), 0) AS total_redeemed
    FROM loyalty_wallets
  `).get();

  const recentBookings = db.prepare(`
    SELECT b.*, r.room_name FROM bookings b JOIN rooms r ON b.room_id = r.id ORDER BY b.id DESC LIMIT 8
  `).all();

  return res.json({
    overview: {
      totalBookings,
      totalRevenue: Number(totalRevenue),
      totalCustomers,
      totalStaff,
      totalRooms,
      availableRooms,
      occupiedRooms,
      occupancyRate: totalRooms > 0 ? Math.round((occupiedRooms / totalRooms) * 100) : 0,
      pendingPayments,
      completedPayments,
      cancelledBookings,
      todayCheckIns,
      todayCheckOuts,
    },
    monthlyRevenue,
    yearlyRevenue,
    categoryPopularity,
    paymentMethodStats,
    loyaltySummary,
    recentBookings,
  });
});

router.get('/reports/export/csv', requireAdminOrStaff(['Manager', 'Accountant']), (req, res) => {
  const { from, to } = req.query;
  let query = `
    SELECT b.booking_reference, b.guest_name, b.email, r.room_name, r.category,
           b.check_in_date, b.check_out_date, b.number_of_nights, b.total_price,
           b.booking_status, b.payment_status, b.created_date
    FROM bookings b JOIN rooms r ON b.room_id = r.id WHERE 1=1
  `;
  const params = [];
  if (from) { query += ' AND b.check_in_date >= ?'; params.push(from); }
  if (to) { query += ' AND b.check_in_date <= ?'; params.push(to); }
  query += ' ORDER BY b.id DESC';

  const rows = db.prepare(query).all(...params);
  const headers = ['Reference', 'Guest', 'Email', 'Room', 'Category', 'CheckIn', 'CheckOut', 'Nights', 'Total', 'Status', 'Payment', 'Created'];
  const csv = [
    headers.join(','),
    ...rows.map((r) =>
      [r.booking_reference, r.guest_name, r.email, r.room_name, r.category, r.check_in_date, r.check_out_date, r.number_of_nights, r.total_price, r.booking_status, r.payment_status, r.created_date]
        .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`)
        .join(',')
    ),
  ].join('\n');

  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="hotel-bookings-report.csv"');
  return res.send(csv);
});

router.get('/reports/export/pdf', requireAdminOrStaff(['Manager', 'Accountant']), (req, res) => {
  const settings = db.prepare('SELECT hotel_name, currency FROM hotel_settings WHERE id = 1').get() || {};
  const bookings = db.prepare(`
    SELECT b.id, b.booking_reference, b.guest_name, r.room_name, b.check_in_date, b.check_out_date, b.total_price, b.booking_status
    FROM bookings b JOIN rooms r ON b.room_id = r.id ORDER BY b.id DESC LIMIT 40
  `).all();
  const totalRev = db.prepare("SELECT COALESCE(SUM(amount), 0) AS s FROM payments WHERE status = 'Completed'").get().s;

  const doc = new PDFDocument({ margin: 45, size: 'A4' });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'attachment; filename="hotel-operations-report.pdf"');
  doc.pipe(res);

  doc.fontSize(18).fillColor('#1e3a5f').text(`${settings.hotel_name || 'Grand Horizon Hotel'} — Operations Report`);
  doc.fontSize(10).fillColor('#4b5563').text(`Generated: ${new Date().toISOString()}`);
  doc.text(`Total Verified Revenue: ${settings.currency || 'NPR'} ${Number(totalRev).toFixed(2)}`);
  doc.moveDown(1);

  doc.fontSize(12).fillColor('#111827').text('Recent Reservations');
  doc.moveDown(0.5);
  doc.fontSize(9).fillColor('#374151');
  for (const b of bookings) {
    doc.text(`${b.booking_reference || `#${b.id}`} | ${b.guest_name} | ${b.room_name} | ${b.check_in_date} -> ${b.check_out_date} | ${settings.currency || 'NPR'} ${b.total_price} | ${b.booking_status}`);
  }
  doc.end();
});

// ==================== FRONT DESK ====================
router.get('/frontdesk', requireAdminOrStaff(['Receptionist', 'Manager']), (req, res) => {
  const today = getTodayDateString();
  const arrivals = db.prepare(`
    SELECT b.*, r.room_name FROM bookings b JOIN rooms r ON b.room_id = r.id
    WHERE b.check_in_date = ? AND b.booking_status IN ('Confirmed', 'Pending', 'Checked In')
    ORDER BY b.id DESC
  `).all(today);
  const departures = db.prepare(`
    SELECT b.*, r.room_name FROM bookings b JOIN rooms r ON b.room_id = r.id
    WHERE b.check_out_date = ? AND b.booking_status IN ('Confirmed', 'Checked In', 'Checked Out')
    ORDER BY b.id DESC
  `).all(today);
  const inHouse = db.prepare(`
    SELECT b.*, r.room_name FROM bookings b JOIN rooms r ON b.room_id = r.id
    WHERE b.booking_status = 'Checked In' ORDER BY b.id DESC
  `).all();
  return res.json({ today, arrivals, departures, inHouse });
});

router.get('/frontdesk/verify-qr/:reference', requireAdminOrStaff(['Receptionist', 'Manager']), (req, res) => {
  const ref = String(req.params.reference || '').trim();
  const booking = db.prepare(`
    SELECT b.*, r.room_name, r.category FROM bookings b JOIN rooms r ON b.room_id = r.id
    WHERE UPPER(b.booking_reference) = UPPER(?)
  `).get(ref);
  if (!booking) return res.status(404).json({ error: 'Booking reference not found' });
  return res.json(booking);
});

// ==================== HOUSEKEEPING & MAINTENANCE ====================
router.get('/housekeeping', requireAdminOrStaff(['Housekeeping', 'Manager', 'Receptionist']), (req, res) => {
  const rooms = db.prepare('SELECT id, room_name, category, availability_status, cleaning_status, assigned_housekeeper_id FROM rooms ORDER BY id ASC').all();
  const tasks = db.prepare(`
    SELECT t.*, r.room_name, s.full_name AS staff_name
    FROM housekeeping_tasks t
    JOIN rooms r ON t.room_id = r.id
    LEFT JOIN staff s ON t.staff_id = s.id
    ORDER BY t.id DESC LIMIT 60
  `).all();
  const maintenance = db.prepare(`
    SELECT m.*, r.room_name FROM maintenance_requests m JOIN rooms r ON m.room_id = r.id ORDER BY m.id DESC LIMIT 40
  `).all();
  const housekeepers = db.prepare("SELECT id, full_name FROM staff WHERE role = 'Housekeeping' AND is_active = 1").all();
  return res.json({ rooms, tasks, maintenance, housekeepers });
});

router.post('/housekeeping/tasks', requireAdminOrStaff(['Housekeeping', 'Manager', 'Receptionist']), (req, res) => {
  const { room_id, staff_id = null, status = 'Dirty', priority = 'Normal', notes = '' } = req.body || {};
  const allowedStatuses = ['Clean', 'Dirty', 'In Progress', 'Inspected'];
  const roomIdNum = Number(room_id);
  if (!room_id || Number.isNaN(roomIdNum)) return res.status(400).json({ error: 'Valid room_id is required' });
  if (!allowedStatuses.includes(status)) {
    return res.status(400).json({ error: `Invalid cleaning status. Use: ${allowedStatuses.join(', ')}` });
  }
  const room = db.prepare('SELECT id FROM rooms WHERE id = ?').get(roomIdNum);
  if (!room) return res.status(404).json({ error: 'Room not found' });

  const staffIdNum = staff_id ? Number(staff_id) : null;
  if (staffIdNum !== null) {
    const staffExists = db.prepare('SELECT id FROM staff WHERE id = ?').get(staffIdNum);
    if (!staffExists) return res.status(404).json({ error: 'Assigned staff member not found' });
  }

  const r = db.prepare(`
    INSERT INTO housekeeping_tasks (room_id, staff_id, status, priority, notes)
    VALUES (?, ?, ?, ?, ?)
  `).run(roomIdNum, staffIdNum, status, String(priority || 'Normal'), String(notes || '').trim());
  db.prepare('UPDATE rooms SET cleaning_status = ?, assigned_housekeeper_id = ? WHERE id = ?').run(
    status,
    staffIdNum,
    roomIdNum
  );
  return res.status(201).json({ id: r.lastInsertRowid });
});

router.patch('/housekeeping/rooms/:roomId', requireAdminOrStaff(['Housekeeping', 'Manager', 'Receptionist']), (req, res) => {
  const roomId = Number(req.params.roomId);
  if (Number.isNaN(roomId)) return res.status(400).json({ error: 'Invalid room ID' });
  const { cleaning_status, staff_id } = req.body || {};
  const allowed = ['Clean', 'Dirty', 'In Progress', 'Inspected'];
  if (!allowed.includes(cleaning_status)) return res.status(400).json({ error: 'Invalid cleaning status' });
  const room = db.prepare('SELECT id FROM rooms WHERE id = ?').get(roomId);
  if (!room) return res.status(404).json({ error: 'Room not found' });

  db.prepare('UPDATE rooms SET cleaning_status = ?, assigned_housekeeper_id = COALESCE(?, assigned_housekeeper_id) WHERE id = ?').run(
    cleaning_status,
    staff_id ? Number(staff_id) : null,
    roomId
  );
  // Only update the latest housekeeping task for this room rather than overwriting historical logs
  const latestTask = db.prepare('SELECT id FROM housekeeping_tasks WHERE room_id = ? ORDER BY id DESC LIMIT 1').get(roomId);
  if (latestTask) {
    db.prepare("UPDATE housekeeping_tasks SET status = ?, updated_at = datetime('now') WHERE id = ?").run(
      cleaning_status,
      latestTask.id
    );
  }
  if (req.staff) {
    logStaffActivity(req.staff.id, 'HOUSEKEEPING_UPDATED', `Updated room #${roomId} cleaning status to ${cleaning_status}`);
  }
  return res.json({ room_id: roomId, cleaning_status });
});

router.post('/maintenance', requireAdminOrStaff(['Housekeeping', 'Manager', 'Receptionist']), (req, res) => {
  const { room_id, issue, priority = 'Medium' } = req.body || {};
  if (!room_id || !issue?.trim()) return res.status(400).json({ error: 'Room and issue description are required' });
  const r = db.prepare(`
    INSERT INTO maintenance_requests (room_id, reported_by, issue, priority)
    VALUES (?, ?, ?, ?)
  `).run(Number(room_id), req.actor?.name || 'staff', issue.trim(), priority);
  return res.status(201).json({ id: r.lastInsertRowid });
});

router.patch('/maintenance/:id', requireAdminOrStaff(['Housekeeping', 'Manager']), (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body || {};
  if (!['Open', 'In Progress', 'Resolved'].includes(status)) return res.status(400).json({ error: 'Invalid status' });
  db.prepare('UPDATE maintenance_requests SET status = ? WHERE id = ?').run(status, id);
  return res.json({ id, status });
});

// ==================== RESTAURANT & ROOM SERVICE ====================
router.get('/restaurant/menu', (req, res) => {
  return res.json(db.prepare('SELECT * FROM menu_items ORDER BY category ASC, name ASC').all());
});

router.post('/restaurant/menu', requireAdminOrStaff(['Manager']), (req, res) => {
  const { name, category = 'Main Course', price, description = '' } = req.body || {};
  if (!name?.trim() || Number(price) <= 0) return res.status(400).json({ error: 'Valid item name and price are required' });
  const r = db.prepare('INSERT INTO menu_items (name, category, price, description) VALUES (?, ?, ?, ?)').run(
    name.trim(),
    category,
    Number(price),
    description.trim()
  );
  return res.status(201).json(db.prepare('SELECT * FROM menu_items WHERE id = ?').get(r.lastInsertRowid));
});

router.delete('/restaurant/menu/:id', requireAdminOrStaff(['Manager']), (req, res) => {
  db.prepare('DELETE FROM menu_items WHERE id = ?').run(Number(req.params.id));
  return res.json({ deleted: true });
});

router.get('/restaurant/orders', requireAdminOrStaff(['Manager', 'Receptionist']), (req, res) => {
  const orders = db.prepare(`
    SELECT o.*, r.room_name FROM restaurant_orders o LEFT JOIN rooms r ON o.room_id = r.id ORDER BY o.id DESC LIMIT 50
  `).all();
  return res.json(orders.map((o) => ({ ...o, items: JSON.parse(o.items_json || '[]') })));
});

router.post('/restaurant/orders', requireAdminOrStaff(['Manager', 'Receptionist']), (req, res) => {
  const { booking_id = null, room_id = null, guest_name, items = [] } = req.body || {};
  if (!guest_name?.trim() || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Guest name and at least one menu item are required' });
  }
  const total = items.reduce((sum, i) => sum + Number(i.price || 0) * Number(i.qty || 1), 0);
  const r = db.prepare(`
    INSERT INTO restaurant_orders (booking_id, room_id, guest_name, items_json, total_amount)
    VALUES (?, ?, ?, ?, ?)
  `).run(booking_id, room_id, guest_name.trim(), JSON.stringify(items), Number(total.toFixed(2)));
  return res.status(201).json({ id: r.lastInsertRowid, total_amount: total });
});

router.patch('/restaurant/orders/:id', requireAdminOrStaff(['Manager', 'Receptionist']), (req, res) => {
  const { status } = req.body || {};
  if (!['Pending', 'Preparing', 'Delivered', 'Cancelled'].includes(status)) {
    return res.status(400).json({ error: 'Invalid order status' });
  }
  db.prepare('UPDATE restaurant_orders SET status = ? WHERE id = ?').run(status, Number(req.params.id));
  return res.json({ id: Number(req.params.id), status });
});

// ==================== INVENTORY ====================
router.get('/inventory', requireAdminOrStaff(['Manager', 'Housekeeping']), (req, res) => {
  const items = db.prepare('SELECT * FROM inventory_items ORDER BY name ASC').all();
  const transactions = db.prepare(`
    SELECT t.*, i.name AS item_name FROM inventory_transactions t JOIN inventory_items i ON t.item_id = i.id ORDER BY t.id DESC LIMIT 30
  `).all();
  return res.json({ items, transactions });
});

router.post('/inventory', requireAdminOrStaff(['Manager']), (req, res) => {
  const { name, category = 'Housekeeping', quantity = 0, unit = 'pcs', min_stock = 10, unit_cost = 0 } = req.body || {};
  if (!name?.trim()) return res.status(400).json({ error: 'Item name is required' });
  const r = db.prepare(`
    INSERT INTO inventory_items (name, category, quantity, unit, min_stock, unit_cost)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(name.trim(), category, Number(quantity), unit, Number(min_stock), Number(unit_cost));
  return res.status(201).json(db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(r.lastInsertRowid));
});

router.post('/inventory/:id/adjust', requireAdminOrStaff(['Manager', 'Housekeeping']), (req, res) => {
  const id = Number(req.params.id);
  const { type = 'PURCHASE', quantity_change, notes = '' } = req.body || {};
  const delta = Math.trunc(Number(quantity_change));
  if (!delta) return res.status(400).json({ error: 'Non-zero quantity_change is required' });
  const item = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id);
  if (!item) return res.status(404).json({ error: 'Inventory item not found' });
  const signedDelta = type === 'USAGE' ? -Math.abs(delta) : delta;
  if (item.quantity + signedDelta < 0) return res.status(400).json({ error: 'Stock cannot go below zero' });
  db.prepare("UPDATE inventory_items SET quantity = quantity + ?, updated_at = datetime('now') WHERE id = ?").run(signedDelta, id);
  db.prepare('INSERT INTO inventory_transactions (item_id, type, quantity_change, notes, created_by) VALUES (?, ?, ?, ?, ?)').run(
    id,
    type,
    signedDelta,
    notes,
    req.actor?.name || 'admin'
  );
  return res.json(db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id));
});

// ==================== COUPONS & SEASONAL PRICING ====================
router.get('/coupons', requireAdminAuth, (req, res) => {
  return res.json(db.prepare('SELECT * FROM coupons ORDER BY id DESC').all());
});

router.post('/coupons', requireAdminAuth, (req, res) => {
  const { code, discount_type = 'percentage', discount_value, min_booking_amount = 0, max_uses = 100, expires_at = '' } = req.body || {};
  if (!code?.trim() || Number(discount_value) <= 0) return res.status(400).json({ error: 'Valid code and discount_value required' });
  try {
    const r = db.prepare(`
      INSERT INTO coupons (code, discount_type, discount_value, min_booking_amount, max_uses, expires_at, is_active)
      VALUES (?, ?, ?, ?, ?, ?, 1)
    `).run(code.trim().toUpperCase(), discount_type, Number(discount_value), Number(min_booking_amount), Number(max_uses), expires_at);
    return res.status(201).json(db.prepare('SELECT * FROM coupons WHERE id = ?').get(r.lastInsertRowid));
  } catch {
    return res.status(409).json({ error: 'Coupon code already exists' });
  }
});

router.delete('/coupons/:id', requireAdminAuth, (req, res) => {
  db.prepare('DELETE FROM coupons WHERE id = ?').run(Number(req.params.id));
  return res.json({ deleted: true });
});

router.get('/seasonal-pricing', requireAdminAuth, (req, res) => {
  return res.json(db.prepare('SELECT * FROM seasonal_pricing ORDER BY start_date ASC').all());
});

router.post('/seasonal-pricing', requireAdminAuth, (req, res) => {
  const { name, room_category = 'All', start_date, end_date, multiplier = 1.2 } = req.body || {};
  if (!name?.trim() || !start_date || !end_date) return res.status(400).json({ error: 'Name, start_date, and end_date are required' });
  const r = db.prepare('INSERT INTO seasonal_pricing (name, room_category, start_date, end_date, multiplier) VALUES (?, ?, ?, ?, ?)').run(
    name.trim(),
    room_category,
    start_date,
    end_date,
    Number(multiplier)
  );
  return res.status(201).json(db.prepare('SELECT * FROM seasonal_pricing WHERE id = ?').get(r.lastInsertRowid));
});

router.delete('/seasonal-pricing/:id', requireAdminAuth, (req, res) => {
  db.prepare('DELETE FROM seasonal_pricing WHERE id = ?').run(Number(req.params.id));
  return res.json({ deleted: true });
});

// ==================== GUEST REVIEWS ====================
router.get('/reviews/:roomId', (req, res) => {
  const rows = db.prepare(`
    SELECT rv.*, u.full_name AS guest_name FROM reviews rv JOIN users u ON rv.user_id = u.id
    WHERE rv.room_id = ? ORDER BY rv.id DESC
  `).all(Number(req.params.roomId));
  return res.json(rows);
});

router.post('/reviews', requireCustomerAuth, (req, res) => {
  const { room_id, booking_id = null, rating, comment } = req.body || {};
  const roomIdNum = Number(room_id);
  const r = Number(rating);
  if (!room_id || Number.isNaN(roomIdNum) || !Number.isInteger(r) || r < 1 || r > 5 || !comment?.trim()) {
    return res.status(400).json({ error: 'Valid room, rating (1-5), and comment are required' });
  }

  // Verify customer actually booked this room (and prevent duplicate review per booking)
  const booking = booking_id
    ? db
        .prepare(
          'SELECT id, room_id, user_id, email, booking_status FROM bookings WHERE id = ? AND room_id = ?'
        )
        .get(Number(booking_id), roomIdNum)
    : db
        .prepare(
          "SELECT id, room_id, user_id, email, booking_status FROM bookings WHERE room_id = ? AND (user_id = ? OR LOWER(email) = LOWER(?)) AND booking_status != 'Cancelled' ORDER BY id DESC LIMIT 1"
        )
        .get(roomIdNum, req.customer.id, req.customer.email);

  if (
    !booking ||
    (booking.user_id !== req.customer.id && booking.email.toLowerCase() !== req.customer.email.toLowerCase())
  ) {
    return res.status(403).json({ error: 'You can only review rooms from your own reservations' });
  }

  const existingReview = db
    .prepare('SELECT id FROM reviews WHERE user_id = ? AND booking_id = ?')
    .get(req.customer.id, booking.id);
  if (existingReview) {
    return res.status(409).json({ error: 'You have already submitted a review for this stay' });
  }

  const ins = db.prepare('INSERT INTO reviews (user_id, room_id, booking_id, rating, comment) VALUES (?, ?, ?, ?, ?)').run(
    req.customer.id,
    roomIdNum,
    booking.id,
    r,
    comment.trim()
  );
  return res.status(201).json(db.prepare('SELECT * FROM reviews WHERE id = ?').get(ins.lastInsertRowid));
});

// ==================== AUDIT LOGS, NOTIFICATIONS & BACKUP ====================
router.get('/audit-logs', requireAdminAuth, (req, res) => {
  return res.json(db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 100').all());
});

router.get('/notifications/admin', requireAdminAuth, (req, res) => {
  return res.json(db.prepare("SELECT * FROM notifications WHERE recipient_role = 'admin' ORDER BY id DESC LIMIT 30").all());
});

router.post('/backup', requireAdminAuth, (req, res) => {
  try {
    const rawDbPath = process.env.DB_PATH || './data/hotel.db';
    const dbPath = path.resolve(process.cwd(), rawDbPath);
    const backupDir = path.resolve(process.cwd(), 'data', 'backups');
    if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
    // Flush WAL pages into the main SQLite file so the backup snapshot is complete and consistent
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    const filename = `hotel-backup-${Date.now()}.db`;
    fs.copyFileSync(dbPath, path.join(backupDir, filename));
    logAudit({
      actorRole: 'admin',
      actorId: req.admin?.id,
      actorName: req.admin?.username || 'admin',
      action: 'DATABASE_BACKUP',
      target: filename,
    });
    return res.json({ message: 'Database backup created successfully', filename });
  } catch (err) {
    return res.status(500).json({ error: `Backup failed: ${err.message}` });
  }
});

export default router;
