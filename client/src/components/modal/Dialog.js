import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"

export function Modal ({ title, description, children }) {
  return (
  <Dialog>
  <DialogTrigger asChild>{children}</DialogTrigger>
  <DialogContent>
    <DialogHeader>
      <DialogTitle>{ title }</DialogTitle>
      <DialogDescription>
        { description }
      </DialogDescription>
    </DialogHeader>
    <DialogFooter className="sm:justify-start">
      <Button className="bg-danger-bg hover:cursor-pointer text-danger-dark border-danger-border">Delete</Button>
      <DialogClose asChild>
        <Button variant="ghost">Close</Button>
      </DialogClose>
    </DialogFooter>

  </DialogContent>
</Dialog>
)
}