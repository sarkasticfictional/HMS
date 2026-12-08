import db from '../config/db.js';
import { isValidEmail } from '../utils/validators.js';

export function submitContactMessage(req, res) {
  const body = req.body || {};
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
  const message = typeof body.message === 'string' ? body.message.trim() : '';

  if (!name) {
    return res.status(400).json({ error: 'Name is required' });
  }
  if (!isValidEmail(email)) {
    return res.status(400).json({ error: 'Valid email address is required' });
  }
  if (!subject) {
    return res.status(400).json({ error: 'Subject is required' });
  }
  if (!message || message.length < 5) {
    return res.status(400).json({ error: 'Message must be at least 5 characters long' });
  }

  const result = db.prepare(`
    INSERT INTO contact_messages (name, email, subject, message)
    VALUES (?, ?, ?, ?)
  `).run(name, email, subject, message);

  const created = db.prepare('SELECT * FROM contact_messages WHERE id = ?').get(result.lastInsertRowid);
  return res.status(201).json(created);
}

export function getAllContactMessages(req, res) {
  const messages = db.prepare('SELECT * FROM contact_messages ORDER BY id DESC').all();
  return res.json(messages);
}

export function getContactMessageById(req, res) {
  const id = Number(req.params.id);
  if (Number.isNaN(id)) {
    return res.status(400).json({ error: 'Invalid message ID' });
  }

  const msg = db.prepare('SELECT * FROM contact_messages WHERE id = ?').get(id);
  if (!msg) {
    return res.status(404).json({ error: 'Contact message not found' });
  }

  return res.json(msg);
}

export function deleteContactMessage(req, res) {
  const id = Number(req.params.id);
  if (Number.isNaN(id)) {
    return res.status(400).json({ error: 'Invalid message ID' });
  }

  const existing = db.prepare('SELECT id FROM contact_messages WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Contact message not found' });
  }

  db.prepare('DELETE FROM contact_messages WHERE id = ?').run(id);
  return res.json({ message: 'Contact message deleted successfully', id });
}
