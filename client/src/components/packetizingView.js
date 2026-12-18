import { Fragment, forwardRef, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { DndContext, DragOverlay, PointerSensor, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";
import { ChevronLeft, ChevronRight, Download, Pin, Shuffle } from "lucide-react";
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
  claimed: "claim-cell bg-claim text-claim-ink",
  written: "bg-status-blue text-[#190b6c]",
  edited: "bg-status-green text-[#0B6C15]",
  proofread: "bg-status-green text-[#0B6C15]",
};

// Cell borders: right + bottom only, so the separated (sticky-friendly) table
// still reads as a single-line grid.
const CELL = "border-0 border-solid border-r border-b border-stroke-light p-0 align-top";
const STICKY_TOP = "sticky top-0 z-20";
const STICKY_LEFT = "sticky left-0 z-10";

// The grid pages through packets rather than scrolling sideways: as many columns as fit
// at COLUMN_MIN or wider, beside the ROW_HEADER column of slot labels. Frozen packets
// take columns on the left and stay there on every page.
const COLUMN_MIN = 192;
const ROW_HEADER = 64;
// While a question is dragged onto an arrow, the page turns this often.
const DRAG_PAGE_MS = 600;
// The heavier rule between frozen packets and the paged ones. Important, as the Materia
// theme sets every table cell's border colour.
const FROZEN_EDGE = "border-r-2 !border-r-stroke";

const cleanAnswer = (text = "") =>
  text
    .replace(/\([^()]*\)|\[[^[\]]*\]/g, "")
    .replace(/<\/?[a-z]+>/gi, "")
    .replace(/\*\*/g, "")
    .replace(/_/g, "")
    .replace(/\s+/g, " ")
    .trim();

const answerFor = (question) => {
  if (question.claim && !question.tossup && !question.bonus) return cleanAnswer(question.claim.answer);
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

// The slot rules POST /packets/move enforces: any slot in the same packet, or a slot of
// the same category in another. `from` and `to` are slots ({ packetId, categoryId }).
const canMoveTo = (from, to) =>
  Boolean(to) && (from.packetId === to.packetId || (from.categoryId != null && from.categoryId === to.categoryId));

// Optimistic version of that move: the two slots trade questions, and within a packet
// their categories too.
const applyMove = (packets, source, target) => {
  const carried = (from) => ({
    questionId: from.questionId,
    question: from.question,
    ...(source.packetId === target.packetId && { categoryId: from.categoryId, category: from.category }),
  });
  return packets.map((packet) => ({
    ...packet,
    packetQuestions: packet.packetQuestions.map((pq) => {
      if (pq.id === source.id) return { ...pq, ...carried(target) };
      if (pq.id === target.id) return { ...pq, ...carried(source) };
      return pq;
    }),
  }));
};

export default function Packetizing() {
  const { tournamentId } = useParams();
  const navigate = useNavigate();
  const isEditor = useIsEditor();
  const [tournament, setTournament] = useState(null);
  const [packets, setPackets] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isPacketizing, setIsPacketizing] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [activeDrag, setActiveDrag] = useState(null); // { type, question }
  const latestMove = useRef(0);
  const gridRef = useRef(null);
  const [gridWidth, setGridWidth] = useState(0);
  const [page, setPage] = useState(0);
  const [frozenIds, setFrozenIds] = useState([]);
  const dragPager = useRef(null);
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

  // Measure the grid, and again whenever it is resized.
  const hasGrid = !isLoading && visiblePackets.length > 0;
  useLayoutEffect(() => {
    const el = gridRef.current;
    if (!hasGrid || !el) return undefined;
    const measure = () => setGridWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasGrid]);

  // Columns that fit, all one width, so a short last page doesn't stretch.
  const fit = gridWidth ? Math.max(1, Math.floor((gridWidth - ROW_HEADER) / COLUMN_MIN)) : 1;
  const columnWidth = gridWidth ? Math.max(COLUMN_MIN, Math.floor((gridWidth - ROW_HEADER) / fit)) : COLUMN_MIN;

  // Frozen packets sit on the left in packet order; the rest are paged in the columns left.
  const frozenPackets = visiblePackets.filter((p) => frozenIds.includes(p.id));
  const flowingPackets = visiblePackets.filter((p) => !frozenIds.includes(p.id));
  const pageSize = Math.max(1, fit - frozenPackets.length);
  const pageCount = Math.max(1, Math.ceil(flowingPackets.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const pagePackets = flowingPackets.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const columns = [...frozenPackets, ...pagePackets];
  const canFreezeMore = frozenPackets.length < fit - 1; // always leave a column to page
  const lastFrozenId = frozenPackets.at(-1)?.id;

  const pageBy = useCallback(
    (direction) => setPage((p) => Math.max(0, Math.min(Math.min(p, pageCount - 1) + direction, pageCount - 1))),
    [pageCount]
  );
  const toggleFrozen = (id) => setFrozenIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  const rangeLabel = pagePackets.length
    ? `Packets ${pagePackets[0].packetNumber}\u2013${pagePackets.at(-1).packetNumber} \u00b7 page ${currentPage + 1} of ${pageCount}`
    : "";

  const stopDragPaging = () => {
    clearInterval(dragPager.current);
    dragPager.current = null;
  };
  useEffect(() => stopDragPaging, []);

  // Holding a dragged question over an arrow keeps turning pages that way.
  const handleDragOver = ({ over }) => {
    stopDragPaging();
    const direction = over?.data.current?.page;
    if (direction) dragPager.current = setInterval(() => pageBy(direction), DRAG_PAGE_MS);
  };

  // grid[type][packetId][questionNumber] = packetQuestion
  const grid = useMemo(() => {
    const g = { tossup: {}, bonus: {} };
    for (const packet of visiblePackets) {
      g.tossup[packet.id] = {};
      g.bonus[packet.id] = {};
      for (const pq of packet.packetQuestions) g[pq.questionType][packet.id][pq.questionNumber] = pq;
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
    stopDragPaging();
    // The source cell may have slid out of the window mid-drag; the drag-start copy remains.
    const drag = active.data.current ?? activeDrag;
    setActiveDrag(null);
    if (!over || !drag || over.data.current?.page) return;
    const { type, packetId: fromPacket, number: fromNumber } = drag;
    const target = over.data.current;
    if (target.type !== type || (target.packetId === fromPacket && target.number === fromNumber)) return;

    const source = grid[type][fromPacket][fromNumber];
    const destination = grid[type][target.packetId]?.[target.number];
    if (!canMoveTo(source, destination)) {
      toast.info(destination
        ? `That slot is for ${destination.category?.name ?? "another category"}. Between packets, a question can only move to a slot of its own category.`
        : "There is no slot there. Re-packetize the set to create empty slots.");
      return;
    }

    const previous = packets;
    const moveId = ++latestMove.current;
    setPackets(applyMove(packets, source, destination));
    try {
      const updated = await moveQuestion({ questionId: source.questionId, packetId: target.packetId, questionNumber: target.number });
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

      {visiblePackets.length === 0 ? (
        <>
        <Legend />
        <div className="flex items-center justify-center p-12 rounded-lg border border-dashed border-stroke-light text-ink-subtle">
          {isEditor ? "No packets yet. Packetize the set to fill them." : "No packets yet."}
        </div>
        </>
      ) : (
        <DndContext
          sensors={sensors}
          onDragStart={({ active }) => setActiveDrag(active.data.current)}
          onDragOver={handleDragOver}
          onDragCancel={() => { stopDragPaging(); setActiveDrag(null); }}
          onDragEnd={handleDragEnd}
        >
        {/* The key on the left; paging at the top right, over the columns it turns. Inside
            the DndContext so the arrows take dragged questions. */}
        <div className="flex items-end justify-between gap-6">
          <Legend />
          {pageCount > 1 && (
            <div className="flex items-center gap-3 shrink-0">
              <span className="font-mono text-xs text-ink-subtle-dark whitespace-nowrap">Page {currentPage + 1} of {pageCount}</span>
              <div className="flex gap-1">
                <PageArrow direction={-1} disabled={currentPage === 0} label={rangeLabel} dragging={Boolean(activeDrag)} onPage={pageBy} />
                <PageArrow direction={1} disabled={currentPage >= pageCount - 1} label={rangeLabel} dragging={Boolean(activeDrag)} onPage={pageBy} />
              </div>
            </div>
          )}
        </div>
        {/* Pages rather than scrolling sideways; it only scrolls across if the window
            narrows below what the frozen packets need. */}
        <div ref={gridRef} className="flex-1 min-h-0 overflow-auto rounded-lg border border-solid border-stroke-light bg-white">
          <table
            className="table-fixed border-separate border-spacing-0 border-0 text-sm"
            style={{ width: ROW_HEADER + columns.length * columnWidth }}
          >
            <colgroup>
              <col style={{ width: ROW_HEADER }} />
              {columns.map((packet) => <col key={packet.id} style={{ width: columnWidth }} />)}
            </colgroup>
            <thead>
              <tr>
                <th className={cn(CELL, STICKY_TOP, "left-0 z-30 bg-canvas")} />
                {columns.map((packet) => {
                  const frozen = frozenIds.includes(packet.id);
                  return (
                    <th
                      key={packet.id}
                      className={cn(CELL, STICKY_TOP, "bg-canvas pl-3 pr-1.5 py-1.5 text-left font-normal", packet.id === lastFrozenId && FROZEN_EDGE)}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate">
                          <span className="font-mono text-xs text-ink-subtle-dark">PACKET</span>{" "}
                          <span className="text-ink">{packet.packetNumber}</span>
                        </span>
                        <FreezeToggle
                          number={packet.packetNumber}
                          frozen={frozen}
                          disabled={!frozen && !canFreezeMore}
                          onToggle={() => toggleFrozen(packet.id)}
                        />
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {TYPES.map(({ key, label, short }) => (
                <Fragment key={key}>
                  <tr>
                    <th className={cn(CELL, STICKY_LEFT, "bg-primary-light px-3 py-1.5 text-left font-mono text-xs font-normal text-primary-dark")}>
                      {label.toUpperCase()}
                    </th>
                    {frozenPackets.length > 0 && (
                      <td className={cn(CELL, "bg-primary-light", FROZEN_EDGE)} colSpan={frozenPackets.length} />
                    )}
                    {pagePackets.length > 0 && <td className={cn(CELL, "bg-primary-light")} colSpan={pagePackets.length} />}
                  </tr>
                  {Array.from({ length: rowCounts[key] }, (_, i) => i + 1).map((number) => (
                    <tr key={`${key}-${number}`}>
                      <th className={cn(CELL, STICKY_LEFT, "bg-canvas px-3 py-2 text-left font-mono text-xs font-normal text-ink-subtle-dark whitespace-nowrap")}>
                        {short} {number}
                      </th>
                      {columns.map((packet) => (
                        <td key={packet.id} className={cn(CELL, packet.id === lastFrozenId && FROZEN_EDGE)}>
                          <Slot
                            type={key}
                            packetId={packet.id}
                            number={number}
                            category={grid[key][packet.id]?.[number]?.category?.name}
                            accepts={activeDrag?.type === key && canMoveTo(activeDrag, grid[key][packet.id]?.[number])}
                          >
                            {grid[key][packet.id]?.[number]?.question && (
                              <QuestionCell
                                canMove={isEditor}
                                type={key}
                                packetId={packet.id}
                                number={number}
                                categoryId={grid[key][packet.id][number].categoryId}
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

// Turns the page of packets. While a question is being dragged it is also a drop target:
// holding the question over it keeps turning pages, so every packet stays reachable.
function PageArrow({ direction, disabled, label, dragging, onPage }) {
  const { setNodeRef, isOver } = useDroppable({ id: `page:${direction}`, data: { page: direction }, disabled });
  const Icon = direction < 0 ? ChevronLeft : ChevronRight;
  const name = direction < 0 ? "Previous page" : "Next page";
  // Button doesn't forward refs, so the wrapper is the drop target.
  return (
    <span ref={setNodeRef} className="inline-flex">
    <Button
      variant="outline"
      size="icon"
      aria-label={`${name} (${label})`}
      title={`${name} \u00b7 ${label}`}
      disabled={disabled}
      onClick={() => onPage(direction)}
      className={cn("cursor-pointer", dragging && !disabled && "ring-2 ring-primary", isOver && "bg-primary-light")}
    >
      <Icon className="size-4" />
    </Button>
    </span>
  );
}

// Freezes a packet: it moves to the left edge and stays there on every page.
function FreezeToggle({ number, frozen, disabled, onToggle }) {
  const label = frozen
    ? `Unfreeze packet ${number}`
    : disabled
      ? "No room to freeze another packet"
      : `Freeze packet ${number}: keep it on the left as you change pages`;
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      aria-pressed={frozen}
      aria-label={frozen ? `Unfreeze packet ${number}` : `Freeze packet ${number}`}
      title={label}
      disabled={disabled}
      onClick={onToggle}
      className={frozen ? "text-primary" : "text-ink-faint hover:text-ink"}
    >
      <Pin className={cn("size-3.5", frozen && "fill-current")} />
    </Button>
  );
}

// A drop target for one slot. While dragging, the slots that can take the question are
// highlighted.
function Slot({ type, packetId, number, category, accepts, children }) {
  const { setNodeRef, isOver } = useDroppable({ id: `${type}:${packetId}:${number}`, data: { type, packetId, number } });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "relative w-full h-14",
        accepts && "slot-accepts after:absolute after:inset-0 after:bg-[rgba(82,26,241,0.07)] after:pointer-events-none after:content-['']",
        accepts && isOver && "after:ring-2 after:ring-inset after:ring-primary"
      )}
    >
      {children ?? (
        <div className="flex flex-col justify-between w-full h-full px-3 py-2 box-border text-ink-faint">
          <span>&mdash;</span>
          <span className="truncate font-mono text-[11px]">{category}</span>
        </div>
      )}
    </div>
  );
}

function QuestionCell({ type, packetId, number, categoryId, question, onOpen, canMove }) {
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({
    id: `question:${question.id}`,
    data: { type, packetId, number, categoryId, questionId: question.id, question },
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
        "flex flex-col items-start justify-between gap-1 w-full h-14 px-3 py-2 box-border m-0",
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
    <div className="flex flex-col gap-1 min-w-0 font-mono text-xs text-ink-subtle-dark">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="flex items-center gap-1.5"><span className="inline-block size-3 rounded-sm bg-claim" /> claimed</span>
        <span className="flex items-center gap-1.5"><span className="inline-block size-3 rounded-sm bg-status-blue" /> written</span>
        <span className="flex items-center gap-1.5"><span className="inline-block size-3 rounded-sm bg-status-green" /> edited / proofread</span>
        <span className="flex items-center gap-1.5"><span className="inline-block w-3 text-center text-ink-faint">&mdash;</span> empty slot</span>
      </div>
      <span>Drag a question to move it; drop on another to swap.</span>
    </div>
  );
}
