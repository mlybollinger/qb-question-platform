import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { questionToText } from '../lib/format';
import { renderMarkup } from '../lib/markup';

/** Shown when a save is refused because the question changed since it was opened. */
export function SaveConflict({ theirs, onKeepMine, onUseTheirs, disabled }) {
  return (
    <Card role="alert" className="gap-3 p-4">
      <p className="m-0">
        Someone else saved this question since you opened it. <strong>Your text is still in the editor and has not been saved.</strong>
      </p>
      <p className="m-0 text-sm text-muted-foreground">
        Their version ({theirs.status}, {theirs.category?.name}):
      </p>
      <p className="m-0 whitespace-pre-line font-['Times_New_Roman',serif]">{renderMarkup(questionToText(theirs))}</p>
      <div className="flex flex-wrap gap-2">
        <Button className="cursor-pointer" onClick={onKeepMine} disabled={disabled}>Save mine over theirs</Button>
        <Button variant="outline" className="cursor-pointer" onClick={onUseTheirs} disabled={disabled}>Discard mine and load theirs</Button>
      </div>
    </Card>
  );
}
