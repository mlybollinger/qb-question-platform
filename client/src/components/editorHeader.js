import { Copy } from 'lucide-react';
import { toast } from 'react-toastify';
import { useQuestion } from '../context/questionContext';
import { Button } from '@/components/ui/button';
import { DeleteModal } from './modal/DeleteModal';
import { countCharacters } from '../lib/format';

export function EditorHeader() {
  const { value, hasExistingQuestion, canDelete, onDelete } = useQuestion();
  const charCount = countCharacters(value);

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success('Question text copied');
    } catch {
      toast.error('Could not copy: your browser blocked clipboard access');
    }
  };

  return (
    <div className="flex items-center justify-between gap-4">
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={copyText} disabled={!value.trim()}>
          <Copy />
          Copy question
        </Button>
        {hasExistingQuestion && canDelete && (
          <DeleteModal
            title="Delete question"
            description="Are you sure you want to delete this question? This action cannot be undone."
            onDelete={onDelete}
          />
        )}
      </div>
      <span className="whitespace-nowrap text-sm text-muted-foreground tabular-nums">{charCount} characters</span>
    </div>
  );
}

export default EditorHeader;
