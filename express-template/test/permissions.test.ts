/** What writers and editors may each do. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { api, makeUser, prisma, start, stop } from './helpers';

let editor: any, writer: any, other: any, set: any, categoryId: number;

const rawText = 'For 10 points, name this.\nANSWER: <u>x</u>';

const make = (author: { id: number }, status: string) =>
  prisma.question.create({
    data: {
      authorId: author.id, tournamentId: set.id, categoryId, questionType: 'tossup', status,
      ...(status === 'claimed'
        ? { claim: { create: { answer: 'x' } } }
        : { tossup: { create: { questionText: 'For 10 points, name this.', answer: '<u>x</u>' } } }),
    },
  });

const save = async (user: { id: number }, id: number, extra: object = {}) => {
  const { updatedDate } = await prisma.question.findUniqueOrThrow({ where: { id } });
  return api('PUT', `/questions/${id}`, user, {
    rawText, questionType: 'tossup', categoryId, expectedUpdatedDate: updatedDate, ...extra,
  });
};

before(async () => {
  await start();
  [editor, writer, other] = await Promise.all(['editor', 'writer', 'other'].map(makeUser));
  categoryId = (await prisma.category.create({ data: { name: 'History' } })).id;
  set = await prisma.tournament.create({
    data: {
      name: 'Set',
      numberOfPackets: 1,
      roles: {
        create: [
          { userId: editor.id, roleName: 'editor' },
          { userId: writer.id, roleName: 'writer' },
          { userId: other.id, roleName: 'writer' },
        ],
      },
    },
  });
});

after(stop);

test('a writer edits their own claim and written question', async () => {
  const claim = await make(writer, 'claimed');
  const written = await save(writer, claim.id, { status: 'claimed' });
  assert.equal(written.status, 200);
  assert.equal(written.body.status, 'written');
  assert.equal((await save(writer, claim.id, { status: 'written' })).status, 200);
  const second = await make(writer, 'claimed');
  assert.equal((await save(writer, second.id, { status: 'written' })).status, 200);
});

test("a writer cannot edit another writer's question", async () => {
  const q = await make(other, 'written');
  assert.equal((await save(writer, q.id)).status, 403);
});

test('a writer cannot edit their own edited or proofread question, until it is reopened', async () => {
  for (const status of ['edited', 'proofread']) {
    const q = await make(writer, status);
    assert.equal((await save(writer, q.id)).status, 403);
  }
  const q = await make(writer, 'edited');
  assert.equal((await api('PUT', `/questions/${q.id}`, editor, { status: 'written' })).status, 200);
  assert.equal((await save(writer, q.id)).status, 200);
});

test('only an editor changes status or moves a question', async () => {
  const q = await make(writer, 'written');
  assert.equal((await api('PUT', `/questions/${q.id}`, writer, { status: 'edited' })).status, 403);
  const elsewhere = await prisma.tournament.create({
    data: { name: 'Elsewhere', roles: { create: { userId: writer.id, roleName: 'editor' } } },
  });
  assert.equal((await api('PUT', `/questions/${q.id}`, writer, { tournamentId: elsewhere.id })).status, 403);
  const created = await api('POST', '/questions', writer, {
    tournamentId: set.id, categoryId, questionType: 'tossup', rawText, status: 'proofread',
  });
  assert.equal(created.status, 403);
  assert.equal((await api('PUT', `/questions/${q.id}`, editor, { status: 'proofread' })).status, 200);
});

test('a writer deletes only their own unwritten claim', async () => {
  const remove = async (user: { id: number }, author: { id: number }, status: string) =>
    (await api('DELETE', `/questions/${(await make(author, status)).id}`, user)).status;
  assert.equal(await remove(writer, writer, 'claimed'), 204);
  assert.equal(await remove(writer, writer, 'written'), 403);
  assert.equal(await remove(writer, other, 'claimed'), 403);
  assert.equal(await remove(editor, writer, 'proofread'), 204);
});

test('only an editor manages the set, its members and packets', async () => {
  const packet = await prisma.packet.create({ data: { tournamentId: set.id, packetNumber: 1 } });
  const attempts: [string, string, object?][] = [
    ['PUT', `/tournaments/${set.id}`, { name: 'Renamed' }],
    ['PUT', `/tournaments/${set.id}/distribution`, []],
    ['POST', `/tournaments/${set.id}/packetize`],
    ['DELETE', `/tournaments/${set.id}/categories/${categoryId}`],
    ['DELETE', `/tournaments/${set.id}`],
    ['POST', `/tournaments/${set.id}/members`, { username: 'writer', role: 'editor' }],
    ['DELETE', `/tournaments/${set.id}/members/${other.id}`],
    ['POST', '/packets', { tournamentId: set.id, packetNumber: 2 }],
    ['POST', '/packets/move', { packetId: packet.id, questionId: 1, questionNumber: 1 }],
    ['PUT', `/packets/${packet.id}`, { packetNumber: 5 }],
    ['DELETE', `/packets/${packet.id}`],
  ];
  for (const [method, path, body] of attempts) {
    assert.equal((await api(method, path, writer, body)).status, 403, `${method} ${path}`);
  }
  assert.equal((await api('PUT', `/tournaments/${set.id}`, editor, { name: 'Renamed' })).status, 200);
  assert.equal((await api('POST', `/tournaments/${set.id}/packetize`, editor)).status, 200);
});

test('a writer can still read the set and claim', async () => {
  for (const path of [`/tournaments/${set.id}`, `/tournaments/${set.id}/members`, `/packets?tournamentId=${set.id}`]) {
    assert.equal((await api('GET', path, writer)).status, 200, path);
  }
  const claim = await api('POST', '/questions/claim', writer, {
    tournamentId: set.id, categoryId, questionType: 'tossup', answer: 'x',
  });
  assert.equal(claim.status, 201);
});

test('a set keeps at least one editor', async () => {
  const res = await api('DELETE', `/tournaments/${set.id}/members/${editor.id}`, editor);
  assert.equal(res.status, 400);
});
