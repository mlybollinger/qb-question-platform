import { Fragment, forwardRef, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { DndContext, DragOverlay, MeasuringStrategy, PointerSensor, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";
import { ChevronLeft, ChevronRight, Download, Pin, Shuffle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { claimPacketSlot, exportPackets, getPackets, getTournament, moveQuestion, packetizeTournament } from "../lib/api";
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

// The grid is a carousel of packet columns: as many as fit at COLUMN_MIN or wider, beside
// the ROW_HEADER column of slot labels. Frozen packets take columns on the left and stay
// put; the rest slide under them (a transform, never a sideways scroll, so there is no
// horizontal scrollbar) and come to rest on a column edge.
const COLUMN_MIN = 192;
const ROW_HEADER = 64;
// While a question is dragged onto an arrow, the carousel steps one column this often.
const DRAG_STEP_MS = 350;
// A trackpad swipe settles this long after its last wheel event (momentum included).
const SWIPE_SETTLE_MS = 140;
// How far past a column edge a swipe must carry to settle on the next column.
const SWIPE_COMMIT = 0.15;
const SLIDE = "transform 240ms cubic-bezier(0.22, 1, 0.36, 1)";
// Arrow-key steps are quicker, so holding a key down glides along.
const KEY_SLIDE = "transform 110ms cubic-bezier(0.22, 1, 0.36, 1)";
// Sliding cells read their offset from the table, so a swipe restyles one element and
// re-renders nothing.
const SLIDING_CELL = { transform: "translateX(var(--carousel-x, 0px))", transition: "var(--carousel-t, none)" };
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
  const tableRef = useRef(null);
  const [index, setIndex] = useState(0); // first sliding column in view
  const [frozenIds, setFrozenIds] = useState([]);
  const dragStepper = useRef(null);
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

  // Columns that fit, all one width, filling the grid.
  const fit = gridWidth ? Math.max(1, Math.floor((gridWidth - ROW_HEADER) / COLUMN_MIN)) : 1;
  const columnWidth = gridWidth ? Math.max(COLUMN_MIN, Math.floor((gridWidth - ROW_HEADER) / fit)) : COLUMN_MIN;

  // Frozen packets sit on the left in packet order; the rest slide in the columns left over.
  const frozenPackets = visiblePackets.filter((p) => frozenIds.includes(p.id));
  const slidingPackets = visiblePackets.filter((p) => !frozenIds.includes(p.id));
  const inView = Math.max(1, fit - frozenPackets.length); // sliding columns on screen
  const maxIndex = Math.max(0, slidingPackets.length - inView);
  const first = Math.min(index, maxIndex);
  const shownSliding = slidingPackets.slice(first, first + inView);
  const columns = [...frozenPackets, ...slidingPackets];
  const canFreezeMore = frozenPackets.length < fit - 1; // always leave a column to slide
  const lastFrozenId = frozenPackets.at(-1)?.id;
  const slideIndex = (packetId) => slidingPackets.findIndex((p) => p.id === packetId);

  const step = useCallback(
    (direction) => setIndex((i) => Math.max(0, Math.min(Math.min(i, maxIndex) + direction, maxIndex))),
    [maxIndex]
  );
  const toggleFrozen = (id) => setFrozenIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  const rangeLabel = shownSliding.length
    ? `Packets ${shownSliding[0].packetNumber}\u2013${shownSliding.at(-1).packetNumber} of ${slidingPackets.length}`
    : "";

  // Where the carousel sits, in px; written straight to the table, not through state.
  const offset = useRef(0);
  const placeCarousel = useCallback((px, transition) => {
    offset.current = px;
    const table = tableRef.current;
    if (!table) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    table.style.setProperty("--carousel-x", `${-px}px`);
    table.style.setProperty("--carousel-t", transition && !reduceMotion ? transition : "none");
  }, []);
  const keyStep = useRef(false); // the next move came from the keyboard
  useLayoutEffect(() => {
    placeCarousel(first * columnWidth, keyStep.current ? KEY_SLIDE : SLIDE);
    keyStep.current = false;
  }, [first, columnWidth, placeCarousel]);

  // Trackpad: a horizontal swipe moves the columns with the fingers, then settles on a
  // column edge once the swipe (and its momentum) ends. Shift + wheel does the same.
  // Vertical scrolling is left alone.
  const carousel = useRef({ columnWidth, maxIndex });
  carousel.current = { columnWidth, maxIndex };
  useEffect(() => {
    const el = gridRef.current;
    if (!hasGrid || !el) return undefined;
    let settle = null;
    let swipeStart = 0;
    const onWheel = (e) => {
      const dx = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
      if (!dx) return;
      e.preventDefault(); // also keeps the swipe from turning into browser back/forward
      const { columnWidth: width, maxIndex: last } = carousel.current;
      if (settle === null) swipeStart = offset.current;
      placeCarousel(Math.max(0, Math.min(offset.current + dx, last * width)), null);
      clearTimeout(settle);
      settle = setTimeout(() => {
        settle = null;
        const at = offset.current / width;
        const base = Math.floor(at);
        const moved = offset.current - swipeStart;
        const next = moved > 0 ? base + (at - base > SWIPE_COMMIT ? 1 : 0)
          : moved < 0 ? base + (at - base > 1 - SWIPE_COMMIT ? 1 : 0)
          : Math.round(at);
        const settled = Math.max(0, Math.min(next, last));
        setIndex(settled);
        placeCarousel(settled * width, SLIDE);
      }, SWIPE_SETTLE_MS);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      clearTimeout(settle);
    };
  }, [hasGrid, placeCarousel]);

  // Arrow keys step a column while focus is in the grid; Home and End go to either end.
  const handleGridKeyDown = (e) => {
    if (e.target.closest("input, textarea, select, [contenteditable='true']")) return;
    const moves = { ArrowLeft: () => step(-1), ArrowRight: () => step(1), Home: () => setIndex(0), End: () => setIndex(maxIndex) };
    if (!moves[e.key]) return;
    e.preventDefault();
    keyStep.current = true;
    moves[e.key]();
  };

  // Tabbing to a question in a column out of view brings that column in.
  const handleGridFocus = (e) => {
    const col = Number(e.target.closest("[data-slide]")?.dataset.slide);
    if (Number.isNaN(col)) return;
    if (col < first) setIndex(col);
    else if (col >= first + inView) setIndex(col - inView + 1);
  };

  const stopDragStepping = () => {
    clearInterval(dragStepper.current);
    dragStepper.current = null;
  };
  useEffect(() => stopDragStepping, []);

  // Holding a dragged question over an arrow keeps the carousel stepping that way.
  const handleDragOver = ({ over }) => {
    stopDragStepping();
    const direction = over?.data.current?.page;
    if (direction) dragStepper.current = setInterval(() => step(direction), DRAG_STEP_MS);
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
    stopDragStepping();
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

  // Claims a tossup into an empty slot. Returns whether the claim box can close.
  const claimSlot = async (packetId, questionNumber, answer) => {
    try {
      const slot = await claimPacketSlot({ packetId, questionNumber, answer });
      setPackets((current) => current.map((packet) => (packet.id !== packetId ? packet : {
        ...packet,
        packetQuestions: packet.packetQuestions.map((pq) => (pq.id === slot.id ? slot : pq)),
      })));
      // The claim box is gone; keep the arrow keys working on the grid.
      gridRef.current?.focus({ preventScroll: true });
      return true;
    } catch (err) {
      toast.error(`Couldn't claim "${answer}": ${err.message}`);
      // Someone else has the slot: show who.
      if (err.status === 409) load();
      return false;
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
          onDragCancel={() => { stopDragStepping(); setActiveDrag(null); }}
          onDragEnd={handleDragEnd}
          // Columns slide during a drag, so drop targets are re-measured as they move; and
          // the grid must never auto-scroll sideways.
          measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
          autoScroll={{ threshold: { x: 0, y: 0.2 } }}
        >
        {/* The key on the left; the arrows at the top right. Inside the DndContext so the
            arrows take dragged questions. */}
        <div className="flex items-end justify-between gap-6">
          <Legend />
          {maxIndex > 0 && (
            <div className="flex gap-1 shrink-0">
              <PageArrow direction={-1} disabled={first === 0} label={rangeLabel} dragging={Boolean(activeDrag)} onPage={step} />
              <PageArrow direction={1} disabled={first >= maxIndex} label={rangeLabel} dragging={Boolean(activeDrag)} onPage={step} />
            </div>
          )}
        </div>
        <div className="relative flex-1 min-h-0 overflow-hidden rounded-lg border border-solid border-stroke-light bg-white">
        {/* Scrolls down only. Focusable, so arrow keys move the carousel. */}
        <div
          ref={gridRef}
          tabIndex={0}
          role="region"
          aria-label={`Packets grid, ${rangeLabel}. Left and right arrow keys move between packets.`}
          onKeyDown={handleGridKeyDown}
          onFocus={handleGridFocus}
          onScroll={(e) => { if (e.currentTarget.scrollLeft) e.currentTarget.scrollLeft = 0; }}
          className="h-full overflow-y-auto overflow-x-hidden overscroll-x-none outline-none"
        >
          <table
            ref={tableRef}
            className="table-fixed border-separate border-spacing-0 border-0 text-sm"
            style={{ width: ROW_HEADER + columns.length * columnWidth }}
          >
            <colgroup>
              <col style={{ width: ROW_HEADER }} />
              {columns.map((packet) => <col key={packet.id} style={{ width: columnWidth }} />)}
            </colgroup>
            <thead>
              <tr>
                <th className={cn(CELL, STICKY_TOP, "left-0 z-40 bg-canvas")} />
                {columns.map((packet) => {
                  const frozen = frozenIds.includes(packet.id);
                  return (
                    <th
                      key={packet.id}
                      data-slide={frozen ? undefined : slideIndex(packet.id)}
                      style={frozen ? undefined : SLIDING_CELL}
                      className={cn(CELL, STICKY_TOP, "bg-canvas pl-3 pr-1.5 py-1.5 text-left font-normal", frozen && "z-30", packet.id === lastFrozenId && FROZEN_EDGE)}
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
                      <td className={cn(CELL, "relative z-[1] bg-primary-light", FROZEN_EDGE)} colSpan={frozenPackets.length} />
                    )}
                    {slidingPackets.length > 0 && <td className={cn(CELL, "bg-primary-light")} colSpan={slidingPackets.length} />}
                  </tr>
                  {Array.from({ length: rowCounts[key] }, (_, i) => i + 1).map((number) => (
                    <tr key={`${key}-${number}`}>
                      <th className={cn(CELL, STICKY_LEFT, "bg-canvas px-3 py-2 text-left font-mono text-xs font-normal text-ink-subtle-dark whitespace-nowrap")}>
                        {short} {number}
                      </th>
                      {columns.map((packet) => {
                        const frozen = frozenIds.includes(packet.id);
                        const slide = frozen ? -1 : slideIndex(packet.id);
                        return (
                        <td
                          key={packet.id}
                          data-slide={frozen ? undefined : slide}
                          style={frozen ? undefined : SLIDING_CELL}
                          // Frozen cells are opaque and above, so sliding cells pass under them.
                          className={cn(CELL, frozen && "relative z-[1] bg-page", packet.id === lastFrozenId && FROZEN_EDGE)}
                        >
                          <Slot
                            type={key}
                            packetId={packet.id}
                            number={number}
                            // Out of view (under the frozen columns or past the edge): no drops.
                            offscreen={!frozen && (slide < first || slide >= first + inView)}
                            category={grid[key][packet.id]?.[number]?.category?.name}
                            accepts={activeDrag?.type === key && canMoveTo(activeDrag, grid[key][packet.id]?.[number])}
                            onClaim={key === "tossup" && grid[key][packet.id]?.[number]?.categoryId != null
                              ? (answer) => claimSlot(packet.id, number, answer)
                              : undefined}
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
                        );
                      })}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
        </div>
        <DragOverlay dropAnimation={null}>
          {activeDrag && <CellCard question={activeDrag.question} className="shadow-lg ring-2 ring-primary cursor-grabbing" />}
        </DragOverlay>
        </DndContext>
      )}
    </div>
  );
}

// Steps the carousel one packet. While a question is being dragged it is also a drop
// target: holding the question over it keeps stepping, so every packet stays reachable.
function PageArrow({ direction, disabled, label, dragging, onPage }) {
  const { setNodeRef, isOver } = useDroppable({ id: `page:${direction}`, data: { page: direction }, disabled });
  const Icon = direction < 0 ? ChevronLeft : ChevronRight;
  const name = direction < 0 ? "Previous packet" : "Next packet";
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
// highlighted. An empty slot with `onClaim` can be typed in.
function Slot({ type, packetId, number, category, accepts, offscreen, onClaim, children }) {
  const { setNodeRef, isOver } = useDroppable({ id: `${type}:${packetId}:${number}`, data: { type, packetId, number }, disabled: offscreen });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "relative w-full h-14",
        accepts && "slot-accepts after:absolute after:inset-0 after:bg-[rgba(82,26,241,0.07)] after:pointer-events-none after:content-['']",
        accepts && isOver && "after:ring-2 after:ring-inset after:ring-primary"
      )}
    >
      {children || (onClaim ? <ClaimCell category={category} onClaim={onClaim} /> : (
        <div className="flex flex-col justify-between w-full h-full px-3 py-2 box-border text-ink-faint">
          <span>&mdash;</span>
          <span className="truncate font-mono text-[11px]">{category}</span>
        </div>
      ))}
    </div>
  );
}

// An empty tossup slot. Click it (or press Enter on it) and type an answer: Enter claims
// the tossup, Escape cancels. Clicking away keeps an answer already typed.
function ClaimCell({ category, onClaim }) {
  const [open, setOpen] = useState(false);
  const [answer, setAnswer] = useState("");
  const [saving, setSaving] = useState(false);
  const inputRef = useRef(null);
  const buttonRef = useRef(null);

  const close = () => { setOpen(false); setAnswer(""); };

  const submit = async (e) => {
    e.preventDefault();
    const trimmed = answer.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    const claimed = await onClaim(trimmed);
    setSaving(false);
    if (!claimed) inputRef.current?.focus();
  };

  const handleKeyDown = (e) => {
    if (e.key !== "Escape" || saving) return;
    close();
    // Back to the cell once it has replaced the box.
    requestAnimationFrame(() => buttonRef.current?.focus());
  };

  if (!open) {
    return (
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Claim this ${category ?? ""} tossup`}
        title="Click and type an answer to claim this tossup"
        className="group flex flex-col items-start justify-between w-full h-full m-0 px-3 py-2 box-border border-0 rounded-none bg-transparent text-left text-ink-faint cursor-text hover:bg-primary-light/60"
      >
        <span className="group-hover:hidden group-focus-visible:hidden">&mdash;</span>
        <span className="hidden text-ink-subtle group-hover:inline group-focus-visible:inline">Claim tossup</span>
        <span className="w-full truncate font-mono text-[11px]">{category}</span>
      </button>
    );
  }

  return (
    <form
      onSubmit={submit}
      data-slot="claim-form"
      className="flex flex-col justify-between w-full h-full m-0 px-3 py-2 box-border bg-white ring-2 ring-inset ring-primary"
    >
      <input
        ref={inputRef}
        autoFocus
        value={answer}
        onChange={(e) => setAnswer(e.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={() => { if (!answer.trim()) close(); }}
        readOnly={saving}
        placeholder="Answer"
        aria-label={`Answer for the ${category ?? ""} tossup you are claiming`}
        className="w-full min-w-0 p-0 border-0 bg-transparent font-medium text-ink outline-none"
      />
      <span className="truncate font-mono text-[11px] text-ink-subtle-dark">{saving ? "Claiming..." : category}</span>
    </form>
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
      <span>Click an empty tossup slot and type an answer to claim it. Drag a question to move it; drop on another to swap.</span>
    </div>
  );
}
