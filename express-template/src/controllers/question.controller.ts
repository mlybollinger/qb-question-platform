import { Request, Response } from 'express';
import { AuthRequest } from '../middleware/auth.middleware';
import * as questionService from '../services/question.service';
import { createQuestionSchema, updateQuestionSchema } from '../lib/questionSchemas';
import { ZodError } from 'zod';
import { HttpError } from '../lib/httpError';
import { QuestionType, QuestionStatus } from '@prisma/client';

const invalidBody = (res: Response, err: ZodError) => {
  const issue = err.issues[0];
  return res.status(400).json({ error: `${issue.path.join('.') || 'body'}: ${issue.message}` });
};

export const getAll = async (req: AuthRequest, res: Response) => {
  const { authorId, questionType, status } = req.query;
  const questions = await questionService.getAll({
    tournamentId: { in: req.tournamentScope ?? [] },
    authorId: authorId ? parseInt(authorId as string) : undefined,
    questionType: questionType as QuestionType | undefined,
    status: status as QuestionStatus | undefined,
  });
  res.json(questions);
};

export const getById = async (req: Request, res: Response) => {
  const question = await questionService.getById(parseInt(req.params.id));
  if (!question) return res.status(404).json({ error: 'Question not found' });
  res.json(question);
};

export const create = async (req: AuthRequest, res: Response) => {
  const parsed = createQuestionSchema.safeParse(req.body ?? {});
  if (!parsed.success) return invalidBody(res, parsed.error);
  try {
    const data = parsed.data as Parameters<typeof questionService.create>[0];
    const question = await questionService.create({ ...data, authorId: Number(req.userId) });
    res.status(201).json(question);
  } catch (err: any) {
    if (err instanceof questionService.ValidationError) {
      return res.status(400).json({ errors: err.errors });
    }
    res.status(400).json({ error: err.message });
  }
};

export const update = async (req: Request, res: Response) => {
  const parsed = updateQuestionSchema.safeParse(req.body ?? {});
  if (!parsed.success) return invalidBody(res, parsed.error);
  try {
    const data = parsed.data as Parameters<typeof questionService.update>[1];
    const question = await questionService.update(parseInt(req.params.id), data);
    res.json(question);
  } catch (err: any) {
    if (err instanceof HttpError) throw err;
    if (err instanceof questionService.ValidationError) {
      return res.status(400).json({ errors: err.errors });
    }
    res.status(400).json({ error: err.message });
  }
};

export const remove = async (req: Request, res: Response) => {
  try {
    await questionService.remove(parseInt(req.params.id));
    res.status(204).send();
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
};

export const createClaim = async (req: AuthRequest, res: Response) => {
  try {
    const claim = await questionService.createClaim(Number(req.userId), req.body.categoryId, req.body.tournamentId, req.body.questionType, req.body.answer)
    res.status(201).json(claim);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
}
