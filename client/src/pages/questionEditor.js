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
  // The status as last saved: the dropdown's unsaved value doesn't change what you may do.
  const [savedStatus, setSavedStatus] = useState(null);
  const navigate = useNavigate()
  const isEditor = useIsEditor();
  const isOwn = authorId !== null && authorId === getCurrentUser()?.id;
  // Writers edit their own questions until edited, and delete only their own unwritten claims.
  const canEdit = isEditor || (isOwn && (savedStatus === 'claimed' || savedStatus === 'written'));
  const canDelete = isEditor || (isOwn && savedStatus === 'claimed');

  useEffect(() => {
    setLoading(true);
    getQuestion(questionId)
      .then((question) => {
        if (question.tossup || question.bonus) {
          setText(questionToText(question));
        } else if (question.claim && question.questionType === 'tossup') {
          // Claimed but not yet written: start from the claimed answer.
          setText(`\nANSWER: ${question.claim.answer}`);
        }
        setQuestionType(question.questionType);
        setSelectedCategory(question.category);
        setStatus(question.status);
        setSavedStatus(question.status);
        setAuthorId(question.author?.id ?? null);
      })
      .catch((err) => {
        console.error('Failed to load question:', err);
        toast.error('Failed to load question.');
      })
      .finally(() => setLoading(false));
  }, [questionId]);

  useEffect(() => {
    getTournamentCategories(tournamentId).then(setCategories).catch(console.error);
  }, []);

  const handleSave = async (rawText, categoryId) => {
    const cleanedText = rawText
      .replace(/\n\n/g, '\n')
      .replace(/\\\[/g, '[')
      .replace(/\\\]/g, ']');

    try {
      const saved = await updateQuestion(questionId, { rawText: cleanedText, questionType, categoryId, status });
      setStatus(saved.status);
      setSavedStatus(saved.status);
      toast.success('Question saved.');
    } catch (err) {
      toast.error(`Error saving question: ${err.message}`);
    }
  };

  const handleDelete = async () => {
    try {
      await deleteQuestion(questionId);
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
        <EditorHeader />
        <MdxEditor />
        <EditorFooter />
      </div>
    </QuestionContext.Provider>
  );
}
