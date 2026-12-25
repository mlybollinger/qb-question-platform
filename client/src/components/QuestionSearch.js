import { Menu } from "@base-ui/react";
import { ChevronDown, Copy, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { toast } from "react-toastify";
import { AuthorTag } from "@/components/AuthorTag";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Combobox, ComboboxChip, ComboboxChips, ComboboxChipsInput, ComboboxContent,
  ComboboxEmpty, ComboboxItem, ComboboxList, ComboboxValue, useComboboxAnchor,
} from "@/components/ui/combobox";
import { cn } from "@/lib/utils";
import { getMembers, searchQuestions, updateQuestion } from "../lib/api";
import { useIsEditor } from "../context/tournamentContext";
import { countCharacters, questionToText } from "../lib/format";
import { renderMarkup } from "../lib/markup";

const TYPES = [["tossup", "Tossup"], ["bonus", "Bonus"]];
// "written" reads as "Unedited" among the filters.
const STATUSES = [["written", "Unedited"], ["edited", "Edited"], ["proofread", "Proofread"]];
const NEXT_STATUS = { written: "edited", edited: "proofread" };

/** The search box. Searches on Enter or the icon; emptying it ends the search. */
export function SearchBar() {
  const [params, setParams] = useSearchParams();
  const query = params.get("q") ?? "";
  const [text, setText] = useState(query);
  useEffect(() => { setText(query); }, [query]);

  const change = (value) => {
    setText(value);
    if (!value && query) setParams({});
  };

  const submit = (e) => {
    e.preventDefault();
    const q = text.trim();
    if (!q) return setParams({});
    const next = new URLSearchParams(params);
    next.set("q", q);
    // Searching again for the same thing re-runs it without adding a history entry.
    setParams(next, { replace: q === query });
  };

  return (
    <form role="search" onSubmit={submit} className="box-border flex h-11 w-full items-center rounded-lg border border-solid border-border bg-white pl-3 pr-1 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
      <input
        type="search"
        value={text}
        onChange={(e) => change(e.target.value)}
        placeholder="Search this set"
        aria-label="Search questions and answers in this set"
        maxLength={200}
        className="m-0 h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-base shadow-none outline-none"
      />
      <Button type="submit" variant="ghost" size="icon" className="cursor-pointer border-0 bg-transparent" aria-label="Search">
        <Search />
      </Button>
    </form>
  );
}

function Check({ label, checked, onChange }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm text-ink">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="m-0 size-4 cursor-pointer opacity-100 [position:static] [pointer-events:auto] accent-[var(--primary-color)] [appearance:auto]"
      />
      {label}
    </label>
  );
}

function MultiSelect({ label, options, selectedIds, onChange }) {
  const anchor = useComboboxAnchor();
  const selected = options.filter((o) => selectedIds.includes(o.id));
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-sm text-ink">{label}</span>
      <Combobox
        multiple
        items={options}
        value={selected}
        onValueChange={(next) => onChange(next.map((o) => o.id))}
        itemToStringLabel={(o) => o.name}
        isItemEqualToValue={(a, b) => a.id === b.id}
      >
        <ComboboxChips ref={anchor} className="border-solid bg-white">
          <ComboboxValue>
            {(chosen) => (
              <>
                {chosen.map((o) => <ComboboxChip key={o.id}>{o.name}</ComboboxChip>)}
                <ComboboxChipsInput
                  aria-label={label}
                  placeholder={chosen.length ? "" : "All"}
                  className="m-0 h-6 border-0 bg-transparent p-0 shadow-none"
                />
              </>
            )}
          </ComboboxValue>
        </ComboboxChips>
        <ComboboxContent anchor={anchor}>
          <ComboboxEmpty>No matches.</ComboboxEmpty>
          <ComboboxList>
            {(o) => <ComboboxItem key={o.id} value={o} className={o.depth ? "pl-5" : undefined}>{o.name}</ComboboxItem>}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </div>
  );
}

// Categories in tree order, each group followed by its subcategories.
const flatten = (node, depth = 0) =>
  (node.children ?? []).flatMap((c) => [{ id: c.id, name: c.name, depth }, ...flatten(c, depth + 1)]);

/** Filters and result cards for the search in the URL. */
export function SearchResults({ categoryTree }) {
  const { tournamentId } = useParams();
  const [params, setParams] = useSearchParams();
  const [members, setMembers] = useState([]);
  const [state, setState] = useState({ loading: true });
  const search = params.toString();

  useEffect(() => {
    getMembers(tournamentId).then(setMembers).catch(console.error);
  }, [tournamentId]);

  // `params` rather than the string: submitting the same search again makes a new
  // object, so it runs again.
  useEffect(() => {
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: null }));
    searchQuestions(tournamentId, Object.fromEntries(params))
      .then((data) => { if (!cancelled) setState({ ...data, loading: false }); })
      .catch((error) => { if (!cancelled) setState({ error, loading: false }); });
    return () => { cancelled = true; };
  }, [tournamentId, params]);

  // A parameter that is absent means "all", so only narrowed filters appear in the URL.
  const setFilter = (key, value) => {
    const next = new URLSearchParams(search);
    if (value === null) next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
  };

  const checked = (key, all) => params.get(key)?.split(",").filter(Boolean) ?? all.map(([v]) => v);
  const typeBoxes = (key, all) => all.map(([value, label]) => (
    <Check
      key={value}
      label={label}
      checked={checked(key, all).includes(value)}
      onChange={(on) => {
        const next = all.map(([v]) => v).filter((v) => (v === value ? on : checked(key, all).includes(v)));
        setFilter(key, next.length === all.length ? null : next.join(","));
      }}
    />
  ));

  const ids = (key) => (params.get(key)?.split(",") ?? []).map(Number);
  const setIds = (key) => (next) => setFilter(key, next.length ? next.join(",") : null);

  const setStatus = async (id, status) => {
    try {
      await updateQuestion(id, { status });
      // The card stays, even if the filters no longer cover it, until the next search.
      setState((s) => ({ ...s, results: s.results.map((q) => (q.id === id ? { ...q, status } : q)) }));
      toast.success(`Marked ${status}`);
    } catch (err) {
      toast.error(`Could not change status: ${err.message}`);
    }
  };

  const { results = [], commonWordsOnly, loading, error } = state;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-2">
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {typeBoxes("types", TYPES)}
          <Check label="Answerline only" checked={params.get("answerOnly") === "true"} onChange={(on) => setFilter("answerOnly", on ? "true" : null)} />
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-2">{typeBoxes("statuses", STATUSES)}</div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <MultiSelect label="Category" options={flatten(categoryTree)} selectedIds={ids("categoryIds")} onChange={setIds("categoryIds")} />
        <MultiSelect
          label="Author"
          options={members.map((m) => ({ id: m.id, name: `${m.firstName} ${m.lastName}` }))}
          selectedIds={ids("authorIds")}
          onChange={setIds("authorIds")}
        />
      </div>

      <p className="m-0 text-ink" role="status">
        {loading ? "Searching…"
          : error ? `Search failed: ${error.message}`
          : commonWordsOnly ? "Your search only contains common words, try adding another."
          : `${results.length} ${results.length === 1 ? "result" : "results"}`}
      </p>

      {!loading && !error && results.map((question) => (
        <ResultCard key={question.id} question={question} tournamentId={tournamentId} onStatus={setStatus} />
      ))}
    </div>
  );
}

function Answer({ text }) {
  return (
    <p className="m-0 flex items-baseline gap-2">
      <span className="shrink-0 rounded bg-canvas px-2 py-0.5 text-sm">ANSWER:</span>
      <span className="min-w-0">{renderMarkup(text)}</span>
    </p>
  );
}

function ResultCard({ question, tournamentId, onStatus }) {
  const { id, tossup, bonus, author, category, status } = question;
  const isEditor = useIsEditor();
  const text = questionToText(question);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Question text copied");
    } catch {
      toast.error("Could not copy: your browser blocked clipboard access");
    }
  };

  return (
    <article className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-4 text-sm text-ink-subtle-dark">
        <span>
          {category.name} <AuthorTag author={author} />
          {question._count?.comments > 0 && ` • ${question._count.comments} ${question._count.comments === 1 ? "comment" : "comments"}`}
        </span>
        <span className="tabular-nums">Characters: {countCharacters(text)}</span>
      </div>
      <Card className="gap-0 py-0">
        <Link
          to={`/tournament/${tournamentId}/editor/${id}`}
          aria-label="Open in editor"
          className="flex flex-col gap-3 px-4 py-4 font-['Times_New_Roman',serif] text-ink no-underline hover:bg-primary-light/40 hover:text-ink"
        >
          {tossup && (
            <>
              <p className="m-0 whitespace-pre-line">{renderMarkup(tossup.questionText)}</p>
              <Answer text={tossup.answer} />
            </>
          )}
          {bonus && (
            <>
              {bonus.bonusLeadin && <p className="m-0">{renderMarkup(bonus.bonusLeadin)}</p>}
              {bonus.parts.map((part) => (
                <div key={part.id} className="flex flex-col gap-1">
                  <p className="m-0">{renderMarkup(part.text)}</p>
                  <Answer text={part.answer} />
                </div>
              ))}
            </>
          )}
        </Link>
      </Card>
      <div className="flex items-center justify-between gap-4">
        <Button variant="outline" size="sm" className="cursor-pointer" onClick={copy}>
          <Copy />
          Copy question
        </Button>
        {isEditor
          ? <StatusButton status={status} onChange={(next) => onStatus(id, next)} />
          : <span className="text-sm capitalize text-ink-subtle-dark">{status}</span>}
      </div>
    </article>
  );
}

// Main button moves the question one step on; the arrow picks any status.
function StatusButton({ status, onChange }) {
  const next = NEXT_STATUS[status];
  return (
    <div data-slot="split-button" className="flex items-center gap-px">
      <Button size="sm" className="cursor-pointer rounded-r-none" disabled={!next} onClick={() => onChange(next)}>
        {next ? `Mark ${next}` : "Proofread"}
      </Button>
      <Menu.Root>
        {/* A plain trigger: the menu needs a ref, which Button doesn't forward. */}
        <Menu.Trigger data-slot="button" data-variant="default" className={cn(buttonVariants({ size: "icon-sm" }), "cursor-pointer rounded-l-none")} aria-label={`Change status (now ${status})`}>
          <ChevronDown />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner align="end" sideOffset={4} className="z-50">
            <Menu.Popup className="min-w-36 rounded-lg bg-popover p-1 text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10">
              {STATUSES.map(([value]) => (
                <Menu.Item
                  key={value}
                  disabled={value === status}
                  onClick={() => onChange(value)}
                  className={cn("cursor-pointer rounded-md px-2 py-1 capitalize outline-none data-[highlighted]:bg-accent", value === status && "cursor-default opacity-50")}
                >
                  {value}
                </Menu.Item>
              ))}
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </div>
  );
}
