import { Fragment, forwardRef, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DndContext, DragOverlay, PointerSensor, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";
import { ChevronDown, Download, Shuffle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { exportPackets, getPackets, getTournament, moveQuestion, packetizeTournament } from "../lib/api";
import { useIsEditor } from "../context/tournamentContext";

const TYPES = [
  { key: "tossup", label: "Tossups", short: "TU" },
  { key: "bonus", label: "Bonuses", short: "B" },
];

// Same status colours as the All Questions grid.
const STATUS_STYLES = {
  written: "bg-status-blue text-[#190b6c]",
  edited: "bg-status-green text-[#0B6C15]",
  proofread: "bg-status-green text-[#0B6C15]",
};

// Cell borders: right + bottom only, so the separated (sticky-friendly) table
// still reads as a single-line grid.
const CELL = "border-0 border-solid border-r border-b border-stroke-light p-0 align-top";
const STICKY_TOP = "sticky top-0 z-20";
const STICKY_LEFT = "sticky left-0 z-10";

const cleanAnswer = (text = "") =>
  text
    .replace(/\([^()]*\)|\[[^[\]]*\]/g, "")
    .replace(/<\/?[a-z]+>/gi, "")
    .replace(/\*\*/g, "")
    .replace(/_/g, "")
    .replace(/\s+/g, " ")
    .trim();

const answerFor = (question) => {
  if (question.tossup) return cleanAnswer(question.tossup.mainAnswer ?? question.tossup.answer);
  if (question.bonus) return question.bonus.parts.map((p) => cleanAnswer(p.mainAnswer ?? p.answer)).join(" / ");
  return "";
};

// Questions per packet from the distribution. A category can have several
// rows (group + leaf); take the largest count, like the packetizer does.
const perPacketCounts = (tournamentCategories = []) => {
  const byCategory = new Map();
  for (const tc of tournamentCategories) {
    if (tc.categoryId == null) continue;
    const prev = byCategory.get(tc.categoryId) ?? { tossup: 0, bonus: 0 };
    byCategory.set(tc.categoryId, {
      tossup: Math.max(prev.tossup, tc.numTossups ?? 0),
      bonus: Math.max(prev.bonus, tc.numBonuses ?? 0),
    });
  }
  let tossup = 0;
  let bonus = 0;
  for (const c of byCategory.values()) {
    tossup += c.tossup;
    bonus += c.bonus;
  }
  return { tossup, bonus };
};

// Optimistic version of POST /packets/move: put the question in the target slot,
// swapping with whatever is there.
const applyMove = (packets, questionId, targetPacketId, targetNumber) => {
  const source = packets.flatMap((p) => p.packetQuestions).find((pq) => pq.questionId === questionId);
  if (!source) return packets;
  const occupant = packets
    .find((p) => p.id === targetPacketId)
    ?.packetQuestions.find((pq) => pq.question && pq.questionType === source.questionType && pq.questionNumber === targetNumber);
  const moved = { ...source, packetId: targetPacketId, questionNumber: targetNumber };
  const swapped = occupant && { ...occupant, packetId: source.packetId, questionNumber: source.questionNumber };
  return packets.map((packet) => {
    let pqs = packet.packetQuestions.filter((pq) => pq.id !== source.id && pq.id !== occupant?.id);
    if (packet.id === targetPacketId) pqs = [...pqs, moved];
    if (swapped && packet.id === source.packetId) pqs = [...pqs, swapped];
    return pqs === packet.packetQuestions ? packet : { ...packet, packetQuestions: pqs };
  });
};

export default function Packetizing() {
  const { tournamentId } = useParams();
  const navigate = useNavigate();
  const isEditor = useIsEditor();
  const [tournament, setTournament] = useState(null);
  const [packets, setPackets] = useState([]);
  const [shortfalls, setShortfalls] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isPacketizing, setIsPacketizing] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [activeDrag, setActiveDrag] = useState(null); // { type, question }
  const latestMove = useRef(0);
  // A drag starts only after the pointer moves, so a plain click still opens the editor.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const load = useCallback(async () => {
    try {
      const [t, p] = await Promise.all([getTournament(tournamentId), getPackets(tournamentId)]);
      setTournament(t);
      setPackets(p);
    } catch (err) {
      toast.error(`Failed to load packets: ${err.message}`);
    } finally {
      setIsLoading(false);
    }
  }, [tournamentId]);

  useEffect(() => { load(); }, [load]);

  const numPackets = tournament?.numberOfPackets ?? 0;
  const visiblePackets = useMemo(
    () => (numPackets > 0 ? packets.filter((p) => p.packetNumber <= numPackets) : packets),
    [packets, numPackets]
  );

  // grid[type][packetId][questionNumber] = packetQuestion
  const grid = useMemo(() => {
    const g = { tossup: {}, bonus: {} };
    for (const packet of visiblePackets) {
      g.tossup[packet.id] = {};
      g.bonus[packet.id] = {};
      for (const pq of packet.packetQuestions) {
        if (pq.question) g[pq.questionType][packet.id][pq.questionNumber] = pq;
      }
    }
    return g;
  }, [visiblePackets]);

  const expected = perPacketCounts(tournament?.tournamentCategories);
  const rowCounts = useMemo(() => {
    const maxAssigned = (type) =>
      Math.max(0, ...visiblePackets.flatMap((p) => p.packetQuestions.filter((pq) => pq.questionType === type).map((pq) => pq.questionNumber)));
    return { tossup: Math.max(expected.tossup, maxAssigned("tossup")), bonus: Math.max(expected.bonus, maxAssigned("bonus")) };
  }, [visiblePackets, expected.tossup, expected.bonus]);

  const filled = visiblePackets.reduce((sum, p) => sum + p.packetQuestions.filter((pq) => pq.question).length, 0);
  const totalSlots = numPackets * (expected.tossup + expected.bonus);

  const runPacketize = async () => {
    if (filled > 0 && !window.confirm("Re-packetize the whole set? This replaces every current packet assignment with a new random one.")) return;
    setIsPacketizing(true);
    try {
      const result = await packetizeTournament(tournamentId);
      setPackets(result.packets);
      setShortfalls(result.shortfalls);
      toast.success(result.shortfalls.length ? "Packetized, with some gaps" : "Packetized");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setIsPacketizing(false);
    }
  };

  const download = async () => {
    setIsDownloading(true);
    try {
      const url = URL.createObjectURL(await exportPackets(tournamentId));
      const link = document.createElement("a");
      link.href = url;
      link.download = `${tournament.name.replace(/[^\p{L}\p{N}]+/gu, "-")}-packets.zip`;
      link.click();
      // Not at once: some browsers start reading the file after click() returns.
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      toast.error(`Couldn't download packets: ${err.message}`);
    } finally {
      setIsDownloading(false);
    }
  };

  const handleDragEnd = async ({ active, over }) => {
    setActiveDrag(null);
    if (!over) return;
    const { type, questionId, packetId: fromPacket, number: fromNumber } = active.data.current;
    const target = over.data.current;
    if (target.type !== type || (target.packetId === fromPacket && target.number === fromNumber)) return;

    const previous = packets;
    const moveId = ++latestMove.current;
    setPackets(applyMove(packets, questionId, target.packetId, target.number));
    try {
      const updated = await moveQuestion({ questionId, packetId: target.packetId, questionNumber: target.number });
      if (moveId === latestMove.current) setPackets(updated);
    } catch (err) {
      if (moveId === latestMove.current) setPackets(previous);
      toast.error(`Couldn't move question: ${err.message}`);
    }
  };

  if (isLoading) return <div>Loading...</div>;

  return (
    // Fill the content area; only the grid scrolls (the app shell clips page scrolling).
    <div className="flex flex-col gap-4 h-full min-w-0 min-h-0">
      <div className="flex items-end justify-between gap-6">
        <div className="flex flex-col gap-1">
          <h2 className="m-0">Packetizing</h2>
          <span className="font-mono text-sm text-ink-subtle-dark">
            {numPackets} packets &bull; {expected.tossup} tossups / {expected.bonus} bonuses per packet &bull; {filled} of {totalSlots} slots filled
          </span>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={download} disabled={isDownloading || filled === 0}>
            <Download className="size-4" />
            {isDownloading ? "Preparing..." : "Download packets"}
          </Button>
          {isEditor && (
            <Button onClick={runPacketize} disabled={isPacketizing || numPackets <= 0}>
              <Shuffle className="size-4" />
              {isPacketizing ? "Packetizing..." : filled > 0 ? "Re-packetize set" : "Packetize set"}
            </Button>
          )}
        </div>
      </div>

      {numPackets <= 0 && (
        <p className="m-0 text-sm text-danger bg-danger-bg border border-solid border-danger-border rounded-md px-3 py-2 w-fit">
          {isEditor ? "Set the number of packets in Set Admin before packetizing." : "An editor needs to set the number of packets."}
        </p>
      )}

      {shortfalls?.length > 0 && <ShortfallList shortfalls={shortfalls} onClose={() => setShortfalls(null)} />}

      <Legend />

      {visiblePackets.length === 0 ? (
        <div className="flex items-center justify-center p-12 rounded-lg border border-dashed border-stroke-light text-ink-subtle">
          {isEditor ? "No packets yet. Packetize the set to fill them." : "No packets yet."}
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          onDragStart={({ active }) => setActiveDrag(active.data.current)}
          onDragCancel={() => setActiveDrag(null)}
          onDragEnd={handleDragEnd}
        >
        <div className="flex-1 min-h-0 overflow-auto rounded-lg border border-solid border-stroke-light bg-white">
          <table className="border-separate border-spacing-0 border-0 text-sm">
            <thead>
              <tr>
                <th className={cn(CELL, STICKY_TOP, "left-0 z-30 bg-canvas w-16 min-w-16")} />
                {visiblePackets.map((packet) => (
                  <th key={packet.id} className={cn(CELL, STICKY_TOP, "bg-canvas px-3 py-2 text-left font-normal")}>
                    <span className="font-mono text-xs text-ink-subtle-dark">PACKET</span>{" "}
                    <span className="text-ink">{packet.packetNumber}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {TYPES.map(({ key, label, short }) => (
                <Fragment key={key}>
                  <tr>
                    <th className={cn(CELL, STICKY_LEFT, "bg-primary-light px-3 py-1.5 text-left font-mono text-xs font-normal text-primary-dark")}>
                      {label.toUpperCase()}
                    </th>
                    <td className={cn(CELL, "bg-primary-light")} colSpan={visiblePackets.length} />
                  </tr>
                  {Array.from({ length: rowCounts[key] }, (_, i) => i + 1).map((number) => (
                    <tr key={`${key}-${number}`}>
                      <th className={cn(CELL, STICKY_LEFT, "bg-canvas px-3 py-2 text-left font-mono text-xs font-normal text-ink-subtle-dark whitespace-nowrap")}>
                        {short} {number}
                      </th>
                      {visiblePackets.map((packet) => (
                        <td key={packet.id} className={CELL}>
                          <Slot type={key} packetId={packet.id} number={number} activeType={activeDrag?.type}>
                            {grid[key][packet.id]?.[number] && (
                              <QuestionCell
                                canMove={isEditor}
                                type={key}
                                packetId={packet.id}
                                number={number}
                                question={grid[key][packet.id][number].question}
                                onOpen={(id) => navigate(`/tournament/${tournamentId}/editor/${id}`)}
                              />
                            )}
                          </Slot>
                        </td>
                      ))}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
        <DragOverlay dropAnimation={null}>
          {activeDrag && <CellCard question={activeDrag.question} className="shadow-lg ring-2 ring-primary cursor-grabbing" />}
        </DragOverlay>
        </DndContext>
      )}
    </div>
  );
}

// A drop target for one slot. Only slots of the dragged question's type react.
function Slot({ type, packetId, number, activeType, children }) {
  const { setNodeRef, isOver } = useDroppable({ id: `${type}:${packetId}:${number}`, data: { type, packetId, number } });
  const accepts = activeType === type;
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "relative w-48 h-14",
        accepts && isOver && "after:absolute after:inset-0 after:ring-2 after:ring-inset after:ring-primary after:bg-[rgba(82,26,241,0.08)] after:pointer-events-none after:content-['']"
      )}
    >
      {children ?? <div className="w-full h-full px-3 py-2 box-border text-ink-faint">&mdash;</div>}
    </div>
  );
}

function QuestionCell({ type, packetId, number, question, onOpen, canMove }) {
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({
    id: `question:${question.id}`,
    data: { type, packetId, number, questionId: question.id, question },
    disabled: !canMove,
  });
  return (
    <CellCard
      ref={setNodeRef}
      question={question}
      onClick={() => onOpen(question.id)}
      canMove={canMove}
      className={cn(canMove ? "cursor-grab" : "cursor-pointer", isDragging && "opacity-40")}
      {...(canMove ? { ...listeners, ...attributes } : {})}
    />
  );
}

const CellCard = forwardRef(function CellCard({ question, className, canMove, ...props }, ref) {
  const answer = answerFor(question);
  return (
    <button
      ref={ref}
      type="button"
      title={`${answer}\n${question.category?.name ?? ""} · ${question.status}\n${canMove ? "Drag to move, click to edit" : "Click to open"}`}
      className={cn(
        "flex flex-col items-start justify-between gap-1 w-48 h-14 px-3 py-2 box-border m-0",
        "border-0 rounded-none text-left hover:brightness-95 touch-none",
        STATUS_STYLES[question.status] ?? "bg-white",
        className
      )}
      {...props}
    >
      <span className="w-full truncate font-medium">{answer || "(no answer)"}</span>
      <span className="w-full truncate font-mono text-[11px] opacity-70">{question.category?.name}</span>
    </button>
  );
});

function Legend() {
  return (
    <div className="flex items-center gap-4 font-mono text-xs text-ink-subtle-dark">
      <span className="flex items-center gap-1.5"><span className="inline-block size-3 rounded-sm bg-status-blue" /> written</span>
      <span className="flex items-center gap-1.5"><span className="inline-block size-3 rounded-sm bg-status-green" /> edited / proofread</span>
      <span className="flex items-center gap-1.5"><span className="inline-block w-3 text-center text-ink-faint">&mdash;</span> empty slot</span>
      <span className="ml-auto">Drag a question to move it; drop on another to swap.</span>
    </div>
  );
}

function ShortfallList({ shortfalls, onClose }) {
  const [isOpen, setIsOpen] = useState(false);
  const missing = shortfalls.reduce((sum, s) => sum + (s.needed - s.assigned), 0);
  const categories = new Set(shortfalls.map((s) => s.categoryId)).size;
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-solid border-stroke-light bg-status-yellow px-4 py-2 shrink-0">
      <div className="flex items-center justify-between gap-6">
        <span>
          <span className="font-medium">{missing} empty slot{missing === 1 ? "" : "s"}</span>
          {" "}&mdash; {categories} categor{categories === 1 ? "y needs" : "ies need"} more questions.
        </span>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={() => setIsOpen((o) => !o)} aria-expanded={isOpen}>
            {isOpen ? "Hide" : "Show"} categories
            <ChevronDown className={cn("size-4 transition-transform", isOpen && "rotate-180")} />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Dismiss" onClick={onClose}>
            <X className="size-4" />
          </Button>
        </div>
      </div>
      {isOpen && <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto pb-1">
        {shortfalls.map((s) => (
          <span key={`${s.categoryId}-${s.questionType}`} className="rounded-md bg-white border border-solid border-stroke-light px-2 py-1 text-xs">
            {s.categoryName} <span className="font-mono text-ink-subtle-dark">{s.questionType === "tossup" ? "TU" : "B"} {s.assigned}/{s.needed}</span>
          </span>
        ))}
      </div>}
    </div>
  );
}
