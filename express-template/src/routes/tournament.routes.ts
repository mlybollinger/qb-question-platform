import { asyncRouter } from '../lib/asyncRouter';
import * as tournamentController from '../controllers/tournament.controller';
import * as searchController from '../controllers/search.controller';
import { requireTournamentAccess, tournamentFromParam } from '../middleware/access.middleware';

const router = asyncRouter();

// Lists only the user's sets; creating a set makes the creator an editor of it.
router.get('/', tournamentController.getAll);
router.post('/', tournamentController.create);

// Everything under /:id requires a role on that set.
const member = requireTournamentAccess(tournamentFromParam);
router.get('/:id', member, tournamentController.getById);
router.get('/:id/questionCounts', member, tournamentController.getQuestionCounts);
router.put('/:id', member, tournamentController.update);
router.put('/:id/distribution', member, tournamentController.updateDistribution);
router.post('/:id/packetize', member, tournamentController.packetize);
router.get('/:id/availableCategories', member, tournamentController.getAvailableCategories);
router.delete('/:id/categories/:categoryId', member, tournamentController.removeCategory);
router.delete('/:id', member, tournamentController.remove);
router.get('/:id/categoryTree', member, tournamentController.getCategoryTree);
router.get('/:id/categories', member, tournamentController.getCategories);
router.get('/:id/search', member, searchController.search);
router.get('/:id/distro', member, tournamentController.getDistro);
router.get('/:id/members', member, tournamentController.getMembers);
router.post('/:id/members', member, tournamentController.addMember);
router.delete('/:id/members/:userId', member, tournamentController.removeMember);
export default router;
