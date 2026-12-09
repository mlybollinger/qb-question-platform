import prisma from './prisma';

/**
 * Set (tournament) access. A user can see and change a set only if they hold at least
 * one role on it (writer or editor). Roles aren't distinguished from each other yet.
 */

export const memberTournamentIds = async (userId: number): Promise<number[]> => {
  const rows = await prisma.tournamentRoleAssignment.findMany({
    where: { userId },
    select: { tournamentId: true },
    distinct: ['tournamentId'],
  });
  return rows.map((r) => r.tournamentId);
};

export const isMember = async (userId: number, tournamentId: number): Promise<boolean> =>
  (await prisma.tournamentRoleAssignment.count({ where: { userId, tournamentId } })) > 0;

export const questionTournamentId = async (questionId: number): Promise<number | null> =>
  (await prisma.question.findUnique({ where: { id: questionId }, select: { tournamentId: true } }))?.tournamentId ?? null;

export const packetTournamentId = async (packetId: number): Promise<number | null> =>
  (await prisma.packet.findUnique({ where: { id: packetId }, select: { tournamentId: true } }))?.tournamentId ?? null;
