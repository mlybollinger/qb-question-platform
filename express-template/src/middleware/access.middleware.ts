import { Response, NextFunction } from 'express';
import { AuthRequest } from './auth.middleware';
import prisma from '../lib/prisma';
import { isEditor, isMember, memberTournamentIds, packetTournamentId, questionTournamentId } from '../lib/access';
import { canDelete, canEdit } from '../lib/permissions';

/**
 * A resolver finds which set a request touches.
 *  - number:    the set id, to be checked
 *  - null:      the resource the request names doesn't exist (→ 404)
 *  - undefined: this resolver doesn't apply to the request (e.g. an optional body field)
 */
type Resolver = (req: AuthRequest) => Promise<number | null | undefined> | number | null | undefined;

const toInt = (value: unknown): number | undefined => {
  if (value === undefined || value === null || value === '') return undefined;
  const n = Number(value);
  return Number.isInteger(n) ? n : NaN;
};

// ── Resolvers ────────────────────────────────────────────────────────────────
export const tournamentFromParam: Resolver = (req) => toInt(req.params.id) ?? NaN;
export const tournamentFromBody: Resolver = (req) => toInt(req.body?.tournamentId) ?? NaN;
export const tournamentFromBodyIfPresent: Resolver = (req) => toInt(req.body?.tournamentId);
export const tournamentFromQuestionParam: Resolver = (req) => {
  const id = toInt(req.params.id);
  return id === undefined || Number.isNaN(id) ? NaN : questionTournamentId(id);
};
export const tournamentFromPacketParam: Resolver = (req) => {
  const id = toInt(req.params.id);
  return id === undefined || Number.isNaN(id) ? NaN : packetTournamentId(id);
};
export const tournamentFromBodyPacket: Resolver = (req) => {
  const id = toInt(req.body?.packetId);
  return id === undefined || Number.isNaN(id) ? NaN : packetTournamentId(id);
};

const requireRole =
  (role: 'member' | 'editor', resolvers: Resolver[]) =>
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = Number(req.userId);
      const ids = new Set<number>();
      for (const resolve of resolvers) {
        const id = await resolve(req);
        if (id === undefined) continue;
        if (id === null) return res.status(404).json({ error: 'Not found' });
        if (Number.isNaN(id)) return res.status(400).json({ error: 'Invalid or missing id' });
        ids.add(id);
      }
      if (ids.size === 0) return res.status(400).json({ error: 'No set specified' });
      for (const id of ids) {
        if (!(await isMember(userId, id))) {
          return res.status(403).json({ error: "You don't have access to this set" });
        }
        if (role === 'editor' && !(await isEditor(userId, id))) {
          return res.status(403).json({ error: 'Only an editor of the set can do that' });
        }
      }
      next();
    } catch (err) {
      next(err);
    }
  };

/** Lets the request through only if the user is a member of every set the resolvers find (at least one). */
export const requireTournamentAccess = (...resolvers: Resolver[]) => requireRole('member', resolvers);

/** As requireTournamentAccess, but the user must be an editor of those sets. */
export const requireTournamentEditor = (...resolvers: Resolver[]) => requireRole('editor', resolvers);

const loadQuestion = async (req: AuthRequest) => {
  const question = await prisma.question.findUniqueOrThrow({
    where: { id: Number(req.params.id) },
    select: { authorId: true, status: true, tournamentId: true },
  });
  const userId = Number(req.userId);
  return { question, userId, editor: await isEditor(userId, question.tournamentId) };
};

// These two run after requireTournamentAccess, which has checked the id and membership.

export const requireQuestionEdit = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { question, userId, editor } = await loadQuestion(req);
    if (!canEdit(question, userId, editor)) {
      return res.status(403).json({ error: 'Only an editor can change this question' });
    }
    if (!editor) {
      const { status, tournamentId, rawText, tossup, bonus } = req.body ?? {};
      // Writing a claim turns it into a written question; that isn't a writer changing status.
      const writesClaim = question.status === 'claimed' && status === 'written' && Boolean(rawText || tossup || bonus);
      if (status !== undefined && status !== question.status && !writesClaim) {
        return res.status(403).json({ error: "Only an editor can change a question's status" });
      }
      if (tournamentId !== undefined && tournamentId !== question.tournamentId) {
        return res.status(403).json({ error: 'Only an editor can move a question to another set' });
      }
    }
    next();
  } catch (err) {
    next(err);
  }
};

export const requireQuestionDelete = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { question, userId, editor } = await loadQuestion(req);
    if (!canDelete(question, userId, editor)) {
      return res.status(403).json({ error: 'Writers can only delete their own unwritten claims' });
    }
    next();
  } catch (err) {
    next(err);
  }
};

/** A new question starts as written; only an editor can create it further along. */
export const requireEditorToSetStatus = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const status = req.body?.status;
    if (status !== undefined && status !== 'written' &&
        !(await isEditor(Number(req.userId), Number(req.body.tournamentId)))) {
      return res.status(403).json({ error: "Only an editor can change a question's status" });
    }
    next();
  } catch (err) {
    next(err);
  }
};

/**
 * For list endpoints with an optional ?tournamentId filter: checks access when the filter
 * is given, otherwise limits the results to the user's sets (via req.tournamentScope).
 */
export const scopeToMemberTournaments = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = Number(req.userId);
    const requested = toInt(req.query.tournamentId);
    if (Number.isNaN(requested)) return res.status(400).json({ error: 'Invalid tournamentId' });
    if (requested !== undefined) {
      if (!(await isMember(userId, requested))) {
        return res.status(403).json({ error: "You don't have access to this set" });
      }
      req.tournamentScope = [requested];
    } else {
      req.tournamentScope = await memberTournamentIds(userId);
    }
    next();
  } catch (err) {
    next(err);
  }
};
