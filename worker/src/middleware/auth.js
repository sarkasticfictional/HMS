import { signJwt, verifyJwt } from '../utils/crypto.js';

export function getJwtSecret(env) {
  return env.JWT_SECRET || 'grand-horizon-dev-secret-change-in-production';
}

export function getJwtRefreshSecret(env) {
  return env.JWT_REFRESH_SECRET || 'grand-horizon-refresh-secret-change-in-production';
}

export function signToken(env, payload, expiresIn = '12h') {
  return signJwt(payload, getJwtSecret(env), expiresIn);
}

export function signAdminToken(env, admin) {
  return signJwt({ id: admin.id, username: admin.username, type: 'admin', role: 'admin' }, getJwtSecret(env), '12h');
}

export function signRefreshToken(env, payload) {
  return signJwt(payload, getJwtRefreshSecret(env), '7d');
}

export function verifyRefreshToken(env, token) {
  return verifyJwt(token, getJwtRefreshSecret(env));
}

function extractBearer(c) {
  const header = c.req.header('authorization') || '';
  if (!header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

export async function requireAdminAuth(c, next) {
  const token = extractBearer(c);
  if (!token) return c.json({ error: 'Authentication required' }, 401);

  try {
    const decoded = await verifyJwt(token, getJwtSecret(c.env));
    if (decoded.type !== 'admin') {
      return c.json({ error: 'Admin authorization required' }, 403);
    }
    const admin = await c.env.DB.prepare('SELECT id, username FROM admins WHERE id = ?').bind(decoded.id).first();
    if (!admin) {
      return c.json({ error: 'Admin account no longer exists' }, 401);
    }
    c.set('admin', { ...decoded, id: admin.id, username: admin.username });
    c.set('actor', { role: 'admin', id: admin.id, name: admin.username });
    await next();
  } catch {
    return c.json({ error: 'Session expired or invalid token' }, 401);
  }
}

export async function optionalCustomerAuth(c, next) {
  const token = extractBearer(c);
  if (!token) {
    await next();
    return;
  }
  try {
    const decoded = await verifyJwt(token, getJwtSecret(c.env));
    if (decoded.type === 'customer') {
      c.set('customer', decoded);
    }
    c.set('auth', decoded);
  } catch {
    // Ignore invalid optional token
  }
  await next();
}

export async function requireCustomerAuth(c, next) {
  const token = extractBearer(c);
  if (!token) return c.json({ error: 'Customer login required' }, 401);

  try {
    const decoded = await verifyJwt(token, getJwtSecret(c.env));
    if (decoded.type !== 'customer') {
      return c.json({ error: 'Customer account access required' }, 403);
    }
    const user = await c.env.DB.prepare(
      'SELECT id, full_name, email, phone, is_verified, vip_tier FROM users WHERE id = ?'
    )
      .bind(decoded.id)
      .first();
    if (!user) return c.json({ error: 'Account not found' }, 401);
    c.set('customer', user);
    await next();
  } catch {
    return c.json({ error: 'Session expired or invalid token' }, 401);
  }
}

export function requireStaffAuth(allowedStaffRoles = []) {
  return async (c, next) => {
    const token = extractBearer(c);
    if (!token) return c.json({ error: 'Staff authentication required' }, 401);

    try {
      const decoded = await verifyJwt(token, getJwtSecret(c.env));
      if (decoded.type !== 'staff') {
        return c.json({ error: 'Staff portal access required' }, 403);
      }
      const staff = await c.env.DB.prepare(
        'SELECT id, full_name, username, email, phone, role, is_active FROM staff WHERE id = ?'
      )
        .bind(decoded.id)
        .first();
      if (!staff || !staff.is_active) {
        return c.json({ error: 'Staff account is inactive or not found' }, 403);
      }
      if (allowedStaffRoles.length > 0 && !allowedStaffRoles.includes(staff.role)) {
        return c.json({ error: `Role '${staff.role}' is not permitted to perform this action` }, 403);
      }
      c.set('staff', staff);
      c.set('actor', { role: staff.role, id: staff.id, name: staff.full_name });
      await next();
    } catch {
      return c.json({ error: 'Session expired or invalid token' }, 401);
    }
  };
}

export function requireAdminOrStaff(allowedStaffRoles = []) {
  return async (c, next) => {
    const token = extractBearer(c);
    if (!token) return c.json({ error: 'Authentication required' }, 401);

    try {
      const decoded = await verifyJwt(token, getJwtSecret(c.env));
      if (decoded.type === 'admin') {
        const admin = await c.env.DB.prepare('SELECT id, username FROM admins WHERE id = ?').bind(decoded.id).first();
        if (!admin) return c.json({ error: 'Admin account no longer exists' }, 401);
        c.set('admin', { ...decoded, id: admin.id, username: admin.username });
        c.set('actor', { role: 'admin', id: admin.id, name: admin.username });
        await next();
        return;
      }
      if (decoded.type === 'staff') {
        const staff = await c.env.DB.prepare(
          'SELECT id, full_name, username, role, is_active FROM staff WHERE id = ?'
        )
          .bind(decoded.id)
          .first();
        if (!staff || !staff.is_active) {
          return c.json({ error: 'Staff account is inactive' }, 403);
        }
        if (allowedStaffRoles.length > 0 && !allowedStaffRoles.includes(staff.role)) {
          return c.json({ error: `Staff role '${staff.role}' does not have permission for this resource` }, 403);
        }
        c.set('staff', staff);
        c.set('actor', { role: staff.role, id: staff.id, name: staff.full_name });
        await next();
        return;
      }
      return c.json({ error: 'Insufficient permissions' }, 403);
    } catch {
      return c.json({ error: 'Session expired or invalid token' }, 401);
    }
  };
}
