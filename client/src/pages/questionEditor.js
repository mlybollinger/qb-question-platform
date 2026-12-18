import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router';
import { toast } from 'react-toastify';
import { QuestionContext } from '../context/questionContext';
import { EditorHeader } from '../components/editorHeader';
import { MdxEditor } from '../components/mdxEditor';
import { EditorFooter } from '../components/editorFooter';
import { questionToText } from '../lib/format';
import { getCurrentUser } from '../lib/auth';
import { useIsEditor } from '../context/tournamentContext';
import { useUnsavedWarning } from '../lib/unsaved';
import { SaveConflict } from '../components/SaveConflict';
import { CommentThread } from '../components/CommentThread';
import { getQuestion, getTournamentCategories, updateQuestion, deleteQuestion } from '../lib/api';
 
export default function QuestionEditor() {
  const { questionId, tournamentId} = useParams();
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [categories, setCategories] = useState([]); 
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [status, setStatus] = useState(null);
  const [questionType, setQuestionType] = useState(null);
  const [authorId, setAuthorId] = useState(null);
  // The question as last loaded or saved, to tell what has changed since. Its status
  // also decides what you may do, whatever the dropdown currently says.
  const [saved, setSaved] = useState({ text: '', status: null, categoryId: null, updatedDate: null });
  // Their copy of the question, when a save is refused because it changed.
  const [theirs, setTheirs] = useState(null);
  const [revision, setRevision] = useState(0);
  const [overwriting, setOverwriting] = useState(false);
  const savedStatus = saved.status;
  const [commentDraft, setCommentDraft] = useState('');
  const navigate = useNavigate()
  const isEditor = useIsEditor();
  const isOwn = authorId !== null && authorId === getCurrentUser()?.id;
  // Writers edit their own questions until edited, and delete only their own unwritten claims.
  const canEdit = isEditor || (isOwn && (savedStatus === 'claimed' || savedStatus === 'written'));
  const canDelete = isEditor || (isOwn && savedStatus === 'claimed');

  const show = (question) => {
    let loaded = '';
    if (question.tossup || question.bonus) {
      loaded = questionToText(question);
    } else if (question.claim && question.questionType === 'tossup') {
      // Claimed but not yet written: start from the claimed answer.
      loaded = `\nANSWER: ${question.claim.answer}`;
    }
    setText(loaded);
    setQuestionType(question.questionType);
    setSelectedCategory(question.category);
    setStatus(question.status);
    setAuthorId(question.author?.id ?? null);
    setSaved({ text: loaded, status: question.status, categoryId: question.category?.id, updatedDate: question.updatedDate });
    setTheirs(null);
    setRevision((r) => r + 1);
  };

  useEffect(() => {
    setLoading(true);
    setCommentDraft('');
    getQuestion(questionId)
      .then(show)
      .catch((err) => {
        console.error('Failed to load question:', err);
        toast.error('Failed to load question.');
      })
      .finally(() => setLoading(false));
  }, [questionId]);

  useEffect(() => {
    getTournamentCategories(tournamentId).then(setCategories).catch(console.error);
  }, []);

  const isDirty = canEdit && !loading && (
    text !== saved.text || status !== saved.status || selectedCategory?.id !== saved.categoryId
  );
  const release = useUnsavedWarning(isDirty || commentDraft.trim() !== '');

  const handleSave = async (rawText, categoryId, version = saved.updatedDate) => {
    const cleanedText = rawText
      .replace(/\n\n/g, '\n')
      .replace(/\\\[/g, '[')
      .replace(/\\\]/g, ']');

    try {
      const result = await updateQuestion(questionId, {
        rawText: cleanedText,
        questionType,
        expectedUpdatedDate: version,
        // Only what you changed, so saving text never undoes someone else's status or category.
        categoryId: categoryId !== saved.categoryId ? categoryId : undefined,
        status: status !== saved.status ? status : undefined,
      });
      // Compare against what was sent: anything typed while saving is still unsaved.
      setSaved({ text: rawText, status: result.status, categoryId: result.category.id, updatedDate: result.updatedDate });
      setStatus(result.status);
      setSelectedCategory(result.category);
      setTheirs(null);
      toast.success('Question saved.');
      if (result.removedFromPacket) {
        toast.info(`Removed from packet ${result.removedFromPacket}, because its slot is for another category or set.`);
      }
    } catch (err) {
      if (err.status === 409) {
        try {
          setTheirs(await getQuestion(questionId));
        } catch (loadError) {
          toast.error(`Not saved, and their version couldn't be loaded: ${loadError.message}`);
        }
      } else if (err.status === 404) {
        toast.error('Not saved: this question has been deleted. Copy your text before leaving.');
      } else {
        toast.error(`Error saving question: ${err.message}`);
      }
    }
  };

  const keepMine = async () => {
    setOverwriting(true);
    await handleSave(text, selectedCategory?.id, theirs.updatedDate);
    setOverwriting(false);
  };

  const useTheirs = () => {
    if (window.confirm('Discard your unsaved text and load their version?')) show(theirs);
  };

  const handleDelete = async () => {
    try {
      await deleteQuestion(questionId);
      release();
      navigate(`/tournament/${tournamentId}/all-questions`)
    } catch (err) {
      toast.error(`Error deleting question: ${err.message}`);
    }
  }

  if (loading) return <div className="text-muted-foreground">Loading…</div>;

  return (
    <QuestionContext.Provider
      value={{
        value: text,
        setValue: setText,
        categories,
        selectedCategory,
        setSelectedCategory,
        status,
        setStatus,
        onSubmit: handleSave,
        onDelete: handleDelete,
        hasExistingQuestion: true,
        canEdit,
        canDelete,
        canChangeStatus: isEditor,
        revision,
        onNormalize: (markdown) => setSaved((previous) => ({ ...previous, text: markdown })),
      }}
    >
      <div className="flex w-full max-w-[800px] flex-col gap-3">
        <h2 className="m-0">{canEdit ? 'Edit Question' : 'View Question'}</h2>
        {!canEdit && (
          <p className="m-0 text-muted-foreground">
            {isOwn
              ? `This question is ${savedStatus}, so only an editor can change it.`
              : 'Only its author or an editor can change this question.'}
          </p>
        )}
        {theirs && <SaveConflict theirs={theirs} onKeepMine={keepMine} onUseTheirs={useTheirs} disabled={overwriting} />}
        <EditorHeader />
        <MdxEditor />
        <EditorFooter />
        <CommentThread questionId={questionId} draft={commentDraft} setDraft={setCommentDraft} />
      </div>
    </QuestionContext.Provider>
  );
}
