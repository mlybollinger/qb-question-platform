import prisma from '../lib/prisma';
import { QuestionType, QuestionStatus } from '@prisma/client';
import { validateTossupFields, validateBonusFields, ValidationErrors } from '../lib/questionValidation';
import { parseTossup, parseBonus } from '../lib/questionParser';
import { HttpError } from '../lib/httpError';

export class ValidationError extends Error {
  constructor(public errors: ValidationErrors) {
    super('Validation failed');
    this.name = 'ValidationError';
  }
}

const questionInclude = {
  tossup: true,
  bonus: { include: { parts: true } },
  author: { select: { id: true, username: true } },
  category: true,
  claim: true,
  _count: { select: { comments: true } },
} as const;

function runValidation(body: { tossup?: any; bonus?: any }): ValidationErrors {
  if (body.tossup) {
    const { questionText, answer } = body.tossup;
    if (questionText !== undefined || answer !== undefined) {
      return validateTossupFields({ questionText: questionText ?? '', answer: answer ?? '' });
    }
  }
  if (body.bonus) {
    const { parts } = body.bonus;
    if (Array.isArray(parts) && parts.some((p: any) => p.answer !== undefined)) {
      return validateBonusFields({ parts: parts.map((p: any) => ({ answer: p.answer ?? '' })) });
    }
  }
  return {};
}

export const getAll = (filters?: { tournamentId?: number | { in: number[] }; authorId?: number; questionType?: QuestionType; status?: QuestionStatus }) =>
  prisma.question.findMany({
    where: filters,
    include: questionInclude,
  });

export const getById = (id: number) =>
  prisma.question.findUnique({
    where: { id },
    include: questionInclude,
  });

export const createClaim = async (authorId: number, 
  categoryId: number, 
  tournamentId: number, 
  questionType: QuestionType, 
  answer: string
) => {
  return prisma.question.create({
    data: {
      authorId,
      categoryId,
      tournamentId,
      questionType,
      claim: {
        create: { answer }
      },
      status: "claimed"
    }
  })
}

export const create = async (data: {
  rawText?: string;
  authorId: number;
  categoryId: number;
  questionType: QuestionType;
  tournamentId: number;
  status?: QuestionStatus;
  tossup?: { questionText: string; answer: string };
  bonus?: {
    bonusLeadin?: string;
    parts: { partNumber: number; text: string; answer: string }[];
  };
}) => {
  const { rawText, tossup: incomingTossup, bonus: incomingBonus, ...rest } = data;
  let tossup = incomingTossup;
  let bonus = incomingBonus;

  if (rawText) {
    if (rest.questionType === 'tossup') {
      const parsed = parseTossup(rawText);
      if (!parsed) throw new Error('Failed to parse tossup: expected "...question text...\nANSWER: ...answer..."');
      tossup = parsed;
    } else if (rest.questionType === 'bonus') {
      const parsed = parseBonus(rawText);
      if (!parsed) throw new Error('Failed to parse bonus: expected "leadin\\n[10e/m/h] text\\nANSWER: answer" × 3');
      bonus = parsed;
    } else {
      throw new Error(rest.questionType ? 'questionType must be "tossup" or "bonus"' : 'questionType is required when rawText is provided');
    }
  }
  // Text from the editor (rawText) is checked against the same rules as structured fields.
  const errors = runValidation({ tossup, bonus });
  if (Object.keys(errors).length > 0) throw new ValidationError(errors);

  return prisma.question.create({
    data: {
      ...rest,
      tossup: tossup ? { create: tossup } : undefined,
      bonus: bonus ? {
        create: {
          bonusLeadin: bonus.bonusLeadin,
          parts: { create: bonus.parts },
        },
      } : undefined,
    },
    include: questionInclude,
  });
};

export const update = async (
  id: number,
  data: {
    rawText?: string;
    questionType?: QuestionType | string;
    categoryId?: number;
    status?: QuestionStatus;
    expectedUpdatedDate?: Date;
    tossup?: { questionText?: string; answer?: string };
    bonus?: {
      bonusLeadin?: string;
      parts?: { partNumber: number; text: string; answer: string }[];
    };
  }
) => {
  const { rawText, questionType, expectedUpdatedDate, tossup: incomingTossup, bonus: incomingBonus, ...rest } = data;
  let tossup = incomingTossup;
  let bonus = incomingBonus;

  if (rawText) {
    if (questionType === 'tossup') {
      const parsed = parseTossup(rawText);
      if (!parsed) throw new Error('Failed to parse tossup: expected "...question text...\nANSWER: ...answer..."');
      tossup = parsed;
    } else if (questionType === 'bonus') {
      const parsed = parseBonus(rawText);
      if (!parsed) throw new Error('Failed to parse bonus: expected "leadin\\n[10e/m/h] text\\nANSWER: answer" × 3');
      bonus = parsed;
    } else {
      throw new Error(questionType ? 'questionType must be "tossup" or "bonus"' : 'questionType is required when rawText is provided');
    }
  }
  // Text from the editor (rawText) is checked against the same rules as structured fields.
  const errors = runValidation({ tossup, bonus });
  if (Object.keys(errors).length > 0) throw new ValidationError(errors);

  const addsContent = Boolean(tossup || bonus);
  if (addsContent && !expectedUpdatedDate) {
    throw new HttpError('expectedUpdatedDate is required when saving question text', 400);
  }

  return prisma.$transaction(async (tx) => {
    // Bumping updatedDate first locks the row, so of two saves made from the same
    // version only one matches; the other is refused instead of overwriting it.
    const { count } = await tx.question.updateMany({
      where: { id, updatedDate: expectedUpdatedDate },
      data: { updatedDate: new Date() },
    });
    if (count === 0) {
      // Throws Prisma's "not found" (a 404) if the question is gone.
      await tx.question.findUniqueOrThrow({ where: { id }, select: { id: true } });
      throw new HttpError('Someone else saved this question since you opened it', 409);
    }

    // A claimed question has no tossup/bonus row yet, so writing it for the first
    // time must create that row (upsert) and move it out of the "claimed" status.
    const existing = await tx.question.findUniqueOrThrow({ where: { id }, select: { status: true } });
    if (existing.status === 'claimed' && addsContent && (rest.status === undefined || rest.status === 'claimed')) {
      rest.status = 'written';
    }

    const question = await tx.question.update({
      where: { id },
      data: {
        ...rest,
        tossup: tossup ? {
          upsert: {
            create: tossup as { questionText: string; answer: string },
            update: tossup,
          },
        } : undefined,
        bonus: bonus ? {
          upsert: {
            create: {
              bonusLeadin: bonus.bonusLeadin,
              parts: bonus.parts ? { create: bonus.parts } : undefined,
            },
            update: {
              bonusLeadin: bonus.bonusLeadin,
              parts: bonus.parts ? {
                deleteMany: {},
                create: bonus.parts,
              } : undefined,
            },
          },
        } : undefined,
      },
      include: questionInclude,
    });

    // A packet slot holds only its own category, from its own set. A question that no
    // longer matches leaves the slot empty.
    const misplaced = {
      questionId: id,
      OR: [
        { categoryId: { not: question.categoryId } },
        { packet: { tournamentId: { not: question.tournamentId } } },
      ],
    };
    const slot = await tx.packetQuestion.findFirst({ where: misplaced, select: { packet: true } });
    if (slot) await tx.packetQuestion.updateMany({ where: misplaced, data: { questionId: null } });
    return { ...question, removedFromPacket: slot?.packet.packetNumber };
  });
};

export const remove = (id: number) => prisma.question.delete({ where: { id } });
