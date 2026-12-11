import { asyncRouter } from '../lib/asyncRouter';
import * as tournamentController from '../controllers/tournament.controller';
import * as searchController from '../controllers/search.controller';
import * as importController from '../controllers/import.controller';
import { requireTournamentAccess, requireTournamentEditor, tournamentFromParam } from '../middleware/access.middleware';

const router = asyncRouter();

// Lists only the user's sets; creating a set makes the creator an editor of it.
router.get('/', tournamentController.getAll);
router.post('/', tournamentController.create);

// Everything under /:id requires a role on that set; managing the set requires the editor role.
const member = requireTournamentAccess(tournamentFromParam);
const editor = requireTournamentEditor(tournamentFromParam);
router.get('/:id', member, tournamentController.getById);
router.get('/:id/questionCounts', member, tournamentController.getQuestionCounts);
router.put('/:id', editor, tournamentController.update);
router.put('/:id/distribution', editor, tournamentController.updateDistribution);
router.post('/:id/packetize', editor, tournamentController.packetize);
router.get('/:id/availableCategories', member, tournamentController.getAvailableCategories);
router.delete('/:id/categories/:categoryId', editor, tournamentController.removeCategory);
router.delete('/:id', editor, tournamentController.remove);
router.get('/:id/categoryTree', member, tournamentController.getCategoryTree);
router.get('/:id/categories', member, tournamentController.getCategories);
router.get('/:id/search', member, searchController.search);
router.get('/:id/export', member, tournamentController.exportPackets);
router.post('/:id/import/preview', member, importController.preview);
router.post('/:id/import', member, importController.create);
router.get('/:id/distro', member, tournamentController.getDistro);
router.get('/:id/members', member, tournamentController.getMembers);
router.post('/:id/members', editor, tournamentController.addMember);
router.delete('/:id/members/:userId', editor, tournamentController.removeMember);
export default router;
