import { asyncRouter } from '../lib/asyncRouter';
import * as userController from '../controllers/user.controller';
import { signupLimiter } from '../middleware/rateLimit.middleware';
import { Response, NextFunction } from 'express';
import { requireAuth, AuthRequest } from '../middleware/auth.middleware';

// Users can only read, change or delete their own account.
const requireSelf = (req: AuthRequest, res: Response, next: NextFunction) =>
  Number(req.params.id) === Number(req.userId) ? next() : res.status(403).json({ error: 'You can only access your own account' });

const router = asyncRouter();

router.post('/', signupLimiter, userController.create);
router.get('/:id', requireAuth, requireSelf, userController.getById);
router.put('/:id', requireAuth, requireSelf, userController.update);
router.delete('/:id', requireAuth, requireSelf, userController.remove);

export default router;
