import { QuestionStatus } from '@prisma/client';
import prisma from '../lib/prisma';
import * as questionService from './question.service';
import { categoryFromTag, parseQuestions, ParsedQuestion } from '../lib/importParser';
import { parseBonus, parseTossup } from '../lib/questionParser';
import { validateBonusFields, validateTossupFields } from '../lib/questionValidation';

const setCategories = async (tournamentId: number) => {
  const rows = await prisma.tournamentCategory.findMany({ where: { tournamentId }, include: { category: true } });
  return rows.flatMap((row) => (row.category ? [row.category] : []));
};

/** The fields to save, or why the question can't be saved: the same checks as the editor. */
const check = ({ questionType, text, errors }: ParsedQuestion) => {
  if (errors.length) return { errors };
  try {
    if (questionType === 'tossup') {
      const tossup = parseTossup(text);
      if (!tossup) return { errors: ['The answer must be a single "ANSWER:" line after the question'] };
      return { errors: Object.values(validateTossupFields(tossup)), tossup };
    }
    const bonus = parseBonus(text)!;
    return {
      errors: Object.entries(validateBonusFields(bonus)).map(([field, message]) =>
        `Part ${Number(field.match(/\d+/)![0]) + 1}: ${message}`),
      bonus,
    };
  } catch (err: any) {
    return { errors: [err.message as string] };
  }
};

/** Reads text into questions without saving anything. */
export const preview = async (tournamentId: number, text: string) => {
  // Main categories are only headings when picking a category, so a tag can't choose one.
  const categories = (await setCategories(tournamentId)).filter((c) => c.parentId !== null);
  const { questions, ignored } = parseQuestions(text);
  return {
    ignored,
    questions: questions.map((question) => ({
      questionType: question.questionType,
      text: question.text,
      categoryId: categoryFromTag(question.tag, categories),
      errors: check(question).errors,
    })),
  };
};

/** Saves each question that passes, as written and belonging to the importer. */
export const importQuestions = async (
  tournamentId: number,
  authorId: number,
  items: { text: string; categoryId: number }[]
) => {
  const allowed = new Set((await setCategories(tournamentId)).map((c) => c.id));
  const imported: number[] = [];
  const failed: { index: number; errors: string[] }[] = [];

  for (const [index, { text, categoryId }] of items.entries()) {
    const { questions } = parseQuestions(text);
    const result = questions.length === 1 ? check(questions[0]) : { errors: ['Each entry must hold exactly one question'] };
    if (!allowed.has(categoryId)) result.errors.push("Choose one of the set's categories");
    if (result.errors.length) {
      failed.push({ index, errors: result.errors });
      continue;
    }
    await questionService.create({
      tournamentId,
      authorId,
      categoryId,
      questionType: questions[0].questionType,
      status: QuestionStatus.written,
      tossup: 'tossup' in result ? result.tossup : undefined,
      bonus: 'bonus' in result ? result.bonus : undefined,
    });
    imported.push(index);
  }
  return { imported, failed };
};
