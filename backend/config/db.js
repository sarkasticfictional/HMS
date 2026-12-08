import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import dotenv from 'dotenv';

dotenv.config();

const rawDbPath = process.env.DB_PATH || './data/hotel.db';
const dbPath = path.resolve(process.cwd(), rawDbPath);
const dbDir = path.dirname(dbPath);

if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

const db = new DatabaseSync(dbPath);

// Enable foreign keys and WAL mode for reliable concurrent reads/writes
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

export function checkDatabaseConnection() {
  const row = db.prepare('SELECT 1 AS ok').get();
  return row?.ok === 1;
}

export default db;
