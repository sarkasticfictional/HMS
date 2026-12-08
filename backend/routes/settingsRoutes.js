import { Router } from 'express';
import { getHotelSettings, updateHotelSettings } from '../controllers/settingsController.js';
import { requireAdminAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.get('/', getHotelSettings);
router.put('/', requireAdminAuth, updateHotelSettings);

export default router;
