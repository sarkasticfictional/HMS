import { Router } from 'express';
import {
  registerCustomer,
  loginCustomer,
  refreshCustomerToken,
  resetPassword,
  getCustomerDashboard,
  updateCustomerProfile,
  changeCustomerPassword,
  listAdminUsers,
} from '../controllers/customerAuthController.js';
import { requireAdminAuth } from '../middleware/authMiddleware.js';
import { requireCustomerAuth } from '../middleware/rbacMiddleware.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

const router = Router();
const authLimiter = createRateLimiter({ windowMs: 15 * 60_000, max: 30, keyPrefix: 'customer-auth' });

router.post('/register', authLimiter, registerCustomer);
router.post('/login', authLimiter, loginCustomer);
router.post('/refresh', refreshCustomerToken);
router.post('/reset-password', authLimiter, resetPassword);

router.get('/dashboard', requireCustomerAuth, getCustomerDashboard);
router.put('/profile', requireCustomerAuth, updateCustomerProfile);
router.put('/password', requireCustomerAuth, changeCustomerPassword);

// Admin-only customer accounts & logged-in credentials view
router.get('/admin/users', requireAdminAuth, listAdminUsers);

export default router;
