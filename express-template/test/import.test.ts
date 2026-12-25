/** Importing questions from text. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { api, makeUser, prisma, start, stop } from './helpers';
import { parseQuestions } from '../src/lib/importParser';

let writer: any, outsider: any, set: any, history: any;

const PACKET = `Spring Open: Packet 1
Edited by Somebody
Tossups
1. This island has **a *big* city**. For 10 points, name it.
ANSWER: <u>**Sardinia**</u> [or <u>Sardegna</u>]
<Jane Doe, European History>
**2.** For 10 points, name this formula {a} < b.
**ANSWER:** <u>discriminant</u> <John Roe - Other Science>
3. This one has no underline. For 10 points, name it.
ANSWER: Crete
Bonuses
1. Answer these about islands. For 10 points each:
[10e] Name this one.
ANSWER: <u>Malta</u>
**[10m]** And this one.
ANSWER: <u>Cyprus</u>
[10h] And this.
**ANSWER: <u>Rhodes</u>**
<Jane Doe, European History>
2. Bare markers. For 10 points each:
[10] One.
ANSWER: <u>a</u>
[10] Two.
ANSWER: <u>b</u>
[10] Three.
ANSWER: <u>c</u>`;

before(async () => {
  await start();
  [writer, outsider] = await Promise.all(['writer', 'outsider'].map(makeUser));
  const group = await prisma.category.create({ data: { name: 'History' } });
  history = await prisma.category.create({ data: { name: 'European History', parentId: group.id } });
  set = await prisma.tournament.create({
    data: {
      name: 'Set',
      roles: { create: { userId: writer.id, roleName: 'writer' } },
      tournamentCategories: { create: { categoryId: history.id, displayOrder: 0 } },
    },
  });
});

after(stop);

const preview = (text: string, user = writer) => api('POST', `/tournaments/${set.id}/import/preview`, user, { text });

test('splits a packet into questions, flagging the ones that fail the checks', async () => {
  const { body } = await preview(PACKET);
  const [first, second, third, bonus, bare] = body.questions;
  assert.equal(body.questions.length, 5);
  assert.equal(first.text, 'This island has **a *big* city**. For 10 points, name it.\nANSWER: <u>**Sardinia**</u> [or <u>Sardegna</u>]');
  assert.deepEqual([first.categoryId, first.errors], [history.id, []]);
  assert.equal(second.text, 'For 10 points, name this formula \\{a} \\< b.\nANSWER: <u>discriminant</u>');
  assert.deepEqual([second.categoryId, second.errors], [null, []]);
  assert.match(third.errors[0], /underlined/);
  assert.equal(bonus.questionType, 'bonus');
  assert.match(bonus.text, /\n\[10m\] And this one\.\nANSWER: <u>Cyprus<\/u>\n/);
  assert.match(bonus.text, /ANSWER: \*\*<u>Rhodes<\/u>\*\*$/);
  assert.deepEqual([bonus.categoryId, bonus.errors], [history.id, []]);
  assert.equal(bare.errors.length, 3);
  assert.deepEqual(body.ignored, ['Edited by Somebody']);
  assert.equal(await prisma.question.count(), 0);
});

test('a tag naming a main category is left for the importer to choose, unless a subcategory shares the name', async () => {
  const other = await prisma.category.create({ data: { name: 'Other' } });
  const otherLeaf = await prisma.category.create({ data: { name: 'Other', parentId: other.id } });
  const extra = [history.parentId, otherLeaf.id, other.id];
  await prisma.tournamentCategory.createMany({
    data: extra.map((categoryId, i) => ({ tournamentId: set.id, categoryId, displayOrder: i + 1 })),
  });
  const { body } = await preview('1. For 10 points, x.\nANSWER: <u>x</u>\n<Jane Doe, History>\n2. For 10 points, y.\nANSWER: <u>y</u>\n<Jane Doe, Other>');
  assert.deepEqual(body.questions.map((q: any) => q.categoryId), [null, otherLeaf.id]);

  const listed = await api('GET', `/tournaments/${set.id}/categories`, writer);
  assert.deepEqual(listed.body.map((c: any) => [c.name, c.parent?.name]), [
    ['European History', 'History'], ['History', undefined], ['Other', 'Other'], ['Other', undefined],
  ]);
});

test('a preview text reads back the same way', () => {
  for (const q of parseQuestions(PACKET).questions) {
    assert.equal(parseQuestions(q.text).questions[0].text, q.text);
  }
});

test('a numbered question with no answer is reported, not dropped', () => {
  const { questions } = parseQuestions('1. Fine. For 10 points, x.\nANSWER: <u>x</u>\n2. Cut off');
  assert.match(questions[1].errors[0], /no "ANSWER:" line/);
});

test('a writer imports the valid ones as written, under their own name', async () => {
  const { body } = await preview(PACKET);
  const questions = body.questions.map((q: any) => ({ text: q.text, categoryId: history.id }));
  const res = await api('POST', `/tournaments/${set.id}/import`, writer, { questions });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.imported, [0, 1, 3]);
  assert.deepEqual(res.body.failed.map((f: any) => f.index), [2, 4]);
  const saved = await prisma.question.findMany();
  assert.equal(saved.length, 3);
  assert.ok(saved.every((q: any) => q.status === 'written' && q.authorId === writer.id));
});

test('refuses other categories and outsiders, and takes a long paste', async () => {
  const other = await prisma.category.create({ data: { name: 'Elsewhere' } });
  const res = await api('POST', `/tournaments/${set.id}/import`, writer, {
    questions: [{ text: 'For 10 points, x.\nANSWER: <u>x</u>', categoryId: other.id }],
  });
  assert.deepEqual(res.body.imported, []);
  assert.equal((await preview(PACKET, outsider)).status, 403);
  assert.equal((await preview('filler\n'.repeat(40_000))).status, 200);
});
