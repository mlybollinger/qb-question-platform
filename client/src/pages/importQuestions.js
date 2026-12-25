import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { getTournamentCategories, importQuestions, previewImport } from '../lib/api';
import { groupCategories } from '../lib/categories';
import { docxToMarkup, htmlToMarkup } from '../lib/htmlToMarkup';
import { renderMarkup } from '../lib/markup';
import { useUnsavedWarning } from '../lib/unsaved';

const SELECT = 'box-border h-8 rounded-lg border border-solid border-input bg-white px-2 text-sm';

function CategoryOptions({ categories }) {
  return groupCategories(categories).map((group) => (
    <optgroup key={group.id} label={group.value}>
      {group.items.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
    </optgroup>
  ));
}

export default function ImportQuestions() {
  const { tournamentId } = useParams();
  const [text, setText] = useState('');
  const [categories, setCategories] = useState([]);
  // The preview: [{ key, questionType, text, categoryId, errors, editing, checking }]
  const [items, setItems] = useState([]);
  const [ignored, setIgnored] = useState([]);
  const [busy, setBusy] = useState(null);
  const [imported, setImported] = useState(0);
  useUnsavedWarning(text.trim() !== '' || items.length > 0);

  useEffect(() => {
    getTournamentCategories(tournamentId)
      .then(setCategories)
      .catch((err) => toast.error(`Failed to load categories: ${err.message}`));
  }, [tournamentId]);

  const update = (key, changes) => setItems((list) => list.map((q) => (q.key === key ? { ...q, ...changes } : q)));

  const readFile = async (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setBusy('reading');
    try {
      const converted = await docxToMarkup(file);
      setText((before) => (before.trim() ? `${before.trim()}\n${converted}` : converted));
    } catch (err) {
      toast.error(`Couldn't read ${file.name}. Is it a .docx file?`);
      console.error(err);
    } finally {
      setBusy(null);
    }
  };

  // A rich paste keeps its formatting; plain text pastes as usual.
  const paste = (event) => {
    const html = event.clipboardData.getData('text/html');
    if (!html) return;
    event.preventDefault();
    const { selectionStart, selectionEnd, value } = event.target;
    setText(value.slice(0, selectionStart) + htmlToMarkup(html) + value.slice(selectionEnd));
  };

  const preview = async () => {
    setBusy('previewing');
    try {
      const result = await previewImport(tournamentId, text);
      if (!result.questions.length) {
        toast.error('No questions found. Each needs an "ANSWER:" line.');
        return;
      }
      setItems((list) => [...list, ...result.questions.map((q) => ({ ...q, key: crypto.randomUUID() }))]);
      setIgnored(result.ignored);
      setImported(0);
      setText('');
    } catch (err) {
      toast.error(`Couldn't read the questions: ${err.message}`);
    } finally {
      setBusy(null);
    }
  };

  const recheck = async (item) => {
    update(item.key, { checking: true });
    try {
      const { questions } = await previewImport(tournamentId, item.text);
      if (questions.length !== 1) {
        update(item.key, { checking: false, errors: ['This box must hold exactly one question'] });
        return;
      }
      const [{ questionType, errors }] = questions;
      update(item.key, { checking: false, questionType, errors });
    } catch (err) {
      update(item.key, { checking: false, errors: [err.message] });
    }
  };

  const ready = items.filter((q) => !q.errors.length && q.categoryId && !q.checking);
  const failing = items.filter((q) => q.errors.length).length;
  const uncategorized = items.filter((q) => !q.categoryId).length;

  const runImport = async () => {
    setBusy('importing');
    const batch = ready;
    try {
      const result = await importQuestions(tournamentId, batch.map(({ text: body, categoryId }) => ({ text: body, categoryId })));
      const done = new Set(result.imported.map((i) => batch[i].key));
      const errors = new Map(result.failed.map((f) => [batch[f.index].key, f.errors]));
      setItems((list) => list
        .filter((q) => !done.has(q.key))
        .map((q) => (errors.has(q.key) ? { ...q, errors: errors.get(q.key) } : q)));
      setImported((n) => n + done.size);
      toast.success(`Imported ${done.size} ${done.size === 1 ? 'question' : 'questions'}`);
    } catch (err) {
      toast.error(`Import failed: ${err.message}. Check All Questions before trying again.`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex w-full max-w-[800px] flex-col gap-4 pb-8">
      <h2 className="m-0">Import Questions</h2>
      <p className="m-0 text-muted-foreground">
        Upload a .docx or paste your questions, each followed by an <code>ANSWER:</code> line. Number the questions
        if the file has other text, such as a title. Imported questions arrive as written, with you as their author.
      </p>

      <label className="flex items-center gap-3">
        <span>Word document</span>
        <input type="file" accept=".docx" onChange={readFile} disabled={busy !== null} />
        {busy === 'reading' && <span className="text-sm text-muted-foreground">Reading…</span>}
      </label>
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onPaste={paste}
        aria-label="Questions to import"
        placeholder={'1. Question text… For 10 points, …\nANSWER: <u>answer</u>'}
        className="box-border max-h-[50vh] min-h-40 w-full bg-white"
      />
      <div>
        <Button className="cursor-pointer" onClick={preview} disabled={!text.trim() || busy !== null}>
          {busy === 'previewing' ? 'Reading…' : 'Preview'}
        </Button>
      </div>

      {imported > 0 && (
        <p className="m-0" role="status">
          Imported {imported}. <Link to={`/tournament/${tournamentId}/all-questions`} className="text-primary">See all questions</Link>
        </p>
      )}

      {ignored.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer">
            {ignored.length === 1 ? "1 line wasn't" : `${ignored.length} lines weren't`} part of any question and will not be imported
          </summary>
          <ul>{ignored.map((line, i) => <li key={i}>{line}</li>)}</ul>
        </details>
      )}

      {items.length > 0 && (
        <>
          <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-primary-light px-4 py-2">
            <span role="status">
              {ready.length} ready
              {failing > 0 && `, ${failing} to fix`}
              {uncategorized > 0 && `, ${uncategorized} without a category`}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {uncategorized > 0 && (
                <select
                  className={SELECT}
                  value=""
                  aria-label="Set category for all without one"
                  onChange={(e) => {
                    const categoryId = Number(e.target.value);
                    setItems((list) => list.map((q) => (q.categoryId ? q : { ...q, categoryId })));
                  }}
                >
                  <option value="" disabled>Category for the rest…</option>
                  <CategoryOptions categories={categories} />
                </select>
              )}
              <Button className="cursor-pointer" onClick={runImport} disabled={!ready.length || busy !== null}>
                {busy === 'importing' ? 'Importing…' : `Import ${ready.length}`}
              </Button>
            </div>
          </div>

          {items.map((q, i) => (
            <Card key={q.key} className="gap-2 p-4" data-import-item>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm capitalize text-muted-foreground">{i + 1}. {q.questionType}</span>
                <div className="flex items-center gap-2">
                  <select
                    className={SELECT}
                    value={q.categoryId ?? ''}
                    aria-label={`Category for question ${i + 1}`}
                    onChange={(e) => update(q.key, { categoryId: Number(e.target.value) })}
                  >
                    <option value="" disabled>Choose a category</option>
                    <CategoryOptions categories={categories} />
                  </select>
                  {!q.errors.length && !q.editing && (
                    <Button variant="ghost" size="sm" onClick={() => update(q.key, { editing: true })}>Edit</Button>
                  )}
                  <Button variant="ghost" size="sm" onClick={() => setItems((list) => list.filter((x) => x.key !== q.key))}>
                    Skip
                  </Button>
                </div>
              </div>
              {q.errors.length > 0 && (
                <ul className="m-0 pl-5 text-sm text-danger">{q.errors.map((e) => <li key={e}>{e}</li>)}</ul>
              )}
              <p className="m-0 whitespace-pre-line font-['Times_New_Roman',serif]">{renderMarkup(q.text)}</p>
              {(q.errors.length > 0 || q.editing) && (
                <Textarea
                  value={q.text}
                  onChange={(e) => update(q.key, { text: e.target.value, editing: true })}
                  onBlur={() => recheck(q)}
                  aria-label={`Text of question ${i + 1}`}
                  className="box-border w-full bg-white"
                />
              )}
            </Card>
          ))}
        </>
      )}
    </div>
  );
}
