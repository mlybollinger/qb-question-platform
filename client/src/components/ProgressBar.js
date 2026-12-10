// Status is ordinal (claimed → proofread), so it takes one hue, from quiet to strong.
// Colors come from theme variables (global.css, materia-theme.css), so the bar reads on
// both the default theme's light cards and Materia's navy windows.
export const STATUSES = [
  { key: "proofread", label: "Proofread", color: "var(--progress-proofread)" },
  { key: "edited", label: "Edited", color: "var(--progress-edited)" },
  { key: "written", label: "Written", color: "var(--progress-written)" },
  { key: "claimed", label: "Claimed", color: "var(--progress-claimed)" },
];
export const TRACK = "var(--progress-track)";
const WRITTEN_OR_BETTER = ["written", "edited", "proofread"];

export const emptyCounts = () => ({ claimed: 0, written: 0, edited: 0, proofread: 0 });

/** How many questions are written, edited or proofread. */
export const done = (counts) => WRITTEN_OR_BETTER.reduce((sum, s) => sum + counts[s], 0);

/**
 * A thin segmented bar: one part per status, against a track as long as what's needed.
 * Hover shows each part's count; callers print the numbers beside the bar too.
 */
export function ProgressBar({ counts, needed, label, className = "h-2" }) {
  const total = STATUSES.reduce((sum, s) => sum + counts[s.key], 0);
  const scale = Math.max(needed, total, 1);
  const summary = `${label}: ${done(counts)} of ${needed} written or better` +
    STATUSES.map((s) => `, ${counts[s.key]} ${s.key}`).join("");
  return (
    <div role="img" aria-label={summary} className={`flex w-full gap-[2px] overflow-hidden rounded-full ${className}`}>
      {STATUSES.filter((s) => counts[s.key] > 0).map((s) => (
        <div key={s.key} title={`${s.label}: ${counts[s.key]}`} className="h-full" style={{ width: `${(counts[s.key] / scale) * 100}%`, background: s.color }} />
      ))}
      {total < scale && <div title={`Still needed: ${needed - done(counts)}`} className="h-full flex-1" style={{ background: TRACK }} />}
    </div>
  );
}
