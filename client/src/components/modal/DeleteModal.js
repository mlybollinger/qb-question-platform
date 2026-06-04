import { Modal } from "@/components/modal/Dialog.js" 
import { Button } from "@/components/ui/button"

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


export function DeleteModal({title, description, onDelete}) {
  return (
  <Dialog>
  <DialogTrigger asChild><Button variant="destructive">Delete</Button></DialogTrigger>
  <DialogContent>
    <DialogHeader>
      <DialogTitle>{ title }</DialogTitle>
      <DialogDescription>
        { description }
      </DialogDescription>
    </DialogHeader>
    <DialogFooter className="sm:justify-start">
      <Button variant="destructive" onClick={onDelete}>Delete</Button>
      <DialogClose asChild>
        <Button variant="ghost">Close</Button>
      </DialogClose>
    </DialogFooter>

  </DialogContent>
</Dialog>
)
}