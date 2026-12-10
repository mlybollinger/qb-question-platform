import { createContext, useContext } from 'react';

/** The set the current /tournament/:id pages belong to: { tournament, reload }. */
export const TournamentContext = createContext({ tournament: null, reload: () => {} });

export function useTournament() {
  return useContext(TournamentContext);
}
