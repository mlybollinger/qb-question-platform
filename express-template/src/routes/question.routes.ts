import { asyncRouter } from '../lib/asyncRouter';
import * as questionController from '../controllers/question.controller';
import {
  requireEditorToSetStatus,
  requireQuestionDelete,
  requireQuestionEdit,
  requireTournamentAccess,
  scopeToMemberTournaments,
  tournamentFromBody,
  tournamentFromBodyIfPresent,
  tournamentFromQuestionParam,
} from '../middleware/access.middleware';

const router = asyncRouter();

router.get('/', scopeToMemberTournaments, questionController.getAll);
router.post('/claim', requireTournamentAccess(tournamentFromBody), questionController.createClaim);
router.post('/', requireTournamentAccess(tournamentFromBody), requireEditorToSetStatus, questionController.create);
router.get('/:id', requireTournamentAccess(tournamentFromQuestionParam), questionController.getById);
// A body tournamentId (moving the question to another set) must also be one of the user's sets.
router.put('/:id', requireTournamentAccess(tournamentFromQuestionParam, tournamentFromBodyIfPresent), requireQuestionEdit, questionController.update);
router.delete('/:id', requireTournamentAccess(tournamentFromQuestionParam), requireQuestionDelete, questionController.remove);

export default router;
