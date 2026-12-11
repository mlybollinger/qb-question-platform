/** A save made from an outdated copy of a question is refused. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { api, makeUser, prisma, start, stop } from './helpers';

let user: any, set: any, categoryId: number;

const body = (text: string) => ({ questionType: 'tossup', rawText: `For 10 points, ${text}.\nANSWER: <u>x</u>` });

const makeQuestion = async () =>
  (await api('POST', '/questions', user, { tournamentId: set.id, categoryId, ...body('first') })).body;

const stored = (id: number) =>
  prisma.question.findUnique({ where: { id }, include: { tossup: true } });

before(async () => {
  await start();
  user = await makeUser('editor');
  categoryId = (await prisma.category.create({ data: { name: 'History' } })).id;
  set = await prisma.tournament.create({ data: { name: 'Set', roles: { create: { userId: user.id, roleName: 'editor' } } } });
});

after(stop);

const save = (id: number, expectedUpdatedDate: string, text: string) =>
  api('PUT', `/questions/${id}`, user, { ...body(text), expectedUpdatedDate });

test('a second save from the same version is refused and changes nothing', async () => {
  const q = await makeQuestion();
  const first = await save(q.id, q.updatedDate, 'mine');
  assert.equal(first.status, 200);
  assert.equal((await save(q.id, q.updatedDate, 'stale')).status, 409);
  assert.match((await stored(q.id)).tossup.questionText, /mine/);
  assert.equal((await save(q.id, first.body.updatedDate, 'next')).status, 200);
});

test('of two simultaneous saves, exactly one wins', async () => {
  for (let i = 0; i < 5; i++) {
    const q = await makeQuestion();
    const results = await Promise.all([save(q.id, q.updatedDate, 'a'), save(q.id, q.updatedDate, 'b')]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  }
});

test('a status change also makes older copies stale', async () => {
  const q = await makeQuestion();
  assert.equal((await api('PUT', `/questions/${q.id}`, user, { status: 'edited' })).status, 200);
  assert.equal((await save(q.id, q.updatedDate, 'stale')).status, 409);
  assert.equal((await stored(q.id)).status, 'edited');
});

test('saving text requires the version', async () => {
  const q = await makeQuestion();
  assert.equal((await api('PUT', `/questions/${q.id}`, user, body('blind'))).status, 400);
});
