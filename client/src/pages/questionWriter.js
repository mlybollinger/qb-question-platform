import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import { QuestionContext } from '../context/questionContext';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EditorHeader } from '../components/editorHeader';
import { MdxEditor } from '../components/mdxEditor';
import { EditorFooter } from '../components/editorFooter';
import { getTournamentCategories, createQuestion } from '../lib/api';
import { useUnsavedWarning } from '../lib/unsaved';

export default function QuestionWriter() {
  const navigate = useNavigate();
  const { tournamentId } = useParams();
  const [text, setText] = useState('');
  const [questionType, setQuestionType] = useState('tossup');
  const [categories, setCategories] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState(null);
  const release = useUnsavedWarning(text.trim() !== '');

  useEffect(() => {
    getTournamentCategories(tournamentId)
      .then(setCategories)
      .catch((err) => {
        console.error(err);
        toast.error('Failed to load categories');
      });
  }, [tournamentId]);

  const submitQuestion = async (rawText, categoryId) => {
    const questionText = rawText
      .replace(/\n\n/g, '\n')
      .replace(/\\\[/g, '[')
      .replace(/\\\]/g, ']');

    try {
      const question = await createQuestion({
        tournamentId: parseInt(tournamentId, 10),
        categoryId,
        questionType,
        rawText: questionText,
      });
      toast.success('Question submitted');
      release();
      navigate(`/tournament/${tournamentId}/editor/${question.id}`);
    } catch (err) {
      toast.error(`Error submitting question: ${err.response?.data?.error ?? err.message}`);
    }
  };

  return (
    <QuestionContext.Provider
      value={{
        value: text,
        setValue: setText,
        categories,
        selectedCategory,
        setSelectedCategory,
        status: null,
        setStatus: () => {},
        onSubmit: submitQuestion,
        hasExistingQuestion: false,
      }}
    >
      <div className="flex w-full max-w-[800px] flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="m-0">Question Writer</h2>
          <Tabs value={questionType} onValueChange={setQuestionType}>
            <TabsList aria-label="Question type">
              <TabsTrigger value="tossup" className="px-3">Tossup</TabsTrigger>
              <TabsTrigger value="bonus" className="px-3">Bonus</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
        <EditorHeader />
        <MdxEditor />
        <EditorFooter />
      </div>
    </QuestionContext.Provider>
  );
}
