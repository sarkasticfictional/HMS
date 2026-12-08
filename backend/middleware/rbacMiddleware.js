import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import db from '../config/db.js';

dotenv.config();

function getJwtSecret() {
  return process.env.JWT_SECRET || 'grand-horizon-dev-secret-change-in-production';
}

function getJwtRefreshSecret() {
  return process.env.JWT_REFRESH_SECRET || 'grand-horizon-refresh-secret-change-in-production';
}

export function signToken(payload, expiresIn = '12h') {
  return jwt.sign(payload, getJwtSecret(), { expiresIn });
}

export function signRefreshToken(payload) {
  return jwt.sign(payload, getJwtRefreshSecret(), { expiresIn: '7d' });
}

export function verifyRefreshToken(token) {
  return jwt.verify(token, getJwtRefreshSecret());
}

function extractBearer(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

export function authenticateAny(req, res, next) {
  const token = extractBearer(req);
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  try {
    const decoded = jwt.verify(token, getJwtSecret());
    req.auth = decoded;
    return next();
  } catch {
    return res.status(401).json({ error: 'Session expired or invalid token' });
  }
}

export function optionalCustomerAuth(req, res, next) {
  const token = extractBearer(req);
  if (!token) return next();
  try {
    const decoded = jwt.verify(token, getJwtSecret());
    if (decoded.type === 'customer') {
      req.customer = decoded;
    }
    req.auth = decoded;
  } catch {
    // Ignore invalid optional token
  }
  return next();
}

export function requireCustomerAuth(req, res, next) {
  const token = extractBearer(req);
  if (!token) {
    return res.status(401).json({ error: 'Customer login required' });
  }
  try {
    const decoded = jwt.verify(token, getJwtSecret());
    if (decoded.type !== 'customer') {
      return res.status(403).json({ error: 'Customer account access required' });
    }
    const user = db.prepare('SELECT id, full_name, email, phone, is_verified, vip_tier FROM users WHERE id = ?').get(decoded.id);
    if (!user) {
      return res.status(401).json({ error: 'Account not found' });
    }
    req.customer = user;
    return next();
  } catch {
    return res.status(401).json({ error: 'Session expired or invalid token' });
  }
}

export function requireStaffAuth(allowedStaffRoles = []) {
  return (req, res, next) => {
    const token = extractBearer(req);
    if (!token) {
      return res.status(401).json({ error: 'Staff authentication required' });
    }
    try {
      const decoded = jwt.verify(token, getJwtSecret());
      if (decoded.type !== 'staff') {
        return res.status(403).json({ error: 'Staff portal access required' });
      }
      const staff = db.prepare('SELECT id, full_name, username, email, phone, role, is_active FROM staff WHERE id = ?').get(decoded.id);
      if (!staff || !staff.is_active) {
        return res.status(403).json({ error: 'Staff account is inactive or not found' });
      }
      if (allowedStaffRoles.length > 0 && !allowedStaffRoles.includes(staff.role)) {
        return res.status(403).json({ error: `Role '${staff.role}' is not permitted to perform this action` });
      }
      req.staff = staff;
      return next();
    } catch {
      return res.status(401).json({ error: 'Session expired or invalid token' });
    }
  };
}

export function requireAdminOrStaff(allowedStaffRoles = []) {
  return (req, res, next) => {
    const token = extractBearer(req);
    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    try {
      const decoded = jwt.verify(token, getJwtSecret());
      // Admin tokens
      if (decoded.type === 'admin') {
        const admin = db.prepare('SELECT id, username FROM admins WHERE id = ?').get(decoded.id);
        if (!admin) {
          return res.status(401).json({ error: 'Admin account no longer exists' });
        }
        req.admin = { ...decoded, id: admin.id, username: admin.username };
        req.actor = { role: 'admin', id: admin.id, name: admin.username };
        return next();
      }
      if (decoded.type === 'staff') {
        const staff = db.prepare('SELECT id, full_name, username, role, is_active FROM staff WHERE id = ?').get(decoded.id);
        if (!staff || !staff.is_active) {
          return res.status(403).json({ error: 'Staff account is inactive' });
        }
        if (allowedStaffRoles.length > 0 && !allowedStaffRoles.includes(staff.role)) {
          return res.status(403).json({ error: `Staff role '${staff.role}' does not have permission for this resource` });
        }
        req.staff = staff;
        req.actor = { role: staff.role, id: staff.id, name: staff.full_name };
        return next();
      }
      return res.status(403).json({ error: 'Insufficient permissions' });
    } catch {
      return res.status(401).json({ error: 'Session expired or invalid token' });
    }
  };
}
