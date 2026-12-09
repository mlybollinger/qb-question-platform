import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { getTournamentQuestionCounts, getTournaments } from '../lib/api';

export default function Home() {
  const [tournament, setTournament] = useState(null)
  const [counts, setCounts] = useState(null);
  const [noSets, setNoSets] = useState(false);

  useEffect(() => {
    const sequence = async () => {
      // Only sets the user is a writer or editor on come back.
      const tournaments = await getTournaments();
      if (tournaments.length === 0) { setNoSets(true); return; }
      setTournament(tournaments[0]);
      const counts = await getTournamentQuestionCounts(tournaments[0].id);
      for (const status of ["written", "edited", "proofread"]) {
        if (!counts.some((data) => data.status === status)) {
          counts.push({ status: status, _count: { _all: 0}});
        }
      }
      setCounts(counts);
    }

    sequence().catch(console.error);
  }, [])

  if (noSets) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 h-full">
        <h2 className="m-0">You're not on any sets yet.</h2>
        <p className="m-0 text-ink-subtle-dark">Ask a set's editor to add you as a writer or editor.</p>
      </div>
    );
  }

  // useEffect(() => {
  //   getTournamentQuestionCounts(tournament?.id).then(setCounts).catch(console.error);
  // }, [])
  
    return <>
    <div class="flex flex-col p-12 gap-8 w-full items-center h-full">
      <div
        className="font-heading font-normal text-[3em] text-left bg-white py-1"
        style={{ fontVariationSettings: "'SHRP' 50" }}
      >
        <span className="text-primary no-underline">
          Quote
        </span>
      </div>
      <div className="flex flex-col w-1/2 gap-8 items-start">
        <div className="flex w-full border-solid flex-col rounded-lg bg-primary-light p-8 gap-5">
          <span className="text-mono text-ink-subtle-dark font-normal text-2xl font-mono">CURRENTLY OPEN</span>
          <span className="text-6xl">{tournament?.name}</span>
          <div class="flex gap-2 text-2xl text-ink-subtle-dark font-normal font-mono items-center"><span>Collegiate</span><span>&bull;</span><span>{`${tournament?.numberOfPackets} packets`}</span>
            <span className="justify-center">&bull;</span><span>due {tournament?.dueDate ?? `unknown`} </span></div>
            
            <div className="flex gap-6">

            {counts?.map((data) => (
              <div className="flex w-full flex-col p-8 gap-2 border-stroke bg-white rounded-xl">
              <span className="text-2xl font-mono text-ink-subtle-dark">{data?.status}</span><span className="text-4xl">{data?._count?._all}</span>
            </div>))}
          
          </div>
          <div className="flex gap-4">
          <Link to={`/tournament/${tournament?.id}/set-overview`} className="p-8 text-white text-4xl border-stroke bg-primary border-black rounded-lg shadow-md">{"Jump In ->"}</Link>
          <div className="p-8 text-4xl border-dashed border-black rounded-xl shadow-md">{"See Packets ->"} </div>

          </div>
        </div>
        Your Other Tournaments
        <div className="flex w-full">
        <div className="flex flex-col p-8 border-dashed w-1/5 items-center justify-center text-2xl rounded-lg">
        <span>+ new</span>
        <span className="font-mono text-ink-subtle-dark">0 archived</span></div>
        </div>
      </div>
    </div>
  </>; 
}