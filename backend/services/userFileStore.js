import fs from 'node:fs';
import path from 'node:path';
import db, { BACKEND_ROOT } from '../config/db.js';

export const REGISTERED_USERS_FILE = path.resolve(BACKEND_ROOT, 'data', 'registered_users.json');

export function syncRegisteredUsersFile() {
  try {
    const dir = path.dirname(REGISTERED_USERS_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    const users = db
      .prepare(`
        SELECT u.id, u.full_name, u.email, u.phone, u.vip_tier, u.created_at,
               COALESCE(w.balance, 0) AS loyalty_balance
        FROM users u
        LEFT JOIN loyalty_wallets w ON w.user_id = u.id
        ORDER BY u.id ASC
      `)
      .all();

    fs.writeFileSync(REGISTERED_USERS_FILE, `${JSON.stringify(users, null, 2)}\n`, 'utf8');
    return users;
  } catch (err) {
    console.error('Failed to sync registered_users.json:', err.message);
    return [];
  }
}
