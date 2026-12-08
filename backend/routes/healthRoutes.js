import { Router } from 'express';
import { checkDatabaseConnection } from '../config/db.js';

const router = Router();

router.get('/health', (req, res) => {
  try {
    const dbConnected = checkDatabaseConnection();
    res.json({
      status: 'ok',
      message: 'Hotel Management System API is running',
      database: dbConnected ? 'connected' : 'disconnected',
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    res.status(500).json({
      status: 'error',
      message: 'Database health check failed',
      error: error.message,
    });
  }
});

export default router;
