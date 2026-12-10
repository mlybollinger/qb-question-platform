import { asyncRouter } from '../lib/asyncRouter';
import * as packetController from '../controllers/packet.controller';
import {
  requireTournamentAccess,
  scopeToMemberTournaments,
  tournamentFromBody,
  tournamentFromBodyIfPresent,
  tournamentFromBodyPacket,
  tournamentFromPacketParam,
} from '../middleware/access.middleware';

const router = asyncRouter();

router.get('/', scopeToMemberTournaments, packetController.getAll);
router.post('/', requireTournamentAccess(tournamentFromBody), packetController.create);
// The move service also checks the question and target packet are in the same set.
router.post('/move', requireTournamentAccess(tournamentFromBodyPacket), packetController.move);
router.get('/:id', requireTournamentAccess(tournamentFromPacketParam), packetController.getById);
router.put('/:id', requireTournamentAccess(tournamentFromPacketParam, tournamentFromBodyIfPresent), packetController.update);
router.delete('/:id', requireTournamentAccess(tournamentFromPacketParam), packetController.remove);

export default router;
