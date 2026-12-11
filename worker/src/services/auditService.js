export async function logAudit(db, { actorRole, actorId = null, actorName = 'System', action, target = '', details = '' }) {
  try {
    await db
      .prepare(
        `INSERT INTO audit_logs (actor_role, actor_id, actor_name, action, target, details)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .bind(
        actorRole,
        actorId ?? null,
        actorName,
        action,
        target,
        typeof details === 'string' ? details : JSON.stringify(details)
      )
      .run();
  } catch (err) {
    console.error(JSON.stringify({ message: 'audit log error', error: err.message }));
  }
}

export async function createNotification(db, { recipientRole, recipientId = null, title, message }) {
  try {
    await db
      .prepare(
        `INSERT INTO notifications (recipient_role, recipient_id, title, message)
         VALUES (?, ?, ?, ?)`
      )
      .bind(recipientRole, recipientId ?? null, title, message)
      .run();
  } catch (err) {
    console.error(JSON.stringify({ message: 'notification error', error: err.message }));
  }
}

export async function logStaffActivity(db, staffId, action, details = '') {
  if (!staffId) return;
  try {
    await db
      .prepare('INSERT INTO staff_activity_logs (staff_id, action, details) VALUES (?, ?, ?)')
      .bind(staffId, action, details)
      .run();
  } catch (err) {
    console.error(JSON.stringify({ message: 'staff activity log error', error: err.message }));
  }
}
