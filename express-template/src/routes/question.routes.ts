import { asyncRouter } from '../lib/asyncRouter';
import * as questionController from '../controllers/question.controller';
import {
  requireTournamentAccess,
  scopeToMemberTournaments,
  tournamentFromBody,
  tournamentFromBodyIfPresent,
  tournamentFromQuestionParam,
} from '../middleware/access.middleware';

const router = asyncRouter();

router.get('/', scopeToMemberTournaments, questionController.getAll);
router.post('/claim', requireTournamentAccess(tournamentFromBody), questionController.createClaim);
router.post('/', requireTournamentAccess(tournamentFromBody), questionController.create);
router.get('/:id', requireTournamentAccess(tournamentFromQuestionParam), questionController.getById);
// A body tournamentId (moving the question to another set) must also be one of the user's sets.
router.put('/:id', requireTournamentAccess(tournamentFromQuestionParam, tournamentFromBodyIfPresent), questionController.update);
router.delete('/:id', requireTournamentAccess(tournamentFromQuestionParam), questionController.remove);

export default router;
