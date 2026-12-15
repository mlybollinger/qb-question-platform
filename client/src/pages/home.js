import { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getTournamentQuestionCounts, getTournaments } from '../lib/api';
import { getCurrentUser, getLastSetId, logout } from '../lib/auth';
import { NewSetDialog } from '../components/NewSetDialog';
import { Button } from '@/components/ui/button';
import { formatDueDate } from '../lib/format';
import { ProgressBar, STATUSES, TRACK, done, emptyCounts } from '../components/ProgressBar';

// The page is its own scroll container (html has overflow: hidden). border-box keeps
// h-full/w-full + p-12 inside the viewport, since Tailwind preflight is off.
const PAGE = 'flex flex-col p-6 sm:p-12 gap-8 w-full items-center h-full overflow-y-auto box-border';

// A visible focus ring for Home's links and buttons, in the theme's primary color.
const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary';

const setDetails = (t) =>
  [
    t.numberOfPackets ? `${t.numberOfPackets} packets` : null,
    formatDueDate(t.dueDate) ? `due ${formatDueDate(t.dueDate)}` : null,
  ].filter(Boolean);

export default function Home() {
  const navigate = useNavigate();
  const user = getCurrentUser();
  const [sets, setSets] = useState(null);
  // The featured set's progress: null while loading, { counts, needed }, or 'error'.
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const previous = document.title;
    document.title = 'Your sets · Quote';
    return () => { document.title = previous; };
  }, []);

  const load = useCallback(() => {
    setError(false);
    setSets(null);
    setProgress(null);
    const run = async () => {
      // Only sets the user is a writer or editor on come back.
      const tournaments = await getTournaments();
      // The set opened most recently comes first.
      const lastId = getLastSetId();
      const ordered = [...tournaments].sort((a, b) => (b.id === lastId) - (a.id === lastId));
      setSets(ordered);
      if (ordered.length === 0) return;
      // Progress failing shouldn't take the list of sets down with it.
      getTournamentQuestionCounts(ordered[0].id)
        .then(setProgress)
        .catch((err) => {
          console.error(err);
          setProgress('error');
        });
    };
    run().catch((err) => {
      console.error(err);
      setError(true);
    });
  }, []);

  useEffect(load, [load]);

  const signOut = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const header = (
    <div className="flex flex-wrap w-full items-center justify-between gap-x-4">
      <div className="font-heading font-normal text-[3em] py-1" style={{ fontVariationSettings: "'SHRP' 50" }}>
        <span className="text-primary no-underline">Quote</span>
      </div>
      <div className="flex items-center gap-4 text-ink-subtle-dark">
        <NewSetDialog>
          <Button>+ New set</Button>
        </NewSetDialog>
        <span>{user?.username}</span>
        <button type="button" onClick={signOut} className={`cursor-pointer bg-transparent border-0 px-0 py-2 text-primary underline ${FOCUS}`}>
          Sign out
        </button>
      </div>
    </div>
  );

  if (error) {
    return (
      <div className={PAGE}>
        {header}
        <div className="flex flex-col items-center gap-4 text-center">
          <p className="m-0">Couldn't load your sets. Check your connection and try again.</p>
          <Button onClick={load}>Try again</Button>
        </div>
      </div>
    );
  }
  if (!sets) {
    return (
      <div className={PAGE} aria-busy="true">
        {header}
        <div className="w-full max-w-3xl h-[28rem] rounded-lg bg-primary-light opacity-60" />
        <span className="sr-only">Loading your sets</span>
      </div>
    );
  }

  if (sets.length === 0) {
    return (
      <div className={PAGE}>
        {header}
        <div className="flex flex-col items-center justify-center gap-4 flex-1 text-center">
          <h2 className="m-0">You're not on any sets yet.</h2>
          <p className="m-0 text-ink-subtle-dark">Ask a set's editor to add you as a writer or editor, or start your own.</p>
          <NewSetDialog>
            <Button>+ New set</Button>
          </NewSetDialog>
        </div>
      </div>
    );
  }

  const [current, ...others] = sets;

  return (
    <div className={PAGE}>
      {header}
      <div className="flex flex-col w-full max-w-3xl gap-8 items-start">
        <div className="flex w-full box-border flex-col rounded-lg bg-primary-light p-5 sm:p-8 gap-5">
          <span className="text-ink-subtle-dark font-normal text-lg sm:text-2xl font-mono">CURRENTLY OPEN</span>
          <h2 className="m-0 font-normal text-4xl sm:text-6xl break-words">{current.name}</h2>
          {setDetails(current).length > 0 && (
            <div className="flex flex-wrap gap-2 text-lg sm:text-2xl text-ink-subtle-dark font-normal font-mono items-center">
              {setDetails(current).map((d, i) => (
                <span key={d}>{i > 0 && <span className="pr-2">&bull;</span>}{d}</span>
              ))}
            </div>
          )}

          <SetProgress progress={progress} />
          <div className="flex flex-col sm:flex-row gap-4">
            <Link to={`/tournament/${current.id}/set-overview`} className={`p-5 sm:p-8 text-center text-white text-2xl sm:text-4xl bg-primary rounded-lg shadow-md no-underline ${FOCUS}`}>
              Jump In →
            </Link>
            <Link to={`/tournament/${current.id}/packetizing`} className={`p-5 sm:p-8 text-center text-2xl sm:text-4xl text-ink border-2 border-solid border-primary rounded-lg no-underline ${FOCUS}`}>
              See Packets →
            </Link>
          </div>
        </div>

        <section className="flex flex-col w-full gap-3">
          <h2 className="m-0 font-normal text-base">{others.length ? 'Your other sets' : 'Start another set'}</h2>
          <div className="grid w-full grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {others.map((t) => (
              <Link
                key={t.id}
                to={`/tournament/${t.id}/set-overview`}
                data-slot="card"
                className={`flex min-w-0 box-border flex-col gap-2 p-6 bg-white rounded-lg shadow-sm text-ink no-underline hover:shadow-md ${FOCUS}`}
              >
                <span className="text-2xl break-words">{t.name}</span>
                <span className="font-mono text-ink-subtle-dark">
                  {[...setDetails(t), t.myRoles?.join(' & ')].filter(Boolean).join(' • ')}
                </span>
              </Link>
            ))}
            <NewSetDialog>
              <button type="button" className={`flex flex-col p-6 min-h-[7rem] border-dashed items-center justify-center text-2xl rounded-lg bg-transparent cursor-pointer ${FOCUS}`}>
                + New set
              </button>
            </NewSetDialog>
          </div>
        </section>
      </div>
    </div>
  );
}

/**
 * The featured set's progress: "20 of 280 written" (written, edited or proofread), one bar
 * across the whole set, and a key with each status's count in the bar's order.
 */
function SetProgress({ progress }) {
  if (progress === 'error') {
    return <p className="m-0 text-lg sm:text-2xl text-ink-subtle-dark">Progress unavailable</p>;
  }
  const loading = progress === null;
  const counts = loading ? emptyCounts() : progress.counts;
  const needed = loading ? 0 : progress.needed;
  const written = done(counts);
  const hasTarget = needed > 0;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-2xl sm:text-3xl tabular-nums">
          {loading ? '–' : written}
          {hasTarget && <span className="text-ink-subtle-dark"> of {needed}</span>} written
        </span>
        {!loading && !hasTarget && <span className="text-ink-subtle-dark">No distribution set yet</span>}
      </div>
      {loading && <div aria-hidden="true" className="h-3 w-full rounded-full" style={{ background: TRACK }} />}
      {!loading && hasTarget && <ProgressBar counts={counts} needed={needed} label="Whole set" className="h-3" />}
      <ul className="flex flex-wrap gap-x-5 gap-y-1 m-0 p-0 list-none text-ink-subtle-dark">
        {STATUSES.map((s) => (
          <li key={s.key} className="inline-flex items-center gap-2">
            <span aria-hidden="true" className="inline-block size-2.5 rounded-full" style={{ background: s.color }} />
            {s.label.toLowerCase()}
            <span className="text-ink tabular-nums">{loading ? '–' : counts[s.key]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
