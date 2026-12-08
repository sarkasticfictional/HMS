import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import db from '../config/db.js';
import { signToken } from '../middleware/rbacMiddleware.js';
import { logAudit, createNotification } from '../services/auditService.js';

const ALLOWED_ROLES = ['Receptionist', 'Housekeeping', 'Manager', 'Accountant'];

export const ROLE_PERMISSIONS = {
  Receptionist: ['bookings:read', 'bookings:manage', 'frontdesk:manage', 'rooms:read', 'guests:read'],
  Housekeeping: ['housekeeping:read', 'housekeeping:manage', 'maintenance:create', 'rooms:read'],
  Manager: [
    'bookings:read',
    'bookings:manage',
    'frontdesk:manage',
    'rooms:read',
    'rooms:manage',
    'housekeeping:read',
    'housekeeping:manage',
    'restaurant:manage',
    'inventory:manage',
    'reports:read',
    'staff:read',
    'staff:manage',
    'staff:logs',
    'notifications:live',
  ],
  Accountant: ['payments:read', 'payments:refund', 'billing:read', 'invoices:read', 'reports:read'],
};

export function logStaffActivity(staffId, action, details = '') {
  if (!staffId) return;
  try {
    db.prepare('INSERT INTO staff_activity_logs (staff_id, action, details) VALUES (?, ?, ?)').run(
      staffId,
      action,
      details
    );
  } catch (err) {
    console.error('Staff activity log error:', err.message);
  }
}

function fetchNotificationsForStaff(staff) {
  if (staff.role === 'Manager') {
    // Managers receive live hotel booking & staff notifications — never admin-only notifications
    return db
      .prepare(`
        SELECT * FROM notifications
        WHERE recipient_role = 'manager'
           OR (recipient_role = 'staff' AND (recipient_id IS NULL OR recipient_id = ?))
        ORDER BY id DESC
        LIMIT 30
      `)
      .all(staff.id);
  }

  if (staff.role === 'Accountant') {
    // Accountants receive payment & billing notifications only
    return db
      .prepare(`
        SELECT * FROM notifications
        WHERE recipient_role = 'accountant'
           OR (recipient_role = 'staff' AND recipient_id = ? AND (title LIKE '%Payment%' OR title LIKE '%Refund%' OR title LIKE '%Billing%'))
        ORDER BY id DESC
        LIMIT 25
      `)
      .all(staff.id);
  }

  return db
    .prepare(
      "SELECT * FROM notifications WHERE recipient_role = 'staff' AND (recipient_id IS NULL OR recipient_id = ?) ORDER BY id DESC LIMIT 20"
    )
    .all(staff.id);
}

function fetchAccountantBillingActivity() {
  const paymentEvents = db
    .prepare(`
      SELECT
        p.id AS raw_id,
        'payment-' || p.id AS id,
        'PAYMENT_' || UPPER(p.status) AS action,
        b.booking_reference || ' (' || b.guest_name || ') — ' || UPPER(p.provider) || ' ' || p.currency || ' ' || printf('%.2f', p.amount) || ' [' || p.status || ']' AS details,
        p.created_at AS created_at,
        p.amount AS amount,
        p.currency AS currency,
        p.status AS status,
        p.provider AS provider,
        b.booking_reference AS booking_reference
      FROM payments p
      JOIN bookings b ON p.booking_id = b.id
      ORDER BY p.id DESC
      LIMIT 25
    `)
    .all();

  const refundEvents = db
    .prepare(`
      SELECT
        rf.id AS raw_id,
        'refund-' || rf.id AS id,
        'REFUND_' || UPPER(rf.status) AS action,
        b.booking_reference || ' (' || b.guest_name || ') — Refunded ' || p.currency || ' ' || printf('%.2f', rf.amount) || CASE WHEN rf.reason != '' THEN ' (' || rf.reason || ')' ELSE '' END AS details,
        rf.created_at AS created_at,
        rf.amount AS amount,
        p.currency AS currency,
        'Refunded' AS status,
        p.provider AS provider,
        b.booking_reference AS booking_reference
      FROM refunds rf
      JOIN bookings b ON rf.booking_id = b.id
      JOIN payments p ON rf.payment_id = p.id
      ORDER BY rf.id DESC
      LIMIT 15
    `)
    .all();

  return [...paymentEvents, ...refundEvents]
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
    .slice(0, 25);
}

export function listStaff(req, res) {
  const isManagerActor = Boolean(req.staff && req.staff.role === 'Manager');
  const isAdminActor = Boolean(req.admin && !req.staff);
  const rows = db.prepare(`
    SELECT s.id, s.full_name, s.username, s.email, s.phone, s.role, s.is_active, s.last_login, s.created_at,
      ${isAdminActor ? 's.visible_password,' : ''}
      (SELECT COUNT(*) FROM staff_activity_logs l WHERE l.staff_id = s.id ${
        isManagerActor ? "AND l.details NOT LIKE '%by administrator%'" : ''
      }) AS activity_count
    FROM staff s
    ORDER BY s.id DESC
  `).all();
  return res.json(rows.map((r) => ({ ...r, permissions: ROLE_PERMISSIONS[r.role] || [] })));
}

export function createStaff(req, res) {
  const body = req.body || {};
  const fullName = typeof body.full_name === 'string' ? body.full_name.trim() : '';
  const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const role = body.role;
  const rawPassword =
    typeof body.password === 'string' && body.password.trim().length >= 6
      ? body.password.trim()
      : crypto.randomBytes(4).toString('hex');

  if (!fullName) return res.status(400).json({ error: 'Staff full name is required' });
  if (!username || username.length < 3) return res.status(400).json({ error: 'Username must be at least 3 characters' });
  if (!ALLOWED_ROLES.includes(role)) {
    return res.status(400).json({ error: `Role must be one of: ${ALLOWED_ROLES.join(', ')}` });
  }

  const existing = db.prepare('SELECT id FROM staff WHERE LOWER(username) = LOWER(?)').get(username);
  if (existing) {
    return res.status(409).json({ error: 'A staff account with this username already exists' });
  }

  const hashedPassword = bcrypt.hashSync(rawPassword, 10);
  const result = db.prepare(`
    INSERT INTO staff (full_name, username, email, phone, password, visible_password, role, is_active)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1)
  `).run(fullName, username, email, phone, hashedPassword, rawPassword, role);

  const created = db
    .prepare('SELECT id, full_name, username, email, phone, role, is_active, last_login, created_at FROM staff WHERE id = ?')
    .get(result.lastInsertRowid);

  const creatorLabel = req.staff ? `manager ${req.staff.full_name}` : 'administrator';
  logStaffActivity(created.id, 'ACCOUNT_CREATED', `Account created with role ${role} by ${creatorLabel}`);
  if (req.staff) {
    logStaffActivity(req.staff.id, 'STAFF_CREATED', `Created ${role} account for ${fullName} (@${username})`);
  }

  logAudit({
    actorRole: req.actor?.role || 'admin',
    actorId: req.actor?.id || null,
    actorName: req.actor?.name || 'admin',
    action: 'CREATE_STAFF',
    target: `staff:${created.id}`,
    details: `${fullName} (${role})`,
  });

  return res.status(201).json({
    ...created,
    permissions: ROLE_PERMISSIONS[created.role] || [],
    generated_credentials: { username, password: rawPassword },
  });
}

export function updateStaff(req, res) {
  const id = Number(req.params.id);
  if (Number.isNaN(id)) return res.status(400).json({ error: 'Invalid staff ID' });

  const existing = db.prepare('SELECT * FROM staff WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Staff account not found' });

  const body = req.body || {};
  const fullName = body.full_name !== undefined ? String(body.full_name).trim() : existing.full_name;
  const email = body.email !== undefined ? String(body.email).trim() : existing.email;
  const phone = body.phone !== undefined ? String(body.phone).trim() : existing.phone;
  const role = body.role !== undefined ? body.role : existing.role;
  const isActive = body.is_active !== undefined ? (body.is_active ? 1 : 0) : existing.is_active;

  if (!fullName) return res.status(400).json({ error: 'Full name is required' });
  if (!ALLOWED_ROLES.includes(role)) {
    return res.status(400).json({ error: `Role must be one of: ${ALLOWED_ROLES.join(', ')}` });
  }
  if (req.staff && req.staff.id === id && isActive === 0) {
    return res.status(400).json({ error: 'You cannot deactivate your own account' });
  }

  db.prepare(`
    UPDATE staff SET full_name = ?, email = ?, phone = ?, role = ?, is_active = ? WHERE id = ?
  `).run(fullName, email, phone, role, isActive, id);

  const updaterLabel = req.staff ? `manager ${req.staff.full_name}` : 'administrator';
  logStaffActivity(id, 'ACCOUNT_UPDATED', `Role: ${role}, Active: ${Boolean(isActive)} (by ${updaterLabel})`);
  if (req.staff && req.staff.id !== id) {
    logStaffActivity(req.staff.id, 'STAFF_UPDATED', `Updated ${fullName} (${role}, active=${Boolean(isActive)})`);
  }

  logAudit({
    actorRole: req.actor?.role || 'admin',
    actorId: req.actor?.id || null,
    actorName: req.actor?.name || 'admin',
    action: 'UPDATE_STAFF',
    target: `staff:${id}`,
    details: `Updated ${fullName} (${role}, active=${Boolean(isActive)})`,
  });

  const updated = db
    .prepare('SELECT id, full_name, username, email, phone, role, is_active, last_login, created_at FROM staff WHERE id = ?')
    .get(id);

  return res.json({ ...updated, permissions: ROLE_PERMISSIONS[updated.role] || [] });
}

export function resetStaffPassword(req, res) {
  const id = Number(req.params.id);
  if (Number.isNaN(id)) return res.status(400).json({ error: 'Invalid staff ID' });

  // Managers are strictly prohibited from resetting or changing their own password
  if (req.staff && req.staff.role === 'Manager' && req.staff.id === id) {
    return res.status(403).json({
      error: 'Managers are not permitted to change or reset their own password. Please contact an administrator.',
    });
  }

  const existing = db.prepare('SELECT id, username, full_name, role FROM staff WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Staff account not found' });

  const newPassword =
    typeof req.body?.password === 'string' && req.body.password.trim().length >= 6
      ? req.body.password.trim()
      : crypto.randomBytes(4).toString('hex');

  const hashed = bcrypt.hashSync(newPassword, 10);
  db.prepare('UPDATE staff SET password = ?, visible_password = ? WHERE id = ?').run(hashed, newPassword, id);

  const actorLabel = req.staff ? `manager ${req.staff.full_name}` : 'administrator';
  logStaffActivity(id, 'PASSWORD_RESET', `Password reset by ${actorLabel}`);
  if (req.staff) {
    logStaffActivity(req.staff.id, 'STAFF_PASSWORD_RESET', `Reset password for ${existing.full_name} (@${existing.username})`);
  }

  logAudit({
    actorRole: req.actor?.role || 'admin',
    actorId: req.actor?.id || null,
    actorName: req.actor?.name || 'admin',
    action: 'RESET_STAFF_PASSWORD',
    target: `staff:${id}`,
  });

  return res.json({
    message: 'Staff password reset successfully',
    username: existing.username,
    new_password: newPassword,
  });
}

export function deleteStaff(req, res) {
  const id = Number(req.params.id);
  if (Number.isNaN(id)) return res.status(400).json({ error: 'Invalid staff ID' });

  if (req.staff && req.staff.id === id) {
    return res.status(400).json({ error: 'You cannot delete your own account' });
  }

  const existing = db.prepare('SELECT id, full_name, username FROM staff WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Staff account not found' });

  db.prepare('DELETE FROM staff WHERE id = ?').run(id);
  if (req.staff) {
    logStaffActivity(req.staff.id, 'STAFF_DELETED', `Deleted staff account ${existing.full_name} (@${existing.username})`);
  }

  logAudit({
    actorRole: req.actor?.role || 'admin',
    actorId: req.actor?.id || null,
    actorName: req.actor?.name || 'admin',
    action: 'DELETE_STAFF',
    target: `staff:${id}`,
    details: existing.full_name,
  });

  return res.json({ message: 'Staff account deleted successfully', id });
}

export function getStaffActivity(req, res) {
  const id = Number(req.params.id);
  if (Number.isNaN(id)) return res.status(400).json({ error: 'Invalid staff ID' });

  // Managers cannot view admin-originated actions or admin audit logs
  const isManagerActor = Boolean(req.staff && req.staff.role === 'Manager');
  const logs = db
    .prepare(`
      SELECT * FROM staff_activity_logs
      WHERE staff_id = ?
      ${isManagerActor ? "AND details NOT LIKE '%by administrator%'" : ''}
      ORDER BY id DESC
      LIMIT 50
    `)
    .all(id);
  return res.json(logs);
}

export function getAllStaffActivityLogs(req, res) {
  // Staff-only activity feed (never includes admin audit_logs or admin-originated actions for Managers)
  const isManagerActor = Boolean(req.staff && req.staff.role === 'Manager');
  const logs = db
    .prepare(`
      SELECT l.id, l.staff_id, l.action, l.details, l.created_at,
             s.full_name AS staff_name, s.username AS staff_username, s.role AS staff_role
      FROM staff_activity_logs l
      JOIN staff s ON l.staff_id = s.id
      ${isManagerActor ? "WHERE l.details NOT LIKE '%by administrator%'" : ''}
      ORDER BY l.id DESC
      LIMIT 80
    `)
    .all();
  return res.json(logs);
}

// Staff Portal Authentication & Self-Service
export function loginStaff(req, res) {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required' });
  }

  const staff = db
    .prepare('SELECT * FROM staff WHERE LOWER(username) = LOWER(?)')
    .get(String(username).trim());

  if (!staff || !bcrypt.compareSync(String(password), staff.password)) {
    return res.status(401).json({ error: 'Invalid staff username or password' });
  }

  if (!staff.is_active) {
    return res.status(403).json({ error: 'This staff account has been deactivated. Contact your administrator.' });
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE staff SET last_login = ?, visible_password = ? WHERE id = ?').run(now, String(password), staff.id);
  logStaffActivity(staff.id, 'LOGIN', 'Signed into Staff Portal');

  const token = signToken(
    { id: staff.id, username: staff.username, full_name: staff.full_name, role: staff.role, type: 'staff' },
    '12h'
  );

  return res.json({
    token,
    staff: {
      id: staff.id,
      full_name: staff.full_name,
      username: staff.username,
      email: staff.email,
      phone: staff.phone,
      role: staff.role,
      permissions: ROLE_PERMISSIONS[staff.role] || [],
    },
  });
}

export function getStaffProfile(req, res) {
  const staff = req.staff;

  let activities = [];
  if (staff.role === 'Accountant') {
    // Accountant sees ONLY payment & billing events in Recent Activity
    activities = fetchAccountantBillingActivity();
  } else if (staff.role === 'Manager') {
    // Manager sees team staff activities (never admin logs or admin activities)
    activities = db
      .prepare(`
        SELECT l.id, l.staff_id, l.action, l.details, l.created_at,
               s.full_name AS staff_name, s.role AS staff_role
        FROM staff_activity_logs l
        JOIN staff s ON l.staff_id = s.id
        WHERE l.details NOT LIKE '%by administrator%'
        ORDER BY l.id DESC
        LIMIT 25
      `)
      .all();
  } else {
    activities = db
      .prepare('SELECT * FROM staff_activity_logs WHERE staff_id = ? ORDER BY id DESC LIMIT 20')
      .all(staff.id);
  }

  const notifications = fetchNotificationsForStaff(staff);

  const housekeepingTasks =
    staff.role === 'Housekeeping' || staff.role === 'Manager'
      ? db
          .prepare(`
            SELECT t.*, r.room_name, r.category, r.cleaning_status
            FROM housekeeping_tasks t
            JOIN rooms r ON t.room_id = r.id
            WHERE (? = 'Manager' OR t.staff_id IS NULL OR t.staff_id = ?)
            ORDER BY t.id DESC LIMIT 30
          `)
          .all(staff.role, staff.id)
      : [];

  return res.json({
    staff: {
      ...staff,
      permissions: ROLE_PERMISSIONS[staff.role] || [],
    },
    activities,
    notifications,
    housekeepingTasks,
  });
}

export function getStaffNotifications(req, res) {
  const notifications = fetchNotificationsForStaff(req.staff);
  return res.json({ notifications, timestamp: new Date().toISOString() });
}

export function changeStaffPassword(req, res) {
  if (req.staff.role === 'Manager') {
    return res.status(403).json({
      error: 'Managers are not permitted to change their account password. Please contact an administrator.',
    });
  }

  const { current_password, new_password } = req.body || {};
  if (!current_password || !new_password || String(new_password).length < 6) {
    return res.status(400).json({ error: 'Current password and a new password (min 6 chars) are required' });
  }

  const staff = db.prepare('SELECT * FROM staff WHERE id = ?').get(req.staff.id);
  if (!staff || !bcrypt.compareSync(String(current_password), staff.password)) {
    return res.status(400).json({ error: 'Current password is incorrect' });
  }

  const plainNew = String(new_password);
  const hashed = bcrypt.hashSync(plainNew, 10);
  db.prepare('UPDATE staff SET password = ?, visible_password = ? WHERE id = ?').run(hashed, plainNew, staff.id);
  logStaffActivity(staff.id, 'PASSWORD_CHANGED', 'Staff updated own password');
  createNotification({
    recipientRole: 'staff',
    recipientId: staff.id,
    title: 'Password Updated',
    message: 'Your staff portal password was successfully updated.',
  });

  return res.json({ message: 'Password updated successfully' });
}
