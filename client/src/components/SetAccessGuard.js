import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getTournament } from "../lib/api";
import { setLastSetId } from "../lib/auth";
import { TournamentContext } from "../context/tournamentContext";

/**
 * Renders the set's pages only if the user has a role on the set. The API enforces
 * this too; the guard just shows a clear message instead of half-broken pages.
 * The loaded set is shared with the pages through TournamentContext.
 */
export default function SetAccessGuard({ children }) {
  const { tournamentId } = useParams();
  const [state, setState] = useState({ status: "loading" });

  const load = useCallback(async (isCancelled = () => false) => {
    try {
      const tournament = await getTournament(tournamentId);
      if (isCancelled()) return;
      setLastSetId(tournament.id);
      setState({ status: "ok", tournament });
    } catch (err) {
      if (!isCancelled()) setState({ status: "denied", code: err.status });
    }
  }, [tournamentId]);

  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });
    load(() => cancelled);
    return () => { cancelled = true; };
  }, [load]);

  if (state.status === "loading") return null;
  if (state.status === "denied") {
    const message =
      state.code === 403 ? "You don't have access to this set."
      : state.code === 404 ? "This set doesn't exist."
      : "Couldn't load this set.";
    return (
      <div className="flex flex-col items-center justify-center gap-4 h-full w-full">
        <h2 className="m-0">{message}</h2>
        {state.code === 403 && (
          <p className="m-0 text-ink-subtle-dark">Ask an editor of the set to add you as a writer or editor.</p>
        )}
        <Link to="/" className="text-primary">Back to your sets</Link>
      </div>
    );
  }
  return (
    <TournamentContext.Provider value={{ tournament: state.tournament, reload: () => load() }}>
      {children}
    </TournamentContext.Provider>
  );
}
