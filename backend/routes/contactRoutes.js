import { Router } from 'express';
import {
  submitContactMessage,
  getAllContactMessages,
  getContactMessageById,
  deleteContactMessage,
} from '../controllers/contactController.js';
import { requireAdminAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.post('/', submitContactMessage);
router.get('/', requireAdminAuth, getAllContactMessages);
router.get('/:id', requireAdminAuth, getContactMessageById);
router.delete('/:id', requireAdminAuth, deleteContactMessage);

export default router;
