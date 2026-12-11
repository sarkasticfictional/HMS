import { Hono } from 'hono';
import { requireAdminAuth } from '../middleware/auth.js';
import { isValidEmail } from '../utils/validators.js';

const contact = new Hono();

contact.post('/', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
  const message = typeof body.message === 'string' ? body.message.trim() : '';

  if (!name) return c.json({ error: 'Name is required' }, 400);
  if (!isValidEmail(email)) return c.json({ error: 'Valid email address is required' }, 400);
  if (!subject) return c.json({ error: 'Subject is required' }, 400);
  if (!message || message.length < 5) {
    return c.json({ error: 'Message must be at least 5 characters long' }, 400);
  }

  const result = await c.env.DB.prepare(
    'INSERT INTO contact_messages (name, email, subject, message) VALUES (?, ?, ?, ?)'
  )
    .bind(name, email, subject, message)
    .run();

  const created = await c.env.DB.prepare('SELECT * FROM contact_messages WHERE id = ?')
    .bind(result.meta.last_row_id)
    .first();
  return c.json(created, 201);
});

contact.get('/', requireAdminAuth, async (c) => {
  const { results } = await c.env.DB.prepare('SELECT * FROM contact_messages ORDER BY id DESC').all();
  return c.json(results);
});

contact.get('/:id', requireAdminAuth, async (c) => {
  const id = Number(c.req.param('id'));
  if (Number.isNaN(id)) return c.json({ error: 'Invalid message ID' }, 400);
  const msg = await c.env.DB.prepare('SELECT * FROM contact_messages WHERE id = ?').bind(id).first();
  if (!msg) return c.json({ error: 'Contact message not found' }, 404);
  return c.json(msg);
});

contact.delete('/:id', requireAdminAuth, async (c) => {
  const id = Number(c.req.param('id'));
  if (Number.isNaN(id)) return c.json({ error: 'Invalid message ID' }, 400);
  const existing = await c.env.DB.prepare('SELECT id FROM contact_messages WHERE id = ?').bind(id).first();
  if (!existing) return c.json({ error: 'Contact message not found' }, 404);
  await c.env.DB.prepare('DELETE FROM contact_messages WHERE id = ?').bind(id).run();
  return c.json({ message: 'Contact message deleted successfully', id });
});

export default contact;
