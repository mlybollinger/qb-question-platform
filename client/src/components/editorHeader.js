import { useQuestion } from '../context/questionContext';
import { toast } from 'react-toastify';
import { DeleteModal } from './modal/DeleteModal';

export function EditorHeader() {
  const { value, hasExistingQuestion, onDelete } = useQuestion();
  const charCount = value
    .replace(/ANSWER:.*/g, '')
    .replace(/\\\[10[emh]?\] ?/g, '')
    .replace(/&#x20;?/g, '')
    .replace(/\*\*/g, '')
    .replace(/\*/g, '')
    .replace(/_/g, '')
    .replace(/`/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\n/g, '')
    .length

  const copyText = async (text) => {
    await navigator.clipboard.writeText(text);
    toast.success("Question text copied");
  }


  return (
    <div className="flex flex-row justify-between items-end gap-4 font-light font-body text-ink-faint max-w-[800px]">
      <div className="flex gap-3">
        <button className="bg-canvas border-stroke-light hover:cursor-pointer" onClick={() => copyText(value)}>Copy Question</button>
        {hasExistingQuestion && <DeleteModal title="Delete question" description="Are you sure you want to delete this question? This action cannot be undone" onDelete={onDelete}></DeleteModal>}
      </div>
      <div className="flex justify-end gap-2">
        <span>Characters: {charCount}</span>
      </div>
    </div>
  );
}

export default EditorHeader;
