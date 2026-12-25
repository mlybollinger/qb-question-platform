import { ChevronRight, MessageSquare, Plus } from "lucide-react"
import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { toast } from "react-toastify";
import { claimQuestion } from "../lib/api";
import { cn } from "@/lib/utils";
import { AuthorTag } from "@/components/AuthorTag";
import { Card } from "@/components/ui/card"

export const CategoryCard = ({ name, categoryId, questions, tossupsNeeded, bonusesNeeded, expanded, onToggle, onClaimed, className }) => {
  const { tournamentId } = useParams();
  const navigate = useNavigate();

  // Returns true on success so the inline claim box knows to close.
  const claim = async (questionType, answer) => {
    try {
      await claimQuestion({ categoryId, tournamentId: Number(tournamentId), questionType, answer });
      toast.success(`Claimed ${questionType}`);
      onClaimed?.();
      return true;
    } catch (err) {
      toast.error(err.response?.data?.error ?? "Failed to claim");
      return false;
    }
  };

  const tossups = questions.filter((question) => question.questionType === "tossup");
  const bonuses = questions.filter((question) => question.questionType === "bonus");
  const stripGroups = (text) => {
    let prev;
    do {
      prev = text;
      text = text.replace(/\([^()]*\)|\[[^\[\]]*\]/g, "");
    } while (text !== prev);
    return text;
  };
  const parseAnswer = (text = "") => {
    return stripGroups(text)
            .replace(/<\/?[a-z]+>/gi, "")
            .replace(/\*\*/g, "")
            .replace(/_/g, "")
            .replace(/\s+/g, " ")
            .trim()
  }
const isClaim = (question) => !question.tossup && !question.bonus;
// Chip color follows status: claimed = pink, written = light blue (as in
// Packetizing), edited / proofread = solid purple (the default button).
const chipStage = (question) => {
  if (isClaim(question)) return "claimed";
  return question.status === "written" ? "written" : "edited";
};
const chipVariant = (question) => chipStage(question) === "edited" ? "default" : "ghost";
const CHIP_CLASSES = {
  claimed: "bg-claim text-claim-ink border-transparent hover:bg-claim-hover hover:text-claim-ink",
  written: "bg-status-blue text-[#190b6c] border-transparent hover:bg-status-blue hover:brightness-95 hover:text-[#190b6c]",
  edited: "",
};
const chipClass = (question) => CHIP_CLASSES[chipStage(question)];

function getAnswer(question) {
  if (question.tossup) {
    return parseAnswer(question.tossup.answer);
  } else if (question.bonus) {
        return question.bonus.parts?.reduce((answerString, part, currentIndex) => {
          if (currentIndex < 2) {
            return answerString + parseAnswer(part.answer) + ' / ';
          } else {
            return answerString + parseAnswer(part.answer);
          }
    }, "")
  }
  if (question.claim) {
    return parseAnswer(question.claim.answer);
  }
  return "";
}


  const bodyId = `subcat-${categoryId}-questions`;
  const chips = (list) => list.map((question) => (
    <Button key={question.id} variant={chipVariant(question)} className={cn("answer cursor-pointer", chipClass(question))} onClick={() => navigate(`/tournament/${tournamentId}/editor/${question.id}`)}>
      {getAnswer(question)}
      <AuthorTag author={question.author} />
      <CommentCount count={question._count?.comments} />
    </Button>
  ));

  return <Card className={cn("gap-0 py-0", className)}>
    {/* Collapsed, the card is just this row: name plus progress per question type. */}
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={expanded}
      aria-controls={bodyId}
      className="box-border flex w-full cursor-pointer flex-col items-stretch gap-2 border-0 bg-transparent px-4 py-3 text-left hover:bg-primary-light/60"
    >
      <span className="flex w-full items-center gap-2">
        <ChevronRight aria-hidden="true" className={cn("size-4 shrink-0 text-ink-subtle-dark transition-transform motion-reduce:transition-none", expanded && "rotate-90")} />
        <span className="min-w-0 truncate font-semibold text-ink">{name}</span>
      </span>
      <span className="box-border flex w-full gap-6 pl-6">
        <TypeProgress label="Tossups" questions={tossups} needed={tossupsNeeded} />
        <TypeProgress label="Bonuses" questions={bonuses} needed={bonusesNeeded} />
      </span>
    </button>

    {expanded && (
      <div id={bodyId} className="flex flex-col gap-3 border-0 border-t border-solid border-border px-4 py-4">
        <div className="group flex items-start gap-2">
          <span className="box-border flex h-9 w-16 shrink-0 items-center text-ink-subtle-dark">Tossups</span>
          {tossups.length > 0 && <div className="flex flex-wrap items-center gap-2 py-0.5">{chips(tossups)}</div>}
          <ClaimControl questionType="tossup" visible={tossups.length === 0} onClaim={(answer) => claim("tossup", answer)} />
        </div>
        <div className="group flex items-start gap-2">
          <span className="box-border flex h-9 w-16 shrink-0 items-center text-ink-subtle-dark">Bonuses</span>
          {bonuses.length > 0 && <div className="flex flex-wrap items-center gap-2 py-0.5">{chips(bonuses)}</div>}
          <ClaimControl questionType="bonus" visible={bonuses.length === 0} onClaim={(answer) => claim("bonus", answer)} />
        </div>
      </div>
    )}
  </Card>
}

function CommentCount({ count }) {
  if (!count) return null;
  return (
    <span className="ml-1 inline-flex items-center gap-0.5 text-xs" aria-label={`${count} ${count === 1 ? "comment" : "comments"}`}>
      <MessageSquare aria-hidden="true" className="size-3" />
      {count}
    </span>
  );
}

// Bar segments use the same colors as the answer chips (see AnswerLegend).
const SEGMENTS = [
  { key: "edited", label: "Edited / proofread", className: "bg-primary" },
  { key: "written", label: "Written", className: "bg-status-blue" },
  { key: "claimed", label: "Claimed", className: "bg-claim" },
];

const stageOf = (question) => {
  if (!question.tossup && !question.bonus) return "claimed";
  return question.status === "written" ? "written" : "edited";
};

// "Tossups ▓▓▓░░░ 3/14": the number counts written questions only. Claims still show in the bar.
function TypeProgress({ label, questions, needed }) {
  const counts = { edited: 0, written: 0, claimed: 0 };
  questions.forEach((q) => { counts[stageOf(q)] += 1; });
  const done = counts.edited + counts.written;
  const scale = Math.max(needed, questions.length, 1);
  const summary = `${label}: ${done} of ${needed || "?"}` + SEGMENTS.map((s) => `, ${counts[s.key]} ${s.label.toLowerCase()}`).join("");
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2" role="img" aria-label={summary}>
      <span className="text-sm text-ink-subtle-dark">{label}</span>
      <span className="flex h-2 min-w-8 flex-1 gap-[2px] overflow-hidden rounded-full bg-foreground/10">
        {SEGMENTS.filter((s) => counts[s.key] > 0).map((s) => (
          <span key={s.key} className={cn("h-full", s.className)} style={{ width: `${(counts[s.key] / scale) * 100}%` }} />
        ))}
      </span>
      <span className={cn("min-w-14 shrink-0 text-right font-mono text-sm tabular-nums", needed > 0 && done >= needed ? "text-ink-subtle-dark" : "text-ink")}>
        {done}/{needed || "–"}
      </span>
    </span>
  );
}

// "+ Claim tossup" link that turns into an inline answer box.
// Enter submits; Escape closes it.
function ClaimControl({ questionType, visible, onClaim }) {
  const [open, setOpen] = useState(false);
  const [answer, setAnswer] = useState("");
  const [saving, setSaving] = useState(false);

  const close = () => { setOpen(false); setAnswer(""); };

  const submit = async (e) => {
    e.preventDefault();
    const trimmed = answer.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    const ok = await onClaim(trimmed);
    setSaving(false);
    if (ok) close();
  };

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={cn("flex cursor-pointer items-center gap-1 box-border h-9 border-0 bg-transparent p-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-50 group-has-[.answer:hover]:!opacity-0 hover:!opacity-100 focus-visible:opacity-100 whitespace-nowrap", visible && "opacity-60")}>
        <Plus className="size-4" /> Claim {questionType}
      </button>
    );
  }

  return (
    <form onSubmit={submit} className="flex items-center">
      <Input
        autoFocus
        value={answer}
        onChange={(e) => setAnswer(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Escape") close(); }}
        placeholder={`Answer for the ${questionType}`}
        aria-label={`Answer for the ${questionType} you are claiming`}
        className="box-border h-9 w-64 bg-white"
        disabled={saving}
      />
    </form>
  );
}
