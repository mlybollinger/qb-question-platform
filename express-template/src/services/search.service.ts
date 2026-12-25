import { Prisma, QuestionStatus, QuestionType } from '@prisma/client';
import prisma from '../lib/prisma';

export type SearchParams = {
  tournamentId: number;
  q: string;
  types: QuestionType[];
  statuses: QuestionStatus[];
  categoryIds: number[];
  authorIds: number[];
  answerOnly: boolean;
};

// websearch_to_tsquery reads a bare "or" as an OR. Every word is meant to be required,
// so drop it outside quotes (it is a stop word, so nothing is lost).
const withoutOr = (q: string) =>
  q.split('"').map((s, i) => (i % 2 ? s : s.replace(/(^|\s)or(?=\s|$)/gi, '$1'))).join('"');

/**
 * Ids of the matching questions, answerline matches first. Questions that are only
 * claimed are never returned.
 */
const matchingIds = async (p: SearchParams, q: string): Promise<number[]> => {
  const query = Prisma.sql`websearch_to_tsquery('qb_english', ${q})`;
  const answers = Prisma.sql`ts_filter(question.search_vector, '{a}')`;
  const vector = p.answerOnly ? answers : Prisma.sql`question.search_vector`;

  const conditions = [
    Prisma.sql`question.tournament_id = ${p.tournamentId}`,
    Prisma.sql`question.status::text IN (${Prisma.join(p.statuses)})`,
    Prisma.sql`question.question_type::text IN (${Prisma.join(p.types)})`,
    Prisma.sql`${vector} @@ ${query}`,
  ];
  if (p.authorIds.length) conditions.push(Prisma.sql`question.author_id IN (${Prisma.join(p.authorIds)})`);
  if (p.categoryIds.length) {
    conditions.push(Prisma.sql`question.category_id IN (
      WITH RECURSIVE chosen AS (
        SELECT id FROM category WHERE id IN (${Prisma.join(p.categoryIds)})
        UNION
        SELECT c.id FROM category c JOIN chosen ON c."parentId" = chosen.id
      )
      SELECT id FROM chosen)`);
  }

  const rows = await prisma.$queryRaw<{ id: number }[]>`
    SELECT question.id FROM question
    WHERE ${Prisma.join(conditions, ' AND ')}
    ORDER BY (${answers} @@ ${query}) DESC, ts_rank(question.search_vector, ${query}) DESC, question.id`;
  return rows.map((r) => r.id);
};

export const search = async (params: SearchParams) => {
  const q = withoutOr(params.q);
  // A query made only of stop words ("the who") has nothing to look up.
  const [{ terms }] = await prisma.$queryRaw<{ terms: number }[]>`
    SELECT numnode(websearch_to_tsquery('qb_english', ${q})) AS terms`;
  if (terms === 0) return { commonWordsOnly: true, results: [] };
  if (!params.types.length || !params.statuses.length) return { commonWordsOnly: false, results: [] };

  const ids = await matchingIds(params, q);
  const questions = await prisma.question.findMany({
    where: { id: { in: ids } },
    include: {
      tossup: true,
      bonus: { include: { parts: { orderBy: { partNumber: 'asc' } } } },
      author: { select: { id: true, firstName: true, lastName: true, username: true } },
      category: true,
      _count: { select: { comments: true } },
    },
  });
  const byId = new Map(questions.map((question) => [question.id, question]));
  return { commonWordsOnly: false, results: ids.flatMap((id) => byId.get(id) ?? []) };
};
