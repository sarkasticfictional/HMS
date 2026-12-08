import { Router } from 'express';
import {
  createBooking,
  getAllBookings,
  updateBookingStatus,
  deleteBooking,
  getDashboardStats,
  cancelCustomerBooking,
} from '../controllers/bookingController.js';
import { requireAdminAuth } from '../middleware/authMiddleware.js';
import { optionalCustomerAuth, requireAdminOrStaff, requireCustomerAuth } from '../middleware/rbacMiddleware.js';

const router = Router();

router.post('/', optionalCustomerAuth, createBooking);
router.get('/stats', requireAdminAuth, getDashboardStats);
router.get('/', requireAdminOrStaff(['Receptionist', 'Manager', 'Accountant']), getAllBookings);
router.patch('/:id/status', requireAdminOrStaff(['Receptionist', 'Manager']), updateBookingStatus);
router.post('/:id/cancel', requireCustomerAuth, cancelCustomerBooking);
router.delete('/:id', requireAdminOrStaff(['Manager']), deleteBooking);

export default router;
