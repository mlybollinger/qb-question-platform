import { asyncRouter } from '../lib/asyncRouter';
import * as packetController from '../controllers/packet.controller';
import {
  requireTournamentAccess,
  requireTournamentEditor,
  scopeToMemberTournaments,
  tournamentFromBody,
  tournamentFromBodyIfPresent,
  tournamentFromBodyPacket,
  tournamentFromPacketParam,
} from '../middleware/access.middleware';

const router = asyncRouter();

router.get('/', scopeToMemberTournaments, packetController.getAll);
router.post('/', requireTournamentEditor(tournamentFromBody), packetController.create);
// The move service also checks the question and target packet are in the same set.
router.post('/move', requireTournamentEditor(tournamentFromBodyPacket), packetController.move);
router.get('/:id', requireTournamentAccess(tournamentFromPacketParam), packetController.getById);
router.put('/:id', requireTournamentEditor(tournamentFromPacketParam, tournamentFromBodyIfPresent), packetController.update);
router.delete('/:id', requireTournamentEditor(tournamentFromPacketParam), packetController.remove);

export default router;
