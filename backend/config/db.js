import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const BACKEND_ROOT = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(BACKEND_ROOT, '.env') });

const rawDbPath = process.env.DB_PATH || './data/hotel.db';
export const DB_FILE_PATH = path.resolve(BACKEND_ROOT, rawDbPath);
const dbDir = path.dirname(DB_FILE_PATH);

if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

const db = new DatabaseSync(DB_FILE_PATH);

// Enable foreign keys and WAL mode for reliable concurrent reads/writes
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

export function checkDatabaseConnection() {
  const row = db.prepare('SELECT 1 AS ok').get();
  return row?.ok === 1;
}

export default db;
