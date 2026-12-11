/** Security tests. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { api, makeUser, prisma, start, stop } from './helpers';

let mallory: any, alice: any, categoryId: number, mallorySet: any, aliceSet: any;

const makeSet = (name: string, userId: number) =>
  prisma.tournament.create({ data: { name, roles: { create: { userId, roleName: 'editor' } } } });

const makeQuestion = (authorId: number, tournamentId: number) =>
  prisma.question.create({
    data: {
      authorId, tournamentId, categoryId, questionType: 'tossup',
      tossup: { create: { questionText: 'For 10 points, name this.', answer: '<u>x</u>' } },
    },
  });

const isMember = async (userId: number, tournamentId: number) =>
  (await prisma.tournamentRoleAssignment.count({ where: { userId, tournamentId } })) > 0;

before(async () => {
  await start();
  mallory = await makeUser('mallory');
  alice = await makeUser('alice');
  categoryId = (await prisma.category.create({ data: { name: 'History' } })).id;
  mallorySet = await makeSet('Mallory set', mallory.id);
  aliceSet = await makeSet('Alice set', alice.id);
});

after(stop);

test('profile update cannot add a role on another set', async () => {
  await api('PUT', `/users/${mallory.id}`, mallory, {
    tournamentRoles: { create: { tournamentId: aliceSet.id, roleName: 'editor' } },
  });
  assert.equal(await isMember(mallory.id, aliceSet.id), false);
});

test('profile update still changes profile fields, and validates them', async () => {
  const ok = await api('PUT', `/users/${mallory.id}`, mallory, { firstName: 'Mal' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.firstName, 'Mal');
  assert.equal((await api('PUT', `/users/${mallory.id}`, mallory, { username: 'a b' })).status, 400);
});

test('other accounts and emails cannot be read', async () => {
  const list = await api('GET', '/users', mallory);
  assert.ok(!JSON.stringify(list.body).includes('alice@example.com'));
  const one = await api('GET', `/users/${alice.id}`, mallory);
  assert.equal(one.status, 403);
});

test('set update cannot pull in another set\'s question', async () => {
  const q = await makeQuestion(alice.id, aliceSet.id);
  await api('PUT', `/tournaments/${mallorySet.id}`, mallory, { questions: { connect: { id: q.id } } });
  assert.equal((await prisma.question.findUnique({ where: { id: q.id } })).tournamentId, aliceSet.id);
});

test('set update still changes set fields', async () => {
  const res = await api('PUT', `/tournaments/${mallorySet.id}`, mallory, { numberOfPackets: 3 });
  assert.equal(res.status, 200);
  assert.equal(res.body.numberOfPackets, 3);
});

test('question update cannot move it into another set through a nested write', async () => {
  const q = await makeQuestion(mallory.id, mallorySet.id);
  await api('PUT', `/questions/${q.id}`, mallory, { tournament: { connect: { id: aliceSet.id } } });
  assert.equal((await prisma.question.findUnique({ where: { id: q.id } })).tournamentId, mallorySet.id);
});

test('question text update cannot carry a nested write', async () => {
  const q = await makeQuestion(mallory.id, mallorySet.id);
  await api('PUT', `/questions/${q.id}`, mallory, {
    tossup: { question: { update: { tournamentId: aliceSet.id } } },
    expectedUpdatedDate: q.updatedDate,
  });
  assert.equal((await prisma.question.findUnique({ where: { id: q.id } })).tournamentId, mallorySet.id);
});

test('question create cannot place it in another set\'s packet', async () => {
  const packet = await prisma.packet.create({ data: { tournamentId: aliceSet.id, packetNumber: 1 } });
  await api('POST', '/questions', mallory, {
    tournamentId: mallorySet.id, categoryId, questionType: 'tossup',
    tossup: { questionText: 'For 10 points, name this.', answer: '<u>x</u>' },
    packetQuestions: { create: { packetId: packet.id, questionNumber: 1, questionType: 'tossup' } },
  });
  assert.equal(await prisma.packetQuestion.count({ where: { packetId: packet.id } }), 0);
});

test('packet create cannot attach another set\'s question', async () => {
  const q = await makeQuestion(alice.id, aliceSet.id);
  await api('POST', '/packets', mallory, {
    tournamentId: mallorySet.id, packetNumber: 1,
    packetQuestions: { create: { questionId: q.id, questionNumber: 1, questionType: 'tossup' } },
  });
  assert.equal(await prisma.packetQuestion.count({ where: { questionId: q.id } }), 0);
});

test('packet update cannot move it into another set', async () => {
  const packet = await prisma.packet.create({ data: { tournamentId: mallorySet.id, packetNumber: 2 } });
  await api('PUT', `/packets/${packet.id}`, mallory, { tournament: { connect: { id: aliceSet.id } } });
  assert.equal((await prisma.packet.findUnique({ where: { id: packet.id } })).tournamentId, mallorySet.id);
});

test('the requests the editor sends still create, save and mark a question', async () => {
  const rawText = 'For 10 points, name this.\nANSWER: <u>x</u>';
  const created = await api('POST', '/questions', mallory, {
    tournamentId: mallorySet.id, categoryId, questionType: 'tossup', rawText,
  });
  assert.equal(created.status, 201);
  const path = `/questions/${created.body.id}`;
  const saved = await api('PUT', path, mallory, {
    rawText: rawText.replace('this', 'that'), questionType: 'tossup', categoryId, status: 'written',
    expectedUpdatedDate: created.body.updatedDate,
  });
  assert.equal(saved.status, 200);
  assert.match(saved.body.tossup.questionText, /name that/);
  const marked = await api('PUT', path, mallory, { status: 'edited' });
  assert.equal(marked.body.status, 'edited');
});

test('repeated failed logins are rate limited', async () => {
  const statuses: number[] = [];
  for (let i = 0; i < 12; i++) {
    statuses.push((await api('POST', '/auth/login', undefined, { username: 'alice', password: 'wrong' })).status);
  }
  assert.equal(statuses.at(-1), 429);
});

test('repeated signups are rate limited', async () => {
  let last = 0;
  for (let i = 0; i < 22; i++) {
    last = (await api('POST', '/users', undefined, {
      firstName: 'a', lastName: 'b', username: `signup${i}`, password: 'password123',
    })).status;
  }
  assert.equal(last, 429);
});
