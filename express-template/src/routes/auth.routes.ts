import { asyncRouter } from '../lib/asyncRouter';
import * as authController from '../controllers/auth.controller';

const router = asyncRouter();

router.post('/login', authController.login);

export default router;
