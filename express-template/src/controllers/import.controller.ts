import { Response } from 'express';
import { z } from 'zod';
import * as importService from '../services/import.service';
import { AuthRequest } from '../middleware/auth.middleware';

const text = z.string().max(500_000, 'That is too much text for one import');
const previewSchema = z.object({ text });
const importSchema = z.object({
  questions: z.array(z.object({ text, categoryId: z.number().int() })).max(500, 'Import up to 500 questions at a time'),
});

export const preview = async (req: AuthRequest, res: Response) => {
  const parsed = previewSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  res.json(await importService.preview(parseInt(req.params.id), parsed.data.text));
};

export const create = async (req: AuthRequest, res: Response) => {
  const parsed = importSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const items = parsed.data.questions as { text: string; categoryId: number }[];
  res.json(await importService.importQuestions(parseInt(req.params.id), Number(req.userId), items));
};
