import { Router } from 'express';
import {
  getPaymentSettings,
  updatePaymentSettings,
  previewCoupon,
  getPaymentSummaryForBooking,
  initiatePayment,
  verifyPayment,
  listAllPayments,
  processRefund,
  downloadInvoice,
} from '../controllers/paymentController.js';
import { requireAdminAuth } from '../middleware/authMiddleware.js';
import { optionalCustomerAuth, requireAdminOrStaff } from '../middleware/rbacMiddleware.js';

const router = Router();

router.get('/settings', getPaymentSettings);
router.put('/settings', requireAdminAuth, updatePaymentSettings);

router.post('/apply-coupon', previewCoupon);
router.get('/booking/:bookingId', optionalCustomerAuth, getPaymentSummaryForBooking);
router.post('/initiate', optionalCustomerAuth, initiatePayment);
router.post('/verify', verifyPayment);
router.get('/invoice/:bookingId', downloadInvoice);

router.get('/', requireAdminOrStaff(['Accountant', 'Manager']), listAllPayments);
router.post('/:id/refund', requireAdminOrStaff(['Accountant']), processRefund);

export default router;
