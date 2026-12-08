import { Router } from 'express';
import {
  listStaff,
  createStaff,
  updateStaff,
  resetStaffPassword,
  deleteStaff,
  getStaffActivity,
  getAllStaffActivityLogs,
  loginStaff,
  getStaffProfile,
  getStaffNotifications,
  changeStaffPassword,
} from '../controllers/staffController.js';
import { requireAdminOrStaff, requireStaffAuth } from '../middleware/rbacMiddleware.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

const router = Router();
const loginLimiter = createRateLimiter({ windowMs: 15 * 60_000, max: 20, keyPrefix: 'staff-login' });

// Staff Portal self-service
router.post('/login', loginLimiter, loginStaff);
router.get('/me', requireStaffAuth(), getStaffProfile);
router.get('/me/notifications', requireStaffAuth(), getStaffNotifications);
router.put('/me/password', requireStaffAuth(), changeStaffPassword);

// Staff Management & Staff Activity Logs (Admin or Manager — strictly excludes Admin audit logs)
router.get('/logs/all', requireAdminOrStaff(['Manager']), getAllStaffActivityLogs);
router.get('/', requireAdminOrStaff(['Manager']), listStaff);
router.post('/', requireAdminOrStaff(['Manager']), createStaff);
router.put('/:id', requireAdminOrStaff(['Manager']), updateStaff);
router.post('/:id/reset-password', requireAdminOrStaff(['Manager']), resetStaffPassword);
router.delete('/:id', requireAdminOrStaff(['Manager']), deleteStaff);
router.get('/:id/activity', requireAdminOrStaff(['Manager']), getStaffActivity);

export default router;
