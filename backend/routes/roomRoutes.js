import { Router } from 'express';
import {
  getAllRooms,
  getRoomById,
  checkRoomAvailability,
  createRoom,
  updateRoom,
  deleteRoom,
} from '../controllers/roomController.js';
import { requireAdminOrStaff } from '../middleware/rbacMiddleware.js';

const router = Router();

router.get('/', getAllRooms);
router.get('/:id/availability', checkRoomAvailability);
router.get('/:id', getRoomById);
router.post('/', requireAdminOrStaff(['Manager']), createRoom);
router.put('/:id', requireAdminOrStaff(['Manager']), updateRoom);
router.delete('/:id', requireAdminOrStaff(['Manager']), deleteRoom);

export default router;
