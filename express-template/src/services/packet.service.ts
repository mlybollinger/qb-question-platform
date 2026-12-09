import prisma from '../lib/prisma';
import { QuestionType } from '@prisma/client';

const packetQuestionInclude = {
  include: {
    question: {
      include: {
        tossup: true,
        bonus: { include: { parts: { orderBy: { partNumber: 'asc' as const } } } },
        category: true,
        author: { select: { id: true, username: true } },
      },
    },
  },
  orderBy: [{ questionType: 'asc' as const }, { questionNumber: 'asc' as const }],
};

export const getAll = (tournamentId?: number | { in: number[] }) =>
  prisma.packet.findMany({
    where: tournamentId !== undefined ? { tournamentId } : undefined,
    include: { packetQuestions: packetQuestionInclude },
    orderBy: { packetNumber: 'asc' },
  });

export const getById = (id: number) =>
  prisma.packet.findUnique({
    where: { id },
    include: {
      packetQuestions: {
        include: { question: { include: { tossup: true, bonus: true, author: { select: { id: true, username: true } }, category: true } } },
        orderBy: { questionNumber: 'asc' },
      },
    },
  });

export const create = (data: { packetNumber: number; tournamentId: number }) =>
  prisma.packet.create({ data });

export const update = (id: number, data: { packetNumber?: number }) =>
  prisma.packet.update({ where: { id }, data });

export const remove = (id: number) => prisma.packet.delete({ where: { id } });

/**
 * Moves a question to a slot (packet + question number). If another question is
 * already in that slot, the two swap places. Slots are per question type, so a
 * tossup can only go to a tossup slot.
 * Returns the tournament's packets after the change.
 */
export const moveQuestion = async (data: { questionId: number; packetId: number; questionNumber: number }) => {
  const { questionId, packetId, questionNumber } = data;
  if (![questionId, packetId, questionNumber].every((n) => Number.isInteger(n)) || questionNumber < 1) {
    throw new Error('questionId, packetId and questionNumber (>= 1) are required integers');
  }

  const tournamentId = await prisma.$transaction(async (tx) => {
    const source = await tx.packetQuestion.findFirst({
      where: { questionId },
      include: { packet: true },
    });
    if (!source) throw new Error('That question is not in a packet');

    const target = await tx.packet.findUniqueOrThrow({ where: { id: packetId } });
    if (target.tournamentId !== source.packet.tournamentId) {
      throw new Error('Questions can only be moved between packets of the same tournament');
    }

    const occupant = await tx.packetQuestion.findFirst({
      where: { packetId, questionType: source.questionType, questionNumber, id: { not: source.id } },
    });

    if (occupant?.questionId) {
      // Swap: the occupant takes the source's old slot.
      await tx.packetQuestion.update({
        where: { id: occupant.id },
        data: { packetId: source.packetId, questionNumber: source.questionNumber },
      });
    } else if (occupant) {
      // Leftover slot whose question was deleted; it no longer holds anything.
      await tx.packetQuestion.delete({ where: { id: occupant.id } });
    }

    await tx.packetQuestion.update({ where: { id: source.id }, data: { packetId, questionNumber } });
    return target.tournamentId;
  });

  return getAll(tournamentId);
};

type Shortfall = {
  categoryId: number;
  categoryName: string;
  questionType: QuestionType;
  needed: number; // across the whole set
  assigned: number;
};

type PoolQuestion = { id: number; categoryId: number; questionType: QuestionType };

const STATUS_RANK: Record<string, number> = { proofread: 0, edited: 1, written: 2 };

const shuffle = <T>(items: T[]): T[] => {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// Random order, but avoid running the same category back to back when possible.
const spreadByCategory = (questions: PoolQuestion[]): PoolQuestion[] => {
  const remaining = shuffle(questions);
  const ordered: PoolQuestion[] = [];
  while (remaining.length) {
    const prev = ordered[ordered.length - 1];
    let idx = remaining.findIndex((q) => q.categoryId !== prev?.categoryId);
    if (idx === -1) idx = 0;
    ordered.push(remaining.splice(idx, 1)[0]);
  }
  return ordered;
};

/**
 * Randomly packetizes a whole tournament, following the per-packet distribution
 * in TournamentCategory (numTossups / numBonuses per category).
 *
 * - Uses tournament.numberOfPackets, creating packets 1..N if they don't exist.
 * - Replaces every existing packet assignment in the tournament.
 * - Only uses written/edited/proofread questions (claims have no content yet).
 *   When a category has more questions than slots, more-finished questions are
 *   picked first (proofread > edited > written); the choice is random within a tier.
 * - When a category runs short, the gaps go to the packets that are emptiest so
 *   far (random tiebreak), so shortages are spread out rather than piling up in
 *   the last packets. Gaps are reported in `shortfalls`.
 * - Within each packet, tossups and bonuses are numbered separately from 1, in a
 *   random order that avoids back-to-back questions from the same category.
 */
export const packetizeTournament = async (tournamentId: number) => {
  const shortfalls: Shortfall[] = [];

  await prisma.$transaction(async (tx) => {
    const tournament = await tx.tournament.findUniqueOrThrow({
      where: { id: tournamentId },
      include: {
        tournamentCategories: { include: { category: true }, orderBy: { displayOrder: 'asc' } },
        packets: true,
      },
    });
    const numPackets = tournament.numberOfPackets ?? 0;
    if (numPackets <= 0) throw new Error('Set the number of packets for this tournament before packetizing');

    const existingNumbers = new Set(tournament.packets.map((p) => p.packetNumber));
    const missing = Array.from({ length: numPackets }, (_, i) => i + 1).filter((n) => !existingNumbers.has(n));
    if (missing.length) {
      await tx.packet.createMany({ data: missing.map((packetNumber) => ({ tournamentId, packetNumber })) });
    }
    const packets = await tx.packet.findMany({
      where: { tournamentId, packetNumber: { gte: 1, lte: numPackets } },
      orderBy: { packetNumber: 'asc' },
    });

    await tx.packetQuestion.deleteMany({ where: { packet: { tournamentId } } });

    const pool = await tx.question.findMany({
      where: { tournamentId, status: { in: ['written', 'edited', 'proofread'] } },
      select: { id: true, categoryId: true, questionType: true, status: true },
    });

    const assigned = new Map<number, Record<QuestionType, PoolQuestion[]>>(
      packets.map((p) => [p.id, { tossup: [], bonus: [] }])
    );
    const packetSize = (packetId: number) => {
      const a = assigned.get(packetId)!;
      return a.tossup.length + a.bonus.length;
    };

    // A category can have more than one TournamentCategory row (e.g. listed both as a
    // group and as a leaf); merge them so its questions are only dealt once.
    const constraints = new Map<number, { categoryId: number; name: string; tossup: number; bonus: number }>();
    for (const tc of tournament.tournamentCategories) {
      if (tc.categoryId === null) continue;
      const c = constraints.get(tc.categoryId) ?? { categoryId: tc.categoryId, name: tc.category?.name ?? '', tossup: 0, bonus: 0 };
      c.tossup = Math.max(c.tossup, tc.numTossups ?? 0);
      c.bonus = Math.max(c.bonus, tc.numBonuses ?? 0);
      constraints.set(tc.categoryId, c);
    }

    for (const constraint of constraints.values()) {
      for (const questionType of ['tossup', 'bonus'] as const) {
        const perPacket = constraint[questionType];
        if (perPacket <= 0) continue;

        const candidates = shuffle(
          pool.filter((q) => q.categoryId === constraint.categoryId && q.questionType === questionType)
        ).sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status]);

        // Deal one question per packet per round, emptiest packets first.
        let next = 0;
        for (let round = 0; round < perPacket && next < candidates.length; round++) {
          const order = shuffle(packets).sort((a, b) => packetSize(a.id) - packetSize(b.id));
          for (const packet of order) {
            if (next >= candidates.length) break;
            assigned.get(packet.id)![questionType].push(candidates[next++]);
          }
        }

        const needed = perPacket * packets.length;
        if (next < needed) {
          shortfalls.push({
            categoryId: constraint.categoryId,
            categoryName: constraint.name,
            questionType,
            needed,
            assigned: next,
          });
        }
      }
    }

    const rows = packets.flatMap((packet) =>
      (['tossup', 'bonus'] as const).flatMap((questionType) =>
        spreadByCategory(assigned.get(packet.id)![questionType]).map((q, i) => ({
          packetId: packet.id,
          questionId: q.id,
          questionType,
          questionNumber: i + 1,
        }))
      )
    );
    if (rows.length) await tx.packetQuestion.createMany({ data: rows });
  }, { timeout: 30_000 });

  const packets = await getAll(tournamentId);

  return { packets, shortfalls };
};
