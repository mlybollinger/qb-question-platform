import { ChevronRight } from "lucide-react";
import { CategoryCard } from "@/components/CategoryCard";
import { SearchBar, SearchResults } from "@/components/QuestionSearch";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { useCallback, useEffect, useState } from "react";
import { getTournament, getTournamentCategoryTree } from "../lib/api";
import { useParams, useSearchParams } from "react-router-dom";

// Which subcategory cards are open, kept per set for the browser session
// so coming back from the editor leaves the page as you left it.
function useExpanded(tournamentId) {
  const key = `allQuestions:${tournamentId}:expanded`;
  const [expanded, setExpanded] = useState(() => {
    try { return new Set(JSON.parse(sessionStorage.getItem(key)) ?? []); } catch { return new Set(); }
  });
  useEffect(() => { sessionStorage.setItem(key, JSON.stringify([...expanded])); }, [key, expanded]);
  const setMany = (ids, open) => setExpanded((prev) => {
    const next = new Set(prev);
    ids.forEach((id) => (open ? next.add(id) : next.delete(id)));
    return next;
  });
  return [expanded, setMany];
}

function useMediaQuery(query) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const onChange = () => setMatches(list.matches);
    list.addEventListener("change", onChange);
    return () => list.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}

const slotsNeeded = (subcat, type, numPackets) =>
  (subcat.tournamentCategories?.[0]?.[type] ?? 0) * numPackets;

export default function AllQuestions() {
  const [categoryTree, setCategoryTree] = useState([]);
  const { tournamentId } = useParams();

  const [isLoading, setIsLoading] = useState(true);
  const [numPackets, setNumPackets] = useState(0);
  const [error, setError] = useState(null);
  const [expanded, setMany] = useExpanded(tournamentId);
  const twoColumns = useMediaQuery("(min-width: 1024px)");

  // A search lives in the URL, so Back from the editor returns to the results.
  const [searchParams] = useSearchParams();
  const searching = Boolean(searchParams.get("q"));

  const fetchData = useCallback(async () => {
      try {
        const [tree, tournament] = await Promise.all([
          getTournamentCategoryTree(tournamentId),
          getTournament(tournamentId),
        ]);
        setNumPackets(tournament.numberOfPackets ?? 0);
        setCategoryTree(tree);
      } catch (err) {
        console.error(err)
        setError(err)
      } finally {
        setIsLoading(false)
      }
  }, [tournamentId]);

  // Runs again on leaving a search, where statuses may have changed. A search opened
  // from its URL also needs this, for the category filter.
  useEffect(() => { fetchData(); }, [fetchData, searching]);

  if (!searching && isLoading) return <div>Loading...</div>;
  if (!searching && error) return <div>Failed to load questions.</div>;

  const categories = categoryTree.children ?? [];
  const allIds = categories.flatMap((c) => (c.children ?? []).map((s) => s.id));
  const allOpen = allIds.length > 0 && allIds.every((id) => expanded.has(id));

  if (searching) {
    return (
      <div className="flex w-full max-w-[800px] flex-col gap-4 pb-8">
        <h2 className="m-0">All Questions</h2>
        <SearchBar />
        <SearchResults categoryTree={categoryTree} />
      </div>
    );
  }

  return (
    <div className="flex w-full flex-col gap-6 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex flex-col gap-2">
          <h2 className="m-0">All Questions</h2>
          <AnswerLegend />
        </div>
        <Button variant="outline" className="cursor-pointer" onClick={() => setMany(allIds, !allOpen)}>
          {allOpen ? "Collapse all" : "Expand all"}
        </Button>
      </div>

      <div className="max-w-[800px]">
        <SearchBar />
      </div>

      {/* Two independent columns, categories alternating left and right, so opening
          a category only lengthens its own column. One column on narrow screens. */}
      <div className="grid grid-cols-1 items-start gap-x-6 lg:grid-cols-2">
      {(twoColumns ? [categories.filter((_, i) => i % 2 === 0), categories.filter((_, i) => i % 2 === 1)] : [categories]).map((column, i) => (
      <div key={i} className="flex min-w-0 flex-col gap-8">
      {column.map((category) => {
        const subcats = category.children ?? [];
        const ids = subcats.map((s) => s.id);
        const categoryOpen = ids.length > 0 && ids.every((id) => expanded.has(id));
        return (
          <section key={category.id ?? category.name} className="flex flex-col gap-2">
            {/* Clicking the category name opens or closes all of its cards. */}
            <button
              type="button"
              onClick={() => setMany(ids, !categoryOpen)}
              aria-expanded={categoryOpen}
              className="flex w-fit cursor-pointer items-center gap-1.5 border-0 bg-transparent px-0 py-1 text-sm font-semibold uppercase tracking-wide text-ink-subtle-dark hover:text-ink"
            >
              <ChevronRight aria-hidden="true" className={cn("size-3.5 transition-transform motion-reduce:transition-none", categoryOpen && "rotate-90")} />
              {category.name}
            </button>
            {subcats.map((subcat) => (
              <CategoryCard
                key={subcat.id ?? subcat.name}
                categoryId={subcat.id}
                name={subcat.name}
                questions={subcat.questions ?? []}
                tossupsNeeded={slotsNeeded(subcat, "numTossups", numPackets)}
                bonusesNeeded={slotsNeeded(subcat, "numBonuses", numPackets)}
                expanded={expanded.has(subcat.id)}
                onToggle={() => setMany([subcat.id], !expanded.has(subcat.id))}
                onClaimed={fetchData}
              />
            ))}
          </section>
        );
      })}
      </div>
      ))}
      </div>
    </div>
  )
}

// Explains the answer chip colors used in CategoryCard.
function AnswerLegend() {
  const items = [
    { label: "Claimed", swatch: "bg-claim" },
    { label: "Written", swatch: "bg-status-blue" },
    { label: "Edited / proofread", swatch: "bg-primary" },
  ];
  return (
    <div className="flex items-center gap-4 text-sm text-muted-foreground" aria-label="Answer colors">
      {items.map(({ label, swatch }) => (
        <span key={label} className="flex items-center gap-1.5">
          <span className={`inline-block size-3 rounded-sm ${swatch}`} aria-hidden="true" />
          {label}
        </span>
      ))}
    </div>
  );
}
