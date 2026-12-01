import { Request, Response } from 'express';
import { AuthRequest } from '../middleware/auth.middleware';
import * as questionService from '../services/question.service';
import { QuestionType, QuestionStatus } from '@prisma/client';

export const getAll = async (req: Request, res: Response) => {
  const { tournamentId, authorId, questionType, status } = req.query;
  const questions = await questionService.getAll({
    tournamentId: tournamentId ? parseInt(tournamentId as string) : undefined,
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
  try {
    const question = await questionService.create({ ...req.body, authorId: Number(req.userId) });
    res.status(201).json(question);
  } catch (err: any) {
    if (err instanceof questionService.ValidationError) {
      return res.status(400).json({ errors: err.errors });
    }
    res.status(400).json({ error: err.message });
  }
};

export const update = async (req: Request, res: Response) => {
  try {
    const { authorId: _ignored, ...data } = req.body;
    const question = await questionService.update(parseInt(req.params.id), data);
    res.json(question);
  } catch (err: any) {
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
