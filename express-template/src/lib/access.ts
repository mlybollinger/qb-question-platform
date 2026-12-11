import prisma from './prisma';

/**
 * Set (tournament) access. Any role (writer or editor) lets a user read the set, claim
 * and write. Managing the set takes the editor role; see lib/permissions for questions.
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

export const isEditor = async (userId: number, tournamentId: number): Promise<boolean> =>
  (await prisma.tournamentRoleAssignment.count({ where: { userId, tournamentId, roleName: 'editor' } })) > 0;

export const questionTournamentId = async (questionId: number): Promise<number | null> =>
  (await prisma.question.findUnique({ where: { id: questionId }, select: { tournamentId: true } }))?.tournamentId ?? null;

export const packetTournamentId = async (packetId: number): Promise<number | null> =>
  (await prisma.packet.findUnique({ where: { id: packetId }, select: { tournamentId: true } }))?.tournamentId ?? null;
