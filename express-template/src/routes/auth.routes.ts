import { asyncRouter } from '../lib/asyncRouter';
import * as authController from '../controllers/auth.controller';
import { loginLimiter } from '../middleware/rateLimit.middleware';

const router = asyncRouter();

router.post('/login', loginLimiter, authController.login);

export default router;
