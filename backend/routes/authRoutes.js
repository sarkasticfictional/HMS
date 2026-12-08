import { Router } from 'express';
import { loginAdmin, getCurrentAdmin } from '../controllers/authController.js';
import { requireAdminAuth } from '../middleware/authMiddleware.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

const router = Router();
const adminLoginLimiter = createRateLimiter({
  windowMs: 15 * 60_000,
  max: 20,
  keyPrefix: 'admin-login',
  message: 'Too many admin login attempts. Please wait a few minutes.',
});

router.post('/login', adminLoginLimiter, loginAdmin);
router.get('/me', requireAdminAuth, getCurrentAdmin);

export default router;
