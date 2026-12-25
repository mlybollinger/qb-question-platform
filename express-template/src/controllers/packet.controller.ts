import { Request, Response } from 'express';
import { z } from 'zod';
import * as packetService from '../services/packet.service';
import { AuthRequest } from '../middleware/auth.middleware';

// Only these fields can be written; anything else in the body is dropped.
const createPacketSchema = z.object({
  tournamentId: z.number().int(),
  packetNumber: z.number().int(),
});
const updatePacketSchema = createPacketSchema.pick({ packetNumber: true }).partial();

const claimSchema = z.object({
  packetId: z.number().int(),
  questionNumber: z.number().int().min(1),
  answer: z.string().trim().min(1, 'An answer is required'),
});

export const getAll = async (req: AuthRequest, res: Response) => {
  const packets = await packetService.getAll({ in: req.tournamentScope ?? [] });
  res.json(packets);
};

export const getById = async (req: Request, res: Response) => {
  const packet = await packetService.getById(parseInt(req.params.id));
  if (!packet) return res.status(404).json({ error: 'Packet not found' });
  res.json(packet);
};

export const create = async (req: Request, res: Response) => {
  try {
    const packet = await packetService.create(createPacketSchema.parse(req.body) as { tournamentId: number; packetNumber: number });
    res.status(201).json(packet);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
};

export const update = async (req: Request, res: Response) => {
  try {
    const packet = await packetService.update(parseInt(req.params.id), updatePacketSchema.parse(req.body));
    res.json(packet);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
};

export const remove = async (req: Request, res: Response) => {
  try {
    await packetService.remove(parseInt(req.params.id));
    res.status(204).send();
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
};

export const move = async (req: Request, res: Response) => {
  try {
    const { questionId, packetId, questionNumber } = req.body;
    res.json(await packetService.moveQuestion({ questionId, packetId, questionNumber }));
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
};

export const claim = async (req: AuthRequest, res: Response) => {
  const parsed = claimSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return res.status(400).json({ error: `${issue.path.join('.') || 'body'}: ${issue.message}` });
  }
  const data = parsed.data as { packetId: number; questionNumber: number; answer: string };
  res.status(201).json(await packetService.claimTossupSlot({ ...data, authorId: Number(req.userId) }));
};
