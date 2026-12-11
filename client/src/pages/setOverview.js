import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getTournamentCategoryTree } from "../lib/api";
import { formatDueDate } from "../lib/format";
import { useTournament } from "../context/tournamentContext";
import { useIsEditor } from "../context/tournamentContext";
import { ProgressBar, STATUSES, TRACK, done, emptyCounts } from "../components/ProgressBar";

/** Counts a list of questions by status, split into tossups and bonuses. */
const countQuestions = (questions = []) => {
  const result = { tossup: emptyCounts(), bonus: emptyCounts() };
  for (const q of questions) {
    if (result[q.questionType] && q.status in result[q.questionType]) result[q.questionType][q.status] += 1;
  }
  return result;
};

/** Every question anywhere in the tree. */
const allQuestions = (node) => [...(node.questions ?? []), ...(node.children ?? []).flatMap(allQuestions)];

function ProgressCell({ counts, needed, label }) {
  const have = done(counts);
  const short = needed > 0 && have < needed;
  return (
    <div className="flex items-center gap-3">
      <div className="flex-1"><ProgressBar counts={counts} needed={needed} label={label} /></div>
      <span className={`w-16 text-right font-mono text-sm tabular-nums ${short ? "text-ink" : "text-ink-subtle-dark"}`}>
        {have}/{needed}
      </span>
    </div>
  );
}

function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-4 text-sm text-ink-subtle-dark">
      {STATUSES.map((s) => (
        <span key={s.key} className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-full" style={{ background: s.color }} />
          {s.label}
        </span>
      ))}
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-block h-2.5 w-5 rounded-full" style={{ background: TRACK }} />
        Still needed
      </span>
    </div>
  );
}

function StatTile({ label, value, detail }) {
  return (
    <div className="flex min-w-[140px] flex-1 flex-col gap-1 rounded-xl bg-white p-5 shadow-sm">
      <span className="text-sm text-ink-subtle-dark">{label}</span>
      <span className="text-3xl font-semibold tabular-nums">{value}</span>
      {detail && <span className="text-sm text-ink-subtle-dark">{detail}</span>}
    </div>
  );
}

export default function SetOverview() {
  const isEditor = useIsEditor();
  const { tournamentId } = useParams();
  const { tournament } = useTournament();
  const [tree, setTree] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    getTournamentCategoryTree(tournamentId)
      .then(setTree)
      .catch((err) => {
        console.error(err);
        setError(true);
      });
  }, [tournamentId]);

  const numPackets = tournament?.numberOfPackets ?? 0;
  const t = `/tournament/${tournamentId}`;

  const data = useMemo(() => {
    if (!tree) return null;
    const groups = (tree.children ?? []).map((group) => ({
      id: group.id,
      name: group.name,
      rows: (group.children ?? [])
        .filter((c) => c.tournamentCategories?.[0]?.numTossups != null || c.tournamentCategories?.[0]?.numBonuses != null)
        .map((c) => ({
          id: c.id,
          name: c.name,
          needTossups: (c.tournamentCategories[0].numTossups ?? 0) * numPackets,
          needBonuses: (c.tournamentCategories[0].numBonuses ?? 0) * numPackets,
          counts: countQuestions(allQuestions(c)),
        })),
    })).filter((g) => g.rows.length > 0);

    const questions = allQuestions(tree);
    const totals = countQuestions(questions);
    const needTossups = groups.flatMap((g) => g.rows).reduce((sum, r) => sum + r.needTossups, 0);
    const needBonuses = groups.flatMap((g) => g.rows).reduce((sum, r) => sum + r.needBonuses, 0);

    const byWriter = new Map();
    for (const q of questions) {
      const id = q.author?.id ?? "unknown";
      const name = q.author ? `${q.author.firstName ?? ""} ${q.author.lastName ?? ""}`.trim() || q.author.username : "Unknown";
      const entry = byWriter.get(id) ?? { id, name, counts: emptyCounts() };
      if (q.status in entry.counts) entry.counts[q.status] += 1;
      byWriter.set(id, entry);
    }
    const writers = [...byWriter.values()]
      .map((w) => ({ ...w, total: Object.values(w.counts).reduce((a, b) => a + b, 0) }))
      .sort((a, b) => b.total - a.total);

    return { groups, totals, needTossups, needBonuses, writers };
  }, [tree, numPackets]);

  if (error) return <div>Couldn't load the set overview.</div>;
  if (!tournament || !data) return <div>Loading…</div>;

  const due = formatDueDate(tournament.dueDate);
  const daysLeft = tournament.dueDate ? Math.ceil((new Date(tournament.dueDate) - Date.now()) / 86400000) : null;
  const memberCount = new Set((tournament.roles ?? []).map((r) => r.userId)).size;
  const details = [
    numPackets ? `${numPackets} packets` : null,
    due ? `due ${due}` : null,
    daysLeft == null ? null : daysLeft >= 0 ? `${daysLeft} days left` : `${-daysLeft} days overdue`,
    `${memberCount} ${memberCount === 1 ? "member" : "members"}`,
  ].filter(Boolean);
  const { totals } = data;
  const notSetUp = numPackets === 0 || data.groups.length === 0;

  return (
    <div className="flex max-w-[1000px] flex-col gap-6 pb-8">
      <div className="flex flex-col gap-1">
        <h2 className="m-0">{tournament.name}</h2>
        <span className="font-mono text-ink-subtle-dark">{details.join(" • ")}</span>
      </div>

      {notSetUp && (
        <div className="rounded-lg bg-status-yellow p-4">
          {numPackets === 0 ? "This set has no packet count yet" : "This set has no distribution yet"}, so there's nothing to measure progress against.{" "}
          {isEditor
            ? <><Link to={`${t}/set-admin`} className="text-primary">Set it up in Set Admin</Link>.</>
            : "An editor can set it up."}
        </div>
      )}

      <div className="flex flex-wrap gap-4">
        <StatTile label="Tossups written" value={done(totals.tossup)} detail={data.needTossups ? `of ${data.needTossups} needed` : null} />
        <StatTile label="Bonuses written" value={done(totals.bonus)} detail={data.needBonuses ? `of ${data.needBonuses} needed` : null} />
        <StatTile label="Claimed, not written" value={totals.tossup.claimed + totals.bonus.claimed} />
        <StatTile label="Edited" value={totals.tossup.edited + totals.bonus.edited} detail="not yet proofread" />
        <StatTile label="Proofread" value={totals.tossup.proofread + totals.bonus.proofread} />
      </div>

      {!notSetUp && (
        <Card className="p-4">
          <CardHeader>
            <CardTitle>Progress</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            <Legend />
            <div className="grid grid-cols-[minmax(160px,1fr)_2fr_2fr] items-center gap-x-6 gap-y-2">
              <span />
              <span className="text-sm text-ink-subtle-dark">Tossups</span>
              <span className="text-sm text-ink-subtle-dark">Bonuses</span>
              <span className="font-medium">Whole set</span>
              <ProgressCell counts={totals.tossup} needed={data.needTossups} label="Tossups, whole set" />
              <ProgressCell counts={totals.bonus} needed={data.needBonuses} label="Bonuses, whole set" />
              {data.groups.map((group) => (
                <GroupRows key={group.id} group={group} />
              ))}
            </div>
            <span className="text-sm text-ink-subtle-dark">
              Counts are written, edited or proofread questions against the per-packet distribution × {numPackets} packets.
              Claims show in the bar but don't count.
            </span>
          </CardContent>
        </Card>
      )}

      <Card className="p-4">
        <CardHeader>
          <CardTitle>Writers</CardTitle>
        </CardHeader>
        <CardContent>
          {data.writers.length === 0 ? (
            <span className="text-ink-subtle-dark">
              No questions yet. <Link to={`${t}/all-questions`} className="text-primary">Claim one</Link> or{" "}
              <Link to={`${t}/editor`} className="text-primary">write one</Link>.
            </span>
          ) : (
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="text-sm text-ink-subtle-dark">
                  <th className="py-1 font-normal">Writer</th>
                  {[...STATUSES].reverse().map((s) => <th key={s.key} className="py-1 text-right font-normal">{s.label}</th>)}
                  <th className="py-1 text-right font-normal">Total</th>
                </tr>
              </thead>
              <tbody>
                {data.writers.map((w) => (
                  <tr key={w.id} className="border-0 border-t border-solid border-stroke-light">
                    <td className="py-1.5">{w.name}</td>
                    {[...STATUSES].reverse().map((s) => <td key={s.key} className="py-1.5 text-right tabular-nums">{w.counts[s.key]}</td>)}
                    <td className="py-1.5 text-right font-medium tabular-nums">{w.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function GroupRows({ group }) {
  return (
    <>
      <span className="col-span-3 mt-3 border-0 border-t border-solid border-stroke-light pt-3 font-medium">{group.name}</span>
      {group.rows.map((row) => (
        <Row key={row.id} row={row} />
      ))}
    </>
  );
}

function Row({ row }) {
  return (
    <>
      <span className="pl-3">{row.name}</span>
      <ProgressCell counts={row.counts.tossup} needed={row.needTossups} label={`${row.name} tossups`} />
      <ProgressCell counts={row.counts.bonus} needed={row.needBonuses} label={`${row.name} bonuses`} />
    </>
  );
}
