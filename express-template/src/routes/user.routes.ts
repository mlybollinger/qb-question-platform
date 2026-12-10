import { asyncRouter } from '../lib/asyncRouter';
import * as userController from '../controllers/user.controller';
import { Response, NextFunction } from 'express';
import { requireAuth, AuthRequest } from '../middleware/auth.middleware';

// Users can only change or delete their own account.
const requireSelf = (req: AuthRequest, res: Response, next: NextFunction) =>
  Number(req.params.id) === Number(req.userId) ? next() : res.status(403).json({ error: 'You can only change your own account' });

const router = asyncRouter();

router.post('/', userController.create);
router.get('/', requireAuth, userController.getAll);
router.get('/:id', requireAuth, userController.getById);
router.put('/:id', requireAuth, requireSelf, userController.update);
router.delete('/:id', requireAuth, requireSelf, userController.remove);

export default router;
