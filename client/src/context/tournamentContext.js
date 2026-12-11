import { createContext, useContext } from 'react';
import { getCurrentUser } from '../lib/auth';

/** The set the current /tournament/:id pages belong to: { tournament, reload }. */
export const TournamentContext = createContext({ tournament: null, reload: () => {} });

export function useTournament() {
  return useContext(TournamentContext);
}

/** Whether the signed-in user is an editor of the current set. The API enforces this too. */
export function useIsEditor() {
  const { tournament } = useTournament();
  const me = getCurrentUser();
  return Boolean(tournament?.roles?.some((r) => r.userId === me?.id && r.roleName === 'editor'));
}
