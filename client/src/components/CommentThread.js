import { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { addComment, getComments } from '../lib/api';

const when = (date) => new Date(date).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** A question's comments. The draft lives in the page, so leaving can warn about it. */
export function CommentThread({ questionId, draft, setDraft }) {
  const [comments, setComments] = useState([]);
  const [isPosting, setIsPosting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setComments([]);
    getComments(questionId)
      .then((list) => { if (!cancelled) setComments(list); })
      .catch((err) => toast.error(`Couldn't load comments: ${err.message}`));
    return () => { cancelled = true; };
  }, [questionId]);

  const post = async (e) => {
    e.preventDefault();
    if (!draft.trim()) return;
    setIsPosting(true);
    try {
      const comment = await addComment(questionId, draft);
      setComments((list) => [...list, comment]);
      setDraft('');
    } catch (err) {
      toast.error(`Couldn't post comment: ${err.message}`);
    } finally {
      setIsPosting(false);
    }
  };

  return (
    <section className="flex flex-col gap-3" aria-label="Comments">
      <h3 className="m-0 text-lg">Comments{comments.length > 0 && ` (${comments.length})`}</h3>
      {comments.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {comments.map((c) => (
            <li key={c.id} className="flex flex-col gap-1">
              <span className="text-sm text-muted-foreground">
                {c.author.firstName} {c.author.lastName} • {when(c.createdDate)}
              </span>
              <p className="m-0 whitespace-pre-wrap break-words">{c.body}</p>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={post} className="flex flex-col items-end gap-2">
        <Textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={5000}
          placeholder="Add a comment"
          aria-label="Add a comment"
          className="box-border w-full bg-white"
        />
        <Button type="submit" variant="outline" className="cursor-pointer" disabled={isPosting || !draft.trim()}>
          {isPosting ? 'Posting…' : 'Post comment'}
        </Button>
      </form>
    </section>
  );
}
