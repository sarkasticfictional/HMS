import path from 'node:path';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { BACKEND_ROOT, checkDatabaseConnection } from './config/db.js';
import { initDatabase } from './config/initDb.js';
import { syncRegisteredUsersFile } from './services/userFileStore.js';
import healthRoutes from './routes/healthRoutes.js';
import authRoutes from './routes/authRoutes.js';
import settingsRoutes from './routes/settingsRoutes.js';
import roomRoutes from './routes/roomRoutes.js';
import bookingRoutes from './routes/bookingRoutes.js';
import contactRoutes from './routes/contactRoutes.js';
import uploadRoutes from './routes/uploadRoutes.js';
import staffRoutes from './routes/staffRoutes.js';
import customerAuthRoutes from './routes/customerAuthRoutes.js';
import loyaltyRoutes from './routes/loyaltyRoutes.js';
import paymentRoutes from './routes/paymentRoutes.js';
import operationsRoutes from './routes/operationsRoutes.js';

dotenv.config({ path: path.join(BACKEND_ROOT, '.env') });

// Initialize database schema, default seed data, and additive upgrade migrations
initDatabase();
syncRegisteredUsersFile();

const app = express();
const PORT = process.env.PORT || 5000;

// Basic security headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(
  cors({
    origin: process.env.FRONTEND_URL || 'http://localhost:5173',
    credentials: true,
  })
);
app.use(express.json({ limit: '2mb' }));
app.use('/uploads', express.static(path.resolve(BACKEND_ROOT, 'uploads')));

// API Routes (Existing + Upgraded HMS Modules)
app.use('/api', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/rooms', roomRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/contact', contactRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/customers', customerAuthRoutes);
app.use('/api/loyalty', loyaltyRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/operations', operationsRoutes);

app.get('/', (req, res) => {
  res.json({ message: 'Customizable Hotel Management System Backend' });
});

// Global error handler (including multer file size/type errors)
app.use((err, req, res, next) => {
  if (err) {
    const isMulterError = err.name === 'MulterError';
    const status = isMulterError ? 400 : err.status || err.statusCode || 500;
    const message =
      status >= 500 && process.env.NODE_ENV === 'production'
        ? 'Internal server error'
        : err.message || 'Internal server error';
    return res.status(status).json({ error: message });
  }
  return next();
});

app.listen(PORT, () => {
  const dbOk = checkDatabaseConnection();
  console.log(`Backend server running on http://localhost:${PORT}`);
  console.log(`SQLite database status: ${dbOk ? 'connected' : 'disconnected'}`);
});
