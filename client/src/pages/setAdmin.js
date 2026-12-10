import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { X } from "lucide-react";
import { toast } from "react-toastify";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MembersCard } from "../components/MembersCard";
import {
  getAvailableCategories,
  getTournament,
  getTournamentCategoryTree,
  removeTournamentCategory,
  updateTournament,
  updateTournamentDistribution,
} from "../lib/api";

const rowStyle = { display: "grid", gridTemplateColumns: "1fr 6rem 6rem 2rem", columnGap: "0.75rem", alignItems: "center" };

const toCount = (value) => Math.max(0, parseInt(value, 10) || 0);

export default function SetAdmin() {
  const { tournamentId } = useParams();
  const [numPackets, setNumPackets] = useState(0);
  // [{ name, rows: [{ categoryId, name, numTossups, numBonuses }] }]
  const [groups, setGroups] = useState([]);
  const [available, setAvailable] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const [tournament, tree] = await Promise.all([
          getTournament(tournamentId),
          getTournamentCategoryTree(tournamentId),
        ]);
        setNumPackets(tournament.numberOfPackets ?? 0);
        setAvailable(await getAvailableCategories(tournamentId));
        setGroups(
          (tree.children ?? []).map((parent) => ({
            id: parent.id,
            name: parent.name,
            rows: (parent.children ?? [])
              .filter((child) => child.tournamentCategories?.length)
              .map((child) => ({
                categoryId: child.id,
                name: child.name,
                numTossups: child.tournamentCategories[0].numTossups ?? 0,
                numBonuses: child.tournamentCategories[0].numBonuses ?? 0,
              })),
          }))
        );
      } catch (err) {
        console.error(err);
        toast.error("Failed to load tournament settings");
      } finally {
        setIsLoading(false);
      }
    };
    load();
  }, [tournamentId]);

  const setCount = (groupIndex, rowIndex, field, value) => {
    setGroups((prev) =>
      prev.map((group, g) =>
        g !== groupIndex
          ? group
          : { ...group, rows: group.rows.map((row, r) => (r !== rowIndex ? row : { ...row, [field]: toCount(value) })) }
      )
    );
  };

  const addCategory = (groupIndex, categoryId) => {
    const category = available.find((c) => c.id === categoryId);
    if (!category) return;
    setAvailable((prev) => prev.filter((c) => c.id !== categoryId));
    setGroups((prev) =>
      prev.map((group, g) =>
        g !== groupIndex
          ? group
          : { ...group, rows: [...group.rows, { categoryId, name: category.name, numTossups: 0, numBonuses: 0, isNew: true }] }
      )
    );
  };

  const removeCategory = async (groupIndex, rowIndex) => {
    const row = groups[groupIndex].rows[rowIndex];
    if (!row.isNew) {
      if (!window.confirm(`Remove ${row.name} from this tournament? Its questions are kept.`)) return;
      try {
        await removeTournamentCategory(tournamentId, row.categoryId);
      } catch (err) {
        toast.error(err.response?.data?.error ?? "Failed to remove category");
        return;
      }
    }
    setAvailable((prev) => [...prev, { id: row.categoryId, name: row.name, parentId: groups[groupIndex].id }]);
    setGroups((prev) =>
      prev.map((group, g) =>
        g !== groupIndex ? group : { ...group, rows: group.rows.filter((_, r) => r !== rowIndex) }
      )
    );
  };

  const allRows = groups.flatMap((group) => group.rows);
  const totalTossups = allRows.reduce((sum, row) => sum + row.numTossups, 0);
  const totalBonuses = allRows.reduce((sum, row) => sum + row.numBonuses, 0);

  const save = async () => {
    setIsSaving(true);
    try {
      await Promise.all([
        updateTournament(tournamentId, { numberOfPackets: numPackets }),
        updateTournamentDistribution(
          tournamentId,
          allRows.map(({ categoryId, numTossups, numBonuses }) => ({ categoryId, numTossups, numBonuses }))
        ),
      ]);
      toast.success("Saved");
    } catch (err) {
      toast.error(err.response?.data?.error ?? "Failed to save");
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) return <div>Loading...</div>;

  return (
    <div className="flex flex-col gap-6 pb-8">
      <h2>Set Admin</h2>

      <Card className="p-4 w-2/3">
        <CardHeader>
          <CardTitle>Packets</CardTitle>
        </CardHeader>
        <CardContent>
          <label className="flex items-center gap-3">
            <span>Number of packets</span>
            <Input
              type="number"
              min={0}
              className="box-border w-24"
              value={numPackets}
              onChange={(e) => setNumPackets(toCount(e.target.value))}
            />
          </label>
        </CardContent>
      </Card>

      <Card className="p-4 w-2/3">
        <CardHeader>
          <CardTitle>
            <div className="flex w-full justify-between">
              <span>Distribution (per packet)</span>
              <span>{totalTossups} tossups / {totalBonuses} bonuses</span>
            </div>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          {groups.map((group, g) => (
            <div key={group.name} className="flex flex-col gap-2">
              <h3 className="font-medium">{group.name}</h3>
              <div className="text-sm text-muted-foreground" style={rowStyle}>
                <span />
                <span>Tossups</span>
                <span>Bonuses</span>
                <span />
              </div>
              {group.rows.map((row, r) => (
                <div key={row.categoryId} style={rowStyle}>
                  <span>{row.name}</span>
                  <Input type="number" min={0} className="box-border" value={row.numTossups} onChange={(e) => setCount(g, r, "numTossups", e.target.value)} />
                  <Input type="number" min={0} className="box-border" value={row.numBonuses} onChange={(e) => setCount(g, r, "numBonuses", e.target.value)} />
                  <Button variant="ghost" size="icon-sm" aria-label={`Remove ${row.name}`} onClick={() => removeCategory(g, r)}>
                    <X className="size-4" />
                  </Button>
                </div>
              ))}
              <select
                className="box-border h-9 w-fit rounded-lg border border-solid border-input bg-transparent pl-2 pr-8 text-sm leading-normal text-muted-foreground"
                value=""
                onChange={(e) => addCategory(g, parseInt(e.target.value, 10))}
              >
                <option value="">+ Add category</option>
                {available.filter((c) => c.parentId === group.id).map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          ))}
        </CardContent>
      </Card>

      <div>
        <Button onClick={save} disabled={isSaving}>{isSaving ? "Saving..." : "Save"}</Button>
      </div>

      <MembersCard tournamentId={tournamentId} />
    </div>
  );
}
