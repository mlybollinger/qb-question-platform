import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { createTournament } from "../lib/api";

/**
 * Wraps a trigger element; clicking it opens a form that creates a new set.
 * The creator becomes the set's editor and lands on its Set Admin page to
 * choose categories and the distribution.
 */
export function NewSetDialog({ children }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [numberOfPackets, setNumberOfPackets] = useState("");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const reset = () => {
    setName("");
    setDueDate("");
    setNumberOfPackets("");
    setError("");
  };

  const handleOpenChange = (next) => {
    setOpen(next);
    if (!next) reset();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Give the set a name.");
      return;
    }
    const data = { name: name.trim() };
    if (dueDate) data.dueDate = dueDate;
    if (numberOfPackets) data.numberOfPackets = parseInt(numberOfPackets, 10);

    setIsSaving(true);
    setError("");
    try {
      const tournament = await createTournament(data);
      toast.success(`Created ${tournament.name}.`);
      handleOpenChange(false);
      navigate(`/tournament/${tournament.id}/set-admin`);
    } catch (err) {
      setError(err.message);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>New set</DialogTitle>
            <DialogDescription>
              You'll be the set's editor. Next you can pick its categories and distribution.
            </DialogDescription>
          </DialogHeader>

          <label className="flex flex-col gap-1">
            <span>Name</span>
            <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="2027 Spring Open" />
          </label>
          <label className="flex flex-col gap-1">
            <span>Due date (optional)</span>
            <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1">
            <span>Number of packets (optional)</span>
            <Input
              type="number"
              min="1"
              step="1"
              value={numberOfPackets}
              onChange={(e) => setNumberOfPackets(e.target.value)}
            />
          </label>

          {error && <p className="m-0 text-danger">{error}</p>}

          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="ghost">Cancel</Button>
            </DialogClose>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? "Creating…" : "Create set"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default NewSetDialog;
