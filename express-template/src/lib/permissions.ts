import { QuestionStatus } from '@prisma/client';

// What a set member may do to a question. Editors may do anything. A writer may edit
// their own question until it is edited, and delete only their own unwritten claim.

type Question = { authorId: number; status: QuestionStatus };

export const canEdit = (question: Question, userId: number, isEditor: boolean) =>
  isEditor || (question.authorId === userId && (question.status === 'claimed' || question.status === 'written'));

export const canDelete = (question: Question, userId: number, isEditor: boolean) =>
  isEditor || (question.authorId === userId && question.status === 'claimed');
