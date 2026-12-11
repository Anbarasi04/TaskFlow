// routes/chatRoutes.js
import express from 'express';
import { protect } from '../middleware/auth.js';   // your JWT middleware
import { upload } from '../middleware/upload.js';
import { uploadFiles, getMessages } from '../controllers/chatController.js';

const router = express.Router();
router.get('/:projectId/messages', protect, getMessages);
router.post('/:projectId/upload', protect, upload.array('files', 5), uploadFiles);
export default router;