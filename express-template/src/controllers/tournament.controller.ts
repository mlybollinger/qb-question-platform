import { Request, Response } from 'express';
import * as tournamentService from '../services/tournament.service';
import * as packetService from '../services/packet.service';
import * as exportService from '../services/export.service';
import { AuthRequest } from '../middleware/auth.middleware';
import { Prisma, TournamentRole } from '@prisma/client';
import { z } from 'zod';

export const getAll = async (req: AuthRequest, res: Response) => {
  const tournaments = await tournamentService.getAllForUser(Number(req.userId));
  res.json(tournaments);
};

export const getById = async (req: Request, res: Response) => {
  const tournament = await tournamentService.getById(parseInt(req.params.id));
  if (!tournament) return res.status(404).json({ error: 'Tournament not found' });
  res.json(tournament);
};

// Only these fields can be set when creating a set. A date-only dueDate ("2027-03-01") is accepted.
const createTournamentSchema = z.object({
  name: z.string().trim().min(1, 'name is required'),
  dueDate: z.coerce.date().optional(),
  numberOfPackets: z.number().int().min(1).optional(),
  questionsPerPacket: z.number().int().min(1).optional(),
  metadata: z.record(z.unknown()).optional(),
});

export const create = async (req: AuthRequest, res: Response) => {
  const parsed = createTournamentSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return res.status(400).json({ error: `${issue.path.join('.') || 'body'}: ${issue.message}` });
  }
  try {
    const { metadata, ...fields } = parsed.data;
    const tournament = await tournamentService.create(
      { ...fields, metadata: metadata as Prisma.InputJsonValue | undefined },
      Number(req.userId)
    );
    res.status(201).json(tournament);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
};

// Set Admin sends 0 for a set with no packet count yet.
const updateTournamentSchema = z.object({
  name: z.string().trim().min(1, 'name is required'),
  dueDate: z.union([z.null(), z.coerce.date()]),
  numberOfPackets: z.number().int().min(0).nullable(),
  questionsPerPacket: z.number().int().min(0).nullable(),
  metadata: z.record(z.unknown()),
}).partial();

export const getQuestionCounts = async (req: Request, res: Response) => {
  try {
    const progress = await tournamentService.getQuestionCounts(parseInt(req.params.id));
    res.json(progress);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
}

export const update = async (req: Request, res: Response) => {
  try {
    const parsed = updateTournamentSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return res.status(400).json({ error: `${issue.path.join('.') || 'body'}: ${issue.message}` });
    }
    const { metadata, ...fields } = parsed.data;
    const tournament = await tournamentService.update(parseInt(req.params.id), {
      ...fields,
      metadata: metadata as Prisma.InputJsonValue | undefined,
    });
    res.json(tournament);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
};

export const updateDistribution = async (req: Request, res: Response) => {
  try {
    const entries = req.body;
    const valid = Array.isArray(entries) && entries.every((e) =>
      Number.isInteger(e.categoryId) && Number.isInteger(e.numTossups) && e.numTossups >= 0 &&
      Number.isInteger(e.numBonuses) && e.numBonuses >= 0
    );
    if (!valid) return res.status(400).json({ error: 'Expected an array of { categoryId, numTossups, numBonuses } with non-negative integers' });
    await tournamentService.updateDistribution(parseInt(req.params.id), entries);
    res.status(204).send();
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
};

export const removeCategory = async (req: Request, res: Response) => {
  try {
    await tournamentService.removeCategory(parseInt(req.params.id), parseInt(req.params.categoryId));
    res.status(204).send();
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
};

export const getAvailableCategories = async (req: Request, res: Response) => {
  try {
    res.json(await tournamentService.getAvailableCategories(parseInt(req.params.id)));
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
};

export const remove = async (req: Request, res: Response) => {
  try {
    await tournamentService.remove(parseInt(req.params.id));
    res.status(204).send();
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
};

export const getCategoryTree = async (req: Request, res: Response) => {
  try {
    const tree = await tournamentService.assembleQuestionTree(parseInt(req.params.id));
    res.json(tree);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
}

export const getCategories = async (req: Request, res: Response) => {
  try {
    const categories = await tournamentService.getCategories(parseInt(req.params.id));
    res.json(categories);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
}

export const getDistro = async (req: Request, res: Response) => {
  try {
    const distro = await tournamentService.getDistro(parseInt(req.params.id));
    res.json(distro);
  } catch (err: any) {
    res.status(400).json({ error: err.message })
  }
  
}

export const packetize = async (req: Request, res: Response) => {
  try {
    res.json(await packetService.packetizeTournament(parseInt(req.params.id)));
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
};

export const exportPackets = async (req: Request, res: Response) => {
  const zip = await exportService.exportPackets(parseInt(req.params.id));
  res.attachment('packets.zip').send(zip);
};

const ROLES = Object.values(TournamentRole);

export const getMembers = async (req: Request, res: Response) => {
  res.json(await tournamentService.getMembers(parseInt(req.params.id)));
};

export const addMember = async (req: Request, res: Response) => {
  const { username, role } = req.body ?? {};
  if (typeof username !== 'string' || !username.trim()) {
    return res.status(400).json({ error: 'username is required' });
  }
  if (!ROLES.includes(role)) {
    return res.status(400).json({ error: `role must be one of: ${ROLES.join(', ')}` });
  }
  try {
    res.status(201).json(await tournamentService.addMember(parseInt(req.params.id), username.trim(), role));
  } catch (err: any) {
    res.status(err.status ?? 400).json({ error: err.message });
  }
};

export const removeMember = async (req: Request, res: Response) => {
  const userId = parseInt(req.params.userId);
  const role = req.query.role as string | undefined;
  if (!Number.isInteger(userId)) return res.status(400).json({ error: 'Invalid userId' });
  if (role !== undefined && !ROLES.includes(role as TournamentRole)) {
    return res.status(400).json({ error: `role must be one of: ${ROLES.join(', ')}` });
  }
  try {
    res.json(await tournamentService.removeMember(parseInt(req.params.id), userId, role as TournamentRole | undefined));
  } catch (err: any) {
    res.status(err.status ?? 400).json({ error: err.message });
  }
};
