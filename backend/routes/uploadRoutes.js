import { Router } from 'express';
import { uploadMiddleware, handleImageUpload } from '../controllers/uploadController.js';
import { requireAdminOrStaff } from '../middleware/rbacMiddleware.js';

const router = Router();

router.post('/', requireAdminOrStaff(['Manager']), uploadMiddleware.single('image'), handleImageUpload);

export default router;
