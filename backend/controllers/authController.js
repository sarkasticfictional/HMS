import bcrypt from 'bcryptjs';
import db from '../config/db.js';
import { signAdminToken } from '../middleware/authMiddleware.js';

export function loginAdmin(req, res) {
  const { username, password } = req.body || {};

  if (!username || !password || typeof username !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'Username and password are required' });
  }

  const admin = db.prepare('SELECT id, username, password FROM admins WHERE username = ?').get(username.trim());
  if (!admin) {
    return res.status(401).json({ error: 'Invalid username or password' });
  }

  const passwordValid = bcrypt.compareSync(password, admin.password);
  if (!passwordValid) {
    return res.status(401).json({ error: 'Invalid username or password' });
  }

  const token = signAdminToken(admin);
  return res.json({
    token,
    admin: {
      id: admin.id,
      username: admin.username,
    },
  });
}

export function getCurrentAdmin(req, res) {
  return res.json({
    admin: {
      id: req.admin.id,
      username: req.admin.username,
    },
  });
}
