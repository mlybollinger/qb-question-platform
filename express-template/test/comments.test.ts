/** The comment thread on a question. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { api, makeUser, prisma, start, stop } from './helpers';

let editor: any, writer: any, outsider: any, set: any, question: any;

before(async () => {
  await start();
  [editor, writer, outsider] = await Promise.all(['editor', 'writer', 'outsider'].map(makeUser));
  const category = await prisma.category.create({ data: { name: 'History' } });
  set = await prisma.tournament.create({
    data: {
      name: 'Set',
      roles: { create: [{ userId: editor.id, roleName: 'editor' }, { userId: writer.id, roleName: 'writer' }] },
      tournamentCategories: { create: { categoryId: category.id, displayOrder: 0 } },
    },
  });
  question = await prisma.question.create({
    data: {
      authorId: writer.id, tournamentId: set.id, categoryId: category.id, questionType: 'tossup', status: 'edited',
      tossup: { create: { questionText: 'For 10 points, name this.', answer: '<u>x</u>' } },
    },
  });
});

after(stop);

const path = () => `/questions/${question.id}/comments`;

test('members comment, even on a question they cannot edit, and read the thread in order', async () => {
  assert.equal((await api('POST', path(), editor, { body: 'first' })).status, 201);
  assert.equal((await api('POST', path(), writer, { body: '  second ' })).status, 201);
  const thread = (await api('GET', path(), writer)).body;
  assert.deepEqual(thread.map((c: any) => [c.body, c.author.username]), [['first', 'editor'], ['second', 'writer']]);
});

test('commenting leaves the question version alone', async () => {
  const { updatedDate } = await prisma.question.findUnique({ where: { id: question.id } });
  assert.equal(updatedDate.getTime(), question.updatedDate.getTime());
});

test('lists carry the comment count', async () => {
  const list = (await api('GET', `/questions?tournamentId=${set.id}`, writer)).body;
  assert.equal(list[0]._count.comments, 2);
  const tree = (await api('GET', `/tournaments/${set.id}/categoryTree`, writer)).body;
  assert.match(JSON.stringify(tree), /"_count":\{"comments":2\}/);
});

test('outsiders cannot read or write, and empty comments are refused', async () => {
  assert.equal((await api('GET', path(), outsider)).status, 403);
  assert.equal((await api('POST', path(), outsider, { body: 'hi' })).status, 403);
  assert.equal((await api('POST', path(), editor, { body: '   ' })).status, 400);
});

test('deleting a question removes its comments', async () => {
  assert.equal((await api('DELETE', `/questions/${question.id}`, editor)).status, 204);
  assert.equal(await prisma.comment.count(), 0);
});
