import { Request, Response } from 'express';
import * as userService from '../services/user.service';
import { Prisma } from '@prisma/client';
import { z } from 'zod';

export const getById = async (req: Request, res: Response) => {
  const user = await userService.getById(parseInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json(user);
};

const createUserSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required'),
  lastName: z.string().trim().min(1, 'Last name is required'),
  username: z.string().trim().min(3, 'Username must be at least 3 characters')
    .regex(/^[A-Za-z0-9_.-]+$/, 'Username can only use letters, numbers, and _ . -'),
  email: z.string().trim().email('Email is not valid').optional().or(z.literal('').transform(() => undefined)),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

// Only these fields can be changed on an existing account.
const updateUserSchema = createUserSchema.omit({ password: true }).partial();

export const create = async (req: Request, res: Response) => {
  const parsed = createUserSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  try {
    const user = await userService.create(parsed.data);
    res.status(201).json(user);
  } catch (err: any) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      const field = String((err.meta?.target as string[] | undefined)?.[0] ?? 'username');
      return res.status(409).json({ error: field === 'email' ? 'That email is already in use' : 'That username is taken' });
    }
    throw err;
  }
};

export const update = async (req: Request, res: Response) => {
  const parsed = updateUserSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  res.json(await userService.update(parseInt(req.params.id), parsed.data));
};

export const remove = async (req: Request, res: Response) => {
  try {
    await userService.remove(parseInt(req.params.id));
    res.status(204).send();
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
};
