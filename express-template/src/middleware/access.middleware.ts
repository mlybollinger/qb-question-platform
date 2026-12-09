import { Response, NextFunction } from 'express';
import { AuthRequest } from './auth.middleware';
import { isMember, memberTournamentIds, packetTournamentId, questionTournamentId } from '../lib/access';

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

/**
 * Lets the request through only if the user is a member of every set the resolvers find.
 * At least one resolver must find a set.
 */
export const requireTournamentAccess =
  (...resolvers: Resolver[]) =>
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
