import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { toast } from "react-toastify";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  getTournament,
  getTournamentCategoryTree,
  updateTournament,
  updateTournamentDistribution,
} from "../lib/api";

const toCount = (value) => Math.max(0, parseInt(value, 10) || 0);

export default function SetAdmin() {
  const { tournamentId } = useParams();
  const [numPackets, setNumPackets] = useState(0);
  // [{ name, rows: [{ categoryId, name, numTossups, numBonuses }] }]
  const [groups, setGroups] = useState([]);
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
        setGroups(
          (tree.children ?? []).map((parent) => ({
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
              className="w-24"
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
              <div className="grid grid-cols-[1fr_6rem_6rem] items-center gap-2 text-sm text-muted-foreground">
                <span />
                <span>Tossups</span>
                <span>Bonuses</span>
              </div>
              {group.rows.map((row, r) => (
                <div key={row.categoryId} className="grid grid-cols-[1fr_6rem_6rem] items-center gap-2">
                  <span>{row.name}</span>
                  <Input type="number" min={0} value={row.numTossups} onChange={(e) => setCount(g, r, "numTossups", e.target.value)} />
                  <Input type="number" min={0} value={row.numBonuses} onChange={(e) => setCount(g, r, "numBonuses", e.target.value)} />
                </div>
              ))}
            </div>
          ))}
        </CardContent>
      </Card>

      <div>
        <Button onClick={save} disabled={isSaving}>{isSaving ? "Saving..." : "Save"}</Button>
      </div>
    </div>
  );
}
