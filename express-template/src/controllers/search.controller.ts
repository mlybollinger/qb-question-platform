import { Request, Response } from 'express';
import { z } from 'zod';
import * as searchService from '../services/search.service';

/** "a,b" → ['a', 'b']; an empty string is an empty list. */
const list = <T extends z.ZodTypeAny>(item: T) =>
  z.preprocess((v) => (typeof v === 'string' ? v.split(',').filter(Boolean) : v), z.array(item));

const id = z.coerce.number().int().positive();
const types = z.enum(['tossup', 'bonus']);
const statuses = z.enum(['written', 'edited', 'proofread']);

const searchSchema = z.object({
  q: z.string().trim().min(1, 'q is required').max(200),
  types: list(types).default([...types.options]),
  statuses: list(statuses).default([...statuses.options]),
  categoryIds: list(id).default([]),
  authorIds: list(id).default([]),
  answerOnly: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
});

export const search = async (req: Request, res: Response) => {
  const parsed = searchSchema.safeParse(req.query);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return res.status(400).json({ error: `${issue.path.join('.') || 'query'}: ${issue.message}` });
  }
  res.json(await searchService.search({ ...parsed.data, tournamentId: Number(req.params.id) }));
};
