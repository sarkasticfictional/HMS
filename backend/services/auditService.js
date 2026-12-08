import db from '../config/db.js';

export function logAudit({ actorRole, actorId = null, actorName = 'System', action, target = '', details = '' }) {
  try {
    db.prepare(`
      INSERT INTO audit_logs (actor_role, actor_id, actor_name, action, target, details)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(actorRole, actorId, actorName, action, target, typeof details === 'string' ? details : JSON.stringify(details));
  } catch (err) {
    console.error('Audit log error:', err.message);
  }
}

export function createNotification({ recipientRole, recipientId = null, title, message }) {
  try {
    db.prepare(`
      INSERT INTO notifications (recipient_role, recipient_id, title, message)
      VALUES (?, ?, ?, ?)
    `).run(recipientRole, recipientId, title, message);
  } catch (err) {
    console.error('Notification error:', err.message);
  }
}
