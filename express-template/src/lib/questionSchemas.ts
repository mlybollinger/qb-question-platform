import { QuestionStatus, QuestionType } from '@prisma/client';
import { z } from 'zod';

// The only fields a request can write on a question. Anything else is dropped, including
// at nested levels, so a body can't reach other records through Prisma's nested writes.

const tossup = z.object({ questionText: z.string(), answer: z.string() });

const bonus = z.object({
  bonusLeadin: z.string().optional(),
  parts: z.array(z.object({ partNumber: z.number().int(), text: z.string(), answer: z.string() })),
});

const fields = {
  categoryId: z.number().int(),
  tournamentId: z.number().int(),
  questionType: z.nativeEnum(QuestionType),
  status: z.nativeEnum(QuestionStatus).optional(),
  rawText: z.string().optional(),
};

export const createQuestionSchema = z.object({
  ...fields,
  tossup: tossup.optional(),
  bonus: bonus.optional(),
});

export const updateQuestionSchema = z.object({
  ...fields,
  tossup: tossup.partial(),
  bonus: bonus.partial(),
  // The question's updatedDate as the sender last saw it. Required when saving text.
  expectedUpdatedDate: z.coerce.date(),
}).partial();
