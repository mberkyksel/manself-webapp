import { Router } from 'express';
import { getDailyLogs, saveDailyLog } from '../controllers/dailyLog.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';

const router = Router();

router.use(requireAuth);

router.get('/', getDailyLogs);
router.put('/:dateKey', saveDailyLog);

export default router;
