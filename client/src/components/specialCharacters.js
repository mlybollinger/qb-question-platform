import { useRef, useState } from 'react';
import { Popover } from 'radix-ui';
import { activeEditor$, useCellValue } from '@mdxeditor/editor';

const ROWS = [
  'á à â ä ã å ā ą',
  'é è ê ë ē ę',
  'í ì î ï ī',
  'ó ò ô ö õ ō ø œ',
  'ú ù û ü ū',
  'ç ć č ñ ń ň ř š',
  'ś ş ž ź ż ł đ ð',
  'þ ß æ – —',
].map((row) => row.split(' '));

const NAMES = { '–': 'En dash', '—': 'Em dash' };

// ß would become "SS", which isn't the single character on the button.
const capital = (char) => (char === 'ß' ? char : char.toUpperCase());

/** Toolbar button that opens a grid of characters and inserts one at the cursor. */
export function SpecialCharacterPicker() {
  const editor = useCellValue(activeEditor$);
  const [open, setOpen] = useState(false);
  const [shift, setShift] = useState(false);
  const picked = useRef(null);

  const onOpenChange = (next) => {
    setOpen(next);
    if (!next) setShift(false);
  };

  const pick = (char, event) => {
    picked.current = shift || event.shiftKey ? capital(char) : char;
    onOpenChange(false);
  };

  // Runs once the grid has closed and let go of focus.
  const insert = (event) => {
    const char = picked.current;
    picked.current = null;
    if (char === null || !editor) return; // Dismissed: focus goes back to the button.
    event.preventDefault();
    // Focusing restores the editor's own cursor. Typing through the browser keeps the
    // surrounding formatting and can be undone.
    editor.focus(() => document.execCommand('insertText', false, char));
  };

  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger
        type="button"
        className="mdxeditor-toolbar-button special-char-button"
        title="Insert special character"
        aria-label="Insert special character"
      >
        é
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          className="special-char-grid"
          aria-label="Special characters"
          onCloseAutoFocus={insert}
        >
          <button
            type="button"
            className="special-char special-char-shift"
            aria-pressed={shift}
            title="Capitals (or Shift-click a character)"
            onClick={() => setShift((on) => !on)}
          >
            ⇧ Capitals
          </button>
          {ROWS.map((row) => (
            <div key={row[0]} className="flex gap-1">
              {row.map((char) => (
                <button
                  key={char}
                  type="button"
                  className="special-char"
                  title={NAMES[char]}
                  aria-label={NAMES[char]}
                  onClick={(event) => pick(char, event)}
                >
                  {shift ? capital(char) : char}
                </button>
              ))}
            </div>
          ))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
