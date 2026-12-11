import { Hono } from 'hono';
import { hashPassword, randomHex, verifyPassword } from '../utils/crypto.js';
import { requireAdminOrStaff, requireStaffAuth, signToken } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { createNotification, logAudit, logStaffActivity } from '../services/auditService.js';

const staff = new Hono();
const loginLimiter = createRateLimiter({ windowMs: 15 * 60_000, max: 20, keyPrefix: 'staff-login' });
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

async function fetchNotificationsForStaff(db, staffMember) {
  if (staffMember.role === 'Manager') {
    const { results } = await db
      .prepare(
        `SELECT * FROM notifications
         WHERE recipient_role = 'manager'
            OR (recipient_role = 'staff' AND (recipient_id IS NULL OR recipient_id = ?))
         ORDER BY id DESC
         LIMIT 30`
      )
      .bind(staffMember.id)
      .all();
    return results;
  }

  if (staffMember.role === 'Accountant') {
    const { results } = await db
      .prepare(
        `SELECT * FROM notifications
         WHERE recipient_role = 'accountant'
            OR (recipient_role = 'staff' AND recipient_id = ? AND (title LIKE '%Payment%' OR title LIKE '%Refund%' OR title LIKE '%Billing%'))
         ORDER BY id DESC
         LIMIT 25`
      )
      .bind(staffMember.id)
      .all();
    return results;
  }

  const { results } = await db
    .prepare(
      "SELECT * FROM notifications WHERE recipient_role = 'staff' AND (recipient_id IS NULL OR recipient_id = ?) ORDER BY id DESC LIMIT 20"
    )
    .bind(staffMember.id)
    .all();
  return results;
}

async function fetchAccountantBillingActivity(db) {
  const [paymentRes, refundRes] = await Promise.all([
    db
      .prepare(
        `SELECT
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
         LIMIT 25`
      )
      .all(),
    db
      .prepare(
        `SELECT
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
         LIMIT 15`
      )
      .all(),
  ]);

  return [...paymentRes.results, ...refundRes.results]
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
    .slice(0, 25);
}

// Staff Portal self-service
staff.post('/login', loginLimiter, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { username, password } = body || {};
  if (!username || !password) return c.json({ error: 'Username and password are required' }, 400);

  const member = await c.env.DB.prepare('SELECT * FROM staff WHERE LOWER(username) = LOWER(?)')
    .bind(String(username).trim())
    .first();

  if (!member || !(await verifyPassword(String(password), member.password))) {
    return c.json({ error: 'Invalid staff username or password' }, 401);
  }
  if (!member.is_active) {
    return c.json({ error: 'This staff account has been deactivated. Contact your administrator.' }, 403);
  }

  const now = new Date().toISOString();
  await c.env.DB.prepare('UPDATE staff SET last_login = ?, visible_password = ? WHERE id = ?')
    .bind(now, String(password), member.id)
    .run();
  await logStaffActivity(c.env.DB, member.id, 'LOGIN', 'Signed into Staff Portal');

  const token = await signToken(
    c.env,
    { id: member.id, username: member.username, full_name: member.full_name, role: member.role, type: 'staff' },
    '12h'
  );

  return c.json({
    token,
    staff: {
      id: member.id,
      full_name: member.full_name,
      username: member.username,
      email: member.email,
      phone: member.phone,
      role: member.role,
      permissions: ROLE_PERMISSIONS[member.role] || [],
    },
  });
});

staff.get('/me', requireStaffAuth(), async (c) => {
  const member = c.get('staff');

  let activities = [];
  if (member.role === 'Accountant') {
    activities = await fetchAccountantBillingActivity(c.env.DB);
  } else if (member.role === 'Manager') {
    const { results } = await c.env.DB.prepare(
      `SELECT l.id, l.staff_id, l.action, l.details, l.created_at,
              s.full_name AS staff_name, s.role AS staff_role
       FROM staff_activity_logs l
       JOIN staff s ON l.staff_id = s.id
       WHERE l.details NOT LIKE '%by administrator%'
       ORDER BY l.id DESC
       LIMIT 25`
    ).all();
    activities = results;
  } else {
    const { results } = await c.env.DB.prepare(
      'SELECT * FROM staff_activity_logs WHERE staff_id = ? ORDER BY id DESC LIMIT 20'
    )
      .bind(member.id)
      .all();
    activities = results;
  }

  const notifications = await fetchNotificationsForStaff(c.env.DB, member);

  let housekeepingTasks = [];
  if (member.role === 'Housekeeping' || member.role === 'Manager') {
    const { results } = await c.env.DB.prepare(
      `SELECT t.*, r.room_name, r.category, r.cleaning_status
       FROM housekeeping_tasks t
       JOIN rooms r ON t.room_id = r.id
       WHERE (? = 'Manager' OR t.staff_id IS NULL OR t.staff_id = ?)
       ORDER BY t.id DESC LIMIT 30`
    )
      .bind(member.role, member.id)
      .all();
    housekeepingTasks = results;
  }

  return c.json({
    staff: {
      ...member,
      permissions: ROLE_PERMISSIONS[member.role] || [],
    },
    activities,
    notifications,
    housekeepingTasks,
  });
});

staff.get('/me/notifications', requireStaffAuth(), async (c) => {
  const notifications = await fetchNotificationsForStaff(c.env.DB, c.get('staff'));
  return c.json({ notifications, timestamp: new Date().toISOString() });
});

staff.put('/me/password', requireStaffAuth(), async (c) => {
  const member = c.get('staff');
  if (member.role === 'Manager') {
    return c.json(
      { error: 'Managers are not permitted to change their account password. Please contact an administrator.' },
      403
    );
  }

  const body = await c.req.json().catch(() => ({}));
  const { current_password, new_password } = body || {};
  if (!current_password || !new_password || String(new_password).length < 6) {
    return c.json({ error: 'Current password and a new password (min 6 chars) are required' }, 400);
  }

  const row = await c.env.DB.prepare('SELECT * FROM staff WHERE id = ?').bind(member.id).first();
  if (!row || !(await verifyPassword(String(current_password), row.password))) {
    return c.json({ error: 'Current password is incorrect' }, 400);
  }

  const plainNew = String(new_password);
  const hashed = await hashPassword(plainNew);
  await c.env.DB.prepare('UPDATE staff SET password = ?, visible_password = ? WHERE id = ?')
    .bind(hashed, plainNew, member.id)
    .run();
  await logStaffActivity(c.env.DB, member.id, 'PASSWORD_CHANGED', 'Staff updated own password');
  await createNotification(c.env.DB, {
    recipientRole: 'staff',
    recipientId: member.id,
    title: 'Password Updated',
    message: 'Your staff portal password was successfully updated.',
  });

  return c.json({ message: 'Password updated successfully' });
});

// Staff Management (Admin or Manager)
staff.get('/logs/all', requireAdminOrStaff(['Manager']), async (c) => {
  const curStaff = c.get('staff');
  const isManagerActor = Boolean(curStaff && curStaff.role === 'Manager');
  const { results } = await c.env.DB.prepare(
    `SELECT l.id, l.staff_id, l.action, l.details, l.created_at,
            s.full_name AS staff_name, s.username AS staff_username, s.role AS staff_role
     FROM staff_activity_logs l
     JOIN staff s ON l.staff_id = s.id
     ${isManagerActor ? "WHERE l.details NOT LIKE '%by administrator%'" : ''}
     ORDER BY l.id DESC
     LIMIT 80`
  ).all();
  return c.json(results);
});

staff.get('/', requireAdminOrStaff(['Manager']), async (c) => {
  const curStaff = c.get('staff');
  const curAdmin = c.get('admin');
  const isManagerActor = Boolean(curStaff && curStaff.role === 'Manager');
  const isAdminActor = Boolean(curAdmin && !curStaff);

  const { results } = await c.env.DB.prepare(
    `SELECT s.id, s.full_name, s.username, s.email, s.phone, s.role, s.is_active, s.last_login, s.created_at,
       ${isAdminActor ? 's.visible_password,' : ''}
       (SELECT COUNT(*) FROM staff_activity_logs l WHERE l.staff_id = s.id ${
         isManagerActor ? "AND l.details NOT LIKE '%by administrator%'" : ''
       }) AS activity_count
     FROM staff s
     ORDER BY s.id DESC`
  ).all();

  return c.json(results.map((r) => ({ ...r, permissions: ROLE_PERMISSIONS[r.role] || [] })));
});

staff.post('/', requireAdminOrStaff(['Manager']), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const fullName = typeof body.full_name === 'string' ? body.full_name.trim() : '';
  const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const role = body.role;
  const rawPassword =
    typeof body.password === 'string' && body.password.trim().length >= 6 ? body.password.trim() : randomHex(4);

  if (!fullName) return c.json({ error: 'Staff full name is required' }, 400);
  if (!username || username.length < 3) return c.json({ error: 'Username must be at least 3 characters' }, 400);
  if (!ALLOWED_ROLES.includes(role)) {
    return c.json({ error: `Role must be one of: ${ALLOWED_ROLES.join(', ')}` }, 400);
  }

  const existing = await c.env.DB.prepare('SELECT id FROM staff WHERE LOWER(username) = LOWER(?)').bind(username).first();
  if (existing) return c.json({ error: 'A staff account with this username already exists' }, 409);

  const hashedPassword = await hashPassword(rawPassword);
  const result = await c.env.DB.prepare(
    `INSERT INTO staff (full_name, username, email, phone, password, visible_password, role, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
  )
    .bind(fullName, username, email, phone, hashedPassword, rawPassword, role)
    .run();

  const created = await c.env.DB.prepare(
    'SELECT id, full_name, username, email, phone, role, is_active, last_login, created_at FROM staff WHERE id = ?'
  )
    .bind(result.meta.last_row_id)
    .first();

  const curStaff = c.get('staff');
  const actor = c.get('actor');
  const creatorLabel = curStaff ? `manager ${curStaff.full_name}` : 'administrator';
  await logStaffActivity(c.env.DB, created.id, 'ACCOUNT_CREATED', `Account created with role ${role} by ${creatorLabel}`);
  if (curStaff) {
    await logStaffActivity(c.env.DB, curStaff.id, 'STAFF_CREATED', `Created ${role} account for ${fullName} (@${username})`);
  }

  await logAudit(c.env.DB, {
    actorRole: actor?.role || 'admin',
    actorId: actor?.id || null,
    actorName: actor?.name || 'admin',
    action: 'CREATE_STAFF',
    target: `staff:${created.id}`,
    details: `${fullName} (${role})`,
  });

  return c.json(
    {
      ...created,
      permissions: ROLE_PERMISSIONS[created.role] || [],
      generated_credentials: { username, password: rawPassword },
    },
    201
  );
});

staff.put('/:id', requireAdminOrStaff(['Manager']), async (c) => {
  const id = Number(c.req.param('id'));
  if (Number.isNaN(id)) return c.json({ error: 'Invalid staff ID' }, 400);

  const existing = await c.env.DB.prepare('SELECT * FROM staff WHERE id = ?').bind(id).first();
  if (!existing) return c.json({ error: 'Staff account not found' }, 404);

  const body = await c.req.json().catch(() => ({}));
  const fullName = body.full_name !== undefined ? String(body.full_name).trim() : existing.full_name;
  const email = body.email !== undefined ? String(body.email).trim() : existing.email;
  const phone = body.phone !== undefined ? String(body.phone).trim() : existing.phone;
  const role = body.role !== undefined ? body.role : existing.role;
  const isActive = body.is_active !== undefined ? (body.is_active ? 1 : 0) : existing.is_active;

  if (!fullName) return c.json({ error: 'Full name is required' }, 400);
  if (!ALLOWED_ROLES.includes(role)) {
    return c.json({ error: `Role must be one of: ${ALLOWED_ROLES.join(', ')}` }, 400);
  }
  const curStaff = c.get('staff');
  if (curStaff && curStaff.id === id && isActive === 0) {
    return c.json({ error: 'You cannot deactivate your own account' }, 400);
  }

  await c.env.DB.prepare('UPDATE staff SET full_name = ?, email = ?, phone = ?, role = ?, is_active = ? WHERE id = ?')
    .bind(fullName, email, phone, role, isActive, id)
    .run();

  const actor = c.get('actor');
  const updaterLabel = curStaff ? `manager ${curStaff.full_name}` : 'administrator';
  await logStaffActivity(c.env.DB, id, 'ACCOUNT_UPDATED', `Role: ${role}, Active: ${Boolean(isActive)} (by ${updaterLabel})`);
  if (curStaff && curStaff.id !== id) {
    await logStaffActivity(
      c.env.DB,
      curStaff.id,
      'STAFF_UPDATED',
      `Updated ${fullName} (${role}, active=${Boolean(isActive)})`
    );
  }

  await logAudit(c.env.DB, {
    actorRole: actor?.role || 'admin',
    actorId: actor?.id || null,
    actorName: actor?.name || 'admin',
    action: 'UPDATE_STAFF',
    target: `staff:${id}`,
    details: `Updated ${fullName} (${role}, active=${Boolean(isActive)})`,
  });

  const updated = await c.env.DB.prepare(
    'SELECT id, full_name, username, email, phone, role, is_active, last_login, created_at FROM staff WHERE id = ?'
  )
    .bind(id)
    .first();

  return c.json({ ...updated, permissions: ROLE_PERMISSIONS[updated.role] || [] });
});

staff.post('/:id/reset-password', requireAdminOrStaff(['Manager']), async (c) => {
  const id = Number(c.req.param('id'));
  if (Number.isNaN(id)) return c.json({ error: 'Invalid staff ID' }, 400);

  const curStaff = c.get('staff');
  if (curStaff && curStaff.role === 'Manager' && curStaff.id === id) {
    return c.json(
      { error: 'Managers are not permitted to change or reset their own password. Please contact an administrator.' },
      403
    );
  }

  const existing = await c.env.DB.prepare('SELECT id, username, full_name, role FROM staff WHERE id = ?').bind(id).first();
  if (!existing) return c.json({ error: 'Staff account not found' }, 404);

  const body = await c.req.json().catch(() => ({}));
  const newPassword =
    typeof body?.password === 'string' && body.password.trim().length >= 6 ? body.password.trim() : randomHex(4);

  const hashed = await hashPassword(newPassword);
  await c.env.DB.prepare('UPDATE staff SET password = ?, visible_password = ? WHERE id = ?')
    .bind(hashed, newPassword, id)
    .run();

  const actor = c.get('actor');
  const actorLabel = curStaff ? `manager ${curStaff.full_name}` : 'administrator';
  await logStaffActivity(c.env.DB, id, 'PASSWORD_RESET', `Password reset by ${actorLabel}`);
  if (curStaff) {
    await logStaffActivity(
      c.env.DB,
      curStaff.id,
      'STAFF_PASSWORD_RESET',
      `Reset password for ${existing.full_name} (@${existing.username})`
    );
  }

  await logAudit(c.env.DB, {
    actorRole: actor?.role || 'admin',
    actorId: actor?.id || null,
    actorName: actor?.name || 'admin',
    action: 'RESET_STAFF_PASSWORD',
    target: `staff:${id}`,
  });

  return c.json({
    message: 'Staff password reset successfully',
    username: existing.username,
    new_password: newPassword,
  });
});

staff.delete('/:id', requireAdminOrStaff(['Manager']), async (c) => {
  const id = Number(c.req.param('id'));
  if (Number.isNaN(id)) return c.json({ error: 'Invalid staff ID' }, 400);

  const curStaff = c.get('staff');
  if (curStaff && curStaff.id === id) {
    return c.json({ error: 'You cannot delete your own account' }, 400);
  }

  const existing = await c.env.DB.prepare('SELECT id, full_name, username FROM staff WHERE id = ?').bind(id).first();
  if (!existing) return c.json({ error: 'Staff account not found' }, 404);

  await c.env.DB.prepare('DELETE FROM staff WHERE id = ?').bind(id).run();
  if (curStaff) {
    await logStaffActivity(
      c.env.DB,
      curStaff.id,
      'STAFF_DELETED',
      `Deleted staff account ${existing.full_name} (@${existing.username})`
    );
  }

  const actor = c.get('actor');
  await logAudit(c.env.DB, {
    actorRole: actor?.role || 'admin',
    actorId: actor?.id || null,
    actorName: actor?.name || 'admin',
    action: 'DELETE_STAFF',
    target: `staff:${id}`,
    details: existing.full_name,
  });

  return c.json({ message: 'Staff account deleted successfully', id });
});

staff.get('/:id/activity', requireAdminOrStaff(['Manager']), async (c) => {
  const id = Number(c.req.param('id'));
  if (Number.isNaN(id)) return c.json({ error: 'Invalid staff ID' }, 400);

  const curStaff = c.get('staff');
  const isManagerActor = Boolean(curStaff && curStaff.role === 'Manager');
  const { results } = await c.env.DB.prepare(
    `SELECT * FROM staff_activity_logs
     WHERE staff_id = ?
     ${isManagerActor ? "AND details NOT LIKE '%by administrator%'" : ''}
     ORDER BY id DESC
     LIMIT 50`
  )
    .bind(id)
    .all();
  return c.json(results);
});

export default staff;
