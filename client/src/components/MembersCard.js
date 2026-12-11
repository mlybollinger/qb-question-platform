import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { X } from "lucide-react";
import { toast } from "react-toastify";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { addMember, getMembers, removeMember } from "../lib/api";
import { useTournament } from "../context/tournamentContext";
import { getCurrentUser } from "../lib/auth";

const ROLES = ["writer", "editor"];

/** Lists a set's members and their roles; adds and removes roles. Changes save immediately. */
export function MembersCard({ tournamentId }) {
  const navigate = useNavigate();
  const me = getCurrentUser();
  const { reload } = useTournament();
  const [members, setMembers] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [username, setUsername] = useState("");
  const [role, setRole] = useState("writer");
  const [isAdding, setIsAdding] = useState(false);

  useEffect(() => {
    getMembers(tournamentId)
      .then(setMembers)
      .catch((err) => toast.error(`Couldn't load members: ${err.message}`))
      .finally(() => setIsLoading(false));
  }, [tournamentId]);

  const add = async (e) => {
    e.preventDefault();
    if (!username.trim()) return;
    setIsAdding(true);
    try {
      setMembers(await addMember(tournamentId, { username: username.trim(), role }));
      toast.success(`Added ${username.trim()} as ${role}.`);
      setUsername("");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setIsAdding(false);
    }
  };

  const remove = async (member, roleName) => {
    const isMe = member.id === me?.id;
    const losesAccess = isMe && (!roleName || member.roles.length === 1);
    const what = roleName ? `${member.username}'s ${roleName} role` : `${member.username} from this set`;
    const warning = losesAccess ? "\n\nYou'll lose access to this set." : "";
    if (!window.confirm(`Remove ${what}?${warning}`)) return;
    try {
      const updated = await removeMember(tournamentId, member.id, roleName);
      if (losesAccess) {
        navigate("/", { replace: true });
        return;
      }
      setMembers(updated);
      // Dropping your own editor role changes what this page may show.
      if (isMe) reload();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <Card className="p-4 w-2/3">
      <CardHeader>
        <CardTitle>Members</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {isLoading ? (
          <span>Loading…</span>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {members.map((m) => (
              <li key={m.id} className="flex items-center gap-3">
                <span className="min-w-0 flex-1">
                  {m.firstName} {m.lastName} <span className="text-muted-foreground">@{m.username}{m.id === me?.id ? " (you)" : ""}</span>
                </span>
                {m.roles.map((r) => (
                  <span key={r} className="inline-flex items-center gap-1 rounded-full bg-primary-light py-0.5 pl-3 pr-1 text-sm">
                    {r}
                    <button
                      type="button"
                      aria-label={`Remove ${m.username}'s ${r} role`}
                      onClick={() => remove(m, r)}
                      className="inline-flex cursor-pointer items-center rounded-full border-0 bg-transparent p-0.5 hover:bg-white"
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
                <Button variant="ghost" size="sm" onClick={() => remove(m)}>
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={add} className="flex items-center gap-2">
          <Input
            className="box-border max-w-xs"
            placeholder="Username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            aria-label="Username to add"
          />
          <select
            aria-label="Role"
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="box-border h-8 rounded-lg border border-solid border-input bg-transparent px-2 text-sm"
          >
            {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          <Button type="submit" disabled={isAdding || !username.trim()}>
            {isAdding ? "Adding…" : "Add member"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export default MembersCard;
