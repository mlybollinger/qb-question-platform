import prisma from '../lib/prisma';
import { QuestionType } from '@prisma/client';
import { HttpError } from '../lib/httpError';

const packetQuestionInclude = {
  include: {
    category: true,
    question: {
      include: {
        tossup: true,
        bonus: { include: { parts: { orderBy: { partNumber: 'asc' as const } } } },
        category: true,
        claim: true,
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
 * Moves a question to a slot (packet + question number), swapping with whatever is
 * there. Slots are per question type, so a tossup can only go to a tossup slot.
 *
 * Each packet keeps the categories the distribution gave it:
 * - within a packet any two slots can trade places, and their categories go with them;
 * - between packets, only slots of the same category can trade questions.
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

    const slot = await tx.packetQuestion.findFirst({
      where: { packetId, questionType: source.questionType, questionNumber },
    });
    if (!slot) throw new Error('There is no slot there. Re-packetize the set to create empty slots.');
    if (slot.id === source.id) return target.tournamentId;

    const samePacket = slot.packetId === source.packetId;
    if (!samePacket && (source.categoryId === null || slot.categoryId !== source.categoryId)) {
      throw new Error('Between packets, a question can only move to a slot of the same category');
    }

    await tx.packetQuestion.update({
      where: { id: slot.id },
      data: { questionId: source.questionId, categoryId: source.categoryId },
    });
    await tx.packetQuestion.update({
      where: { id: source.id },
      data: { questionId: slot.questionId, categoryId: slot.categoryId },
    });
    return target.tournamentId;
  });

  return getAll(tournamentId);
};

/**
 * Claims a tossup straight into an empty slot. The claim takes the slot's category and
 * the packet's set. Returns the filled slot.
 */
export const claimTossupSlot = (data: { authorId: number; packetId: number; questionNumber: number; answer: string }) =>
  prisma.$transaction(async (tx) => {
    const { authorId, packetId, questionNumber, answer } = data;
    const slot = await tx.packetQuestion.findFirst({
      where: { packetId, questionType: 'tossup', questionNumber },
      include: { packet: true },
    });
    if (!slot) throw new HttpError('There is no slot there. Re-packetize the set to create empty slots.', 404);
    if (slot.questionId !== null) throw new HttpError('That slot was just taken', 409);
    if (slot.categoryId === null) throw new HttpError('That slot has no category. Re-packetize the set to give it one.', 400);

    const question = await tx.question.create({
      data: {
        authorId,
        categoryId: slot.categoryId,
        tournamentId: slot.packet.tournamentId,
        questionType: 'tossup',
        status: 'claimed',
        claim: { create: { answer } },
      },
    });
    // Fills the slot only if it is still empty; otherwise the throw undoes the claim too.
    const { count } = await tx.packetQuestion.updateMany({
      where: { id: slot.id, questionId: null, categoryId: slot.categoryId },
      data: { questionId: question.id },
    });
    if (count === 0) throw new HttpError('That slot was just taken', 409);

    return tx.packetQuestion.findUniqueOrThrow({ where: { id: slot.id }, include: packetQuestionInclude.include });
  });

type Shortfall = {
  categoryId: number;
  categoryName: string;
  questionType: QuestionType;
  needed: number; // across the whole set
  assigned: number;
};

type Slot = {
  packetId: number;
  questionType: QuestionType;
  questionNumber: number;
  categoryId: number;
  questionId: number | null;
};

const shuffle = <T>(items: T[]): T[] => {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// Random order, but avoid running the same category back to back when possible.
const spreadByCategory = (categoryIds: number[]): number[] => {
  const remaining = shuffle(categoryIds);
  const ordered: number[] = [];
  while (remaining.length) {
    let idx = remaining.findIndex((id) => id !== ordered[ordered.length - 1]);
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
 * - First gives every slot a category: tossups and bonuses are numbered separately
 *   from 1, in a random order that avoids back-to-back slots of the same category.
 * - Then puts each category's questions into random slots of that category, across
 *   the whole set at once. Claims, written, edited and proofread are treated alike,
 *   except that claims are the first left out when there are more than fit.
 * - A slot without a question stays empty. Shortages are reported in `shortfalls`.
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
      where: { tournamentId },
      select: { id: true, categoryId: true, questionType: true, status: true },
    });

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

    const slots: Slot[] = packets.flatMap((packet) =>
      (['tossup', 'bonus'] as const).flatMap((questionType) =>
        spreadByCategory(
          [...constraints.values()].flatMap((c) => Array<number>(c[questionType]).fill(c.categoryId))
        ).map((categoryId, i) => ({
          packetId: packet.id,
          questionType,
          questionNumber: i + 1,
          categoryId,
          questionId: null,
        }))
      )
    );

    for (const constraint of constraints.values()) {
      for (const questionType of ['tossup', 'bonus'] as const) {
        const open = shuffle(
          slots.filter((s) => s.categoryId === constraint.categoryId && s.questionType === questionType)
        );
        if (!open.length) continue;

        const matching = shuffle(
          pool.filter((q) => q.categoryId === constraint.categoryId && q.questionType === questionType)
        );
        // Stable sort: still random within each of the two groups.
        matching.sort((a, b) => Number(a.status === 'claimed') - Number(b.status === 'claimed'));
        const used = matching.slice(0, open.length);
        used.forEach((q, i) => { open[i].questionId = q.id; });

        if (used.length < open.length) {
          shortfalls.push({
            categoryId: constraint.categoryId,
            categoryName: constraint.name,
            questionType,
            needed: open.length,
            assigned: used.length,
          });
        }
      }
    }

    if (slots.length) await tx.packetQuestion.createMany({ data: slots });
  }, { timeout: 30_000 });

  const packets = await getAll(tournamentId);

  return { packets, shortfalls };
};
