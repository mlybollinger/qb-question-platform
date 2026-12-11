import { Request, Response } from 'express';
import { z } from 'zod';
import prisma from '../lib/prisma';
import { AuthRequest } from '../middleware/auth.middleware';

const include = { author: { select: { id: true, username: true, firstName: true, lastName: true } } } as const;

const schema = z.object({
  body: z.string().trim().min(1, 'Write a comment first').max(5000, 'Comments are limited to 5000 characters'),
});

/** A question's comments, oldest first. */
export const getAll = async (req: Request, res: Response) => {
  res.json(await prisma.comment.findMany({
    where: { questionId: parseInt(req.params.id) },
    include,
    orderBy: { id: 'asc' },
  }));
};

// Creating a comment leaves the question's updatedDate alone, so it can't make an open editor stale.
export const create = async (req: AuthRequest, res: Response) => {
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const comment = await prisma.comment.create({
    data: { questionId: parseInt(req.params.id), authorId: Number(req.userId), body: parsed.data.body },
    include,
  });
  res.status(201).json(comment);
};
