import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import db from '../config/db.js';

dotenv.config();

function getJwtSecret() {
  return process.env.JWT_SECRET || 'grand-horizon-dev-secret-change-in-production';
}

export function signAdminToken(admin) {
  return jwt.sign({ id: admin.id, username: admin.username, type: 'admin', role: 'admin' }, getJwtSecret(), {
    expiresIn: '12h',
  });
}

export function requireAdminAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return res.status(401).json({ error: 'Invalid authentication token' });
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret());
    if (decoded.type !== 'admin') {
      return res.status(403).json({ error: 'Admin authorization required' });
    }
    const admin = db.prepare('SELECT id, username FROM admins WHERE id = ?').get(decoded.id);
    if (!admin) {
      return res.status(401).json({ error: 'Admin account no longer exists' });
    }
    req.admin = { ...decoded, id: admin.id, username: admin.username };
    return next();
  } catch {
    return res.status(401).json({ error: 'Session expired or invalid token' });
  }
}
