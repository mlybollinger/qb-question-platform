/** Dealing questions into packet slots, and the rules for moving them. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { api, makeUser, prisma, start, stop } from './helpers';

let editor: any, set: any, history: any, science: any;
const PACKETS = 3;

const add = (categoryId: number, status: 'claimed' | 'written' | 'proofread', count: number) =>
  Promise.all(Array.from({ length: count }, () => prisma.question.create({
    data: { authorId: editor.id, tournamentId: set.id, categoryId, questionType: 'tossup', status },
  })));

before(async () => {
  await start();
  editor = await makeUser('packeteditor');
  history = await prisma.category.create({ data: { name: 'Packet History' } });
  science = await prisma.category.create({ data: { name: 'Packet Science' } });
  set = await prisma.tournament.create({
    data: {
      name: 'Packets',
      numberOfPackets: PACKETS,
      roles: { create: { userId: editor.id, roleName: 'editor' } },
      tournamentCategories: {
        create: [
          { categoryId: history.id, displayOrder: 0, numTossups: 2, numBonuses: 0 },
          { categoryId: science.id, displayOrder: 1, numTossups: 1, numBonuses: 0 },
        ],
      },
    },
  });
  // History has one claim too many for its 6 slots; Science has 1 question for 3.
  await add(history.id, 'claimed', 4);
  await add(history.id, 'written', 2);
  await add(history.id, 'proofread', 1);
  await add(science.id, 'claimed', 1);
});

after(stop);

const packetize = async () => {
  const res = await api('POST', `/tournaments/${set.id}/packetize`, editor);
  assert.equal(res.status, 200);
  return res.body;
};
const slotsOf = async () => (await api('GET', `/packets?tournamentId=${set.id}`, editor)).body
  .flatMap((p: any) => p.packetQuestions);
const move = (from: any, to: any) => api('POST', '/packets/move', editor,
  { questionId: from.questionId, packetId: to.packetId, questionNumber: to.questionNumber });

test('every packet gets the distribution, and questions fill matching slots', async () => {
  const { packets, shortfalls } = await packetize();
  for (const packet of packets) {
    const categories = packet.packetQuestions.map((s: any) => s.categoryId).sort();
    assert.deepEqual(categories, [history.id, history.id, science.id].sort());
  }
  const slots = packets.flatMap((p: any) => p.packetQuestions);
  const filled = slots.filter((s: any) => s.question);
  assert.ok(filled.every((s: any) => s.question.categoryId === s.categoryId));
  assert.equal(filled.length, 7);
  // The claim left over is the one left out.
  assert.equal(filled.filter((s: any) => s.question.status !== 'claimed' && s.categoryId === history.id).length, 3);
  assert.deepEqual(shortfalls.map((s: any) => [s.categoryId, s.needed, s.assigned]), [[science.id, 3, 1]]);
});

test('between packets, only slots of the same category trade', async () => {
  await packetize();
  const slots = await slotsOf();
  const source = slots.find((s: any) => s.question && s.categoryId === science.id);
  const elsewhere = slots.filter((s: any) => s.packetId !== source.packetId);
  assert.equal((await move(source, elsewhere.find((s: any) => s.categoryId === history.id))).status, 400);

  const target = elsewhere.find((s: any) => s.categoryId === science.id);
  assert.equal((await move(source, target)).status, 200);
  const after = await slotsOf();
  const at = (slot: any) => after.find((s: any) => s.id === slot.id);
  assert.equal(at(target).questionId, source.questionId);
  assert.equal(at(source).questionId, null);
  assert.equal(at(source).categoryId, science.id);
});

test('within a packet, a question takes its category along', async () => {
  await packetize();
  const slots = await slotsOf();
  const source = slots.find((s: any) => s.question && s.categoryId === science.id);
  const target = slots.find((s: any) => s.packetId === source.packetId && s.categoryId === history.id);
  assert.equal((await move(source, target)).status, 200);
  const after = await slotsOf();
  const at = (slot: any) => after.find((s: any) => s.id === slot.id);
  assert.deepEqual([at(target).questionId, at(target).categoryId], [source.questionId, science.id]);
  assert.deepEqual([at(source).questionId, at(source).categoryId], [target.questionId, history.id]);
});

test('changing a placed question\'s category empties its slot', async () => {
  await packetize();
  const slot = (await slotsOf()).find((s: any) => s.question && s.categoryId === science.id);
  const res = await api('PUT', `/questions/${slot.questionId}`, editor, { categoryId: history.id });
  assert.equal(res.status, 200);
  assert.ok(res.body.removedFromPacket);
  const now = (await slotsOf()).find((s: any) => s.id === slot.id);
  assert.deepEqual([now.questionId, now.categoryId], [null, science.id]);
});

const claimSlot = (slot: any, user: any, answer = 'Boudica') =>
  api('POST', '/packets/claim', user, { packetId: slot.packetId, questionNumber: slot.questionNumber, answer });
const emptySlot = async () => {
  await packetize();
  return (await slotsOf()).find((s: any) => !s.questionId);
};

test('claiming an empty slot fills it with a claim of its category', async () => {
  const writer = await makeUser('packetwriter');
  await prisma.tournamentRoleAssignment.create({ data: { userId: writer.id, tournamentId: set.id, roleName: 'writer' } });
  const slot = await emptySlot();

  const res = await claimSlot(slot, writer, '  Boudica ');
  assert.equal(res.status, 201);
  assert.equal(res.body.id, slot.id);
  const { question } = (await slotsOf()).find((s: any) => s.id === slot.id);
  assert.deepEqual(
    [question.claim.answer, question.status, question.questionType, question.categoryId, question.authorId, question.tournamentId],
    ['Boudica', 'claimed', 'tossup', slot.categoryId, writer.id, set.id],
  );
});

test('two people claiming one slot at once: one gets it, the other claims nothing', async () => {
  const slot = await emptySlot();
  const before = await prisma.question.count();
  const results = await Promise.all([claimSlot(slot, editor, 'one'), claimSlot(slot, editor, 'two')]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  assert.equal(await prisma.question.count(), before + 1);
});

test('a taken, missing or blank claim is refused, and so is a non-member', async () => {
  const slot = await emptySlot();
  const taken = (await slotsOf()).find((s: any) => s.questionId);
  const outsider = await makeUser('packetoutsider');
  const before = await prisma.question.count();
  assert.equal((await claimSlot(taken, editor)).status, 409);
  assert.equal((await claimSlot({ ...slot, questionNumber: 99 }, editor)).status, 404);
  assert.equal((await claimSlot(slot, editor, '   ')).status, 400);
  assert.equal((await claimSlot(slot, outsider)).status, 403);
  assert.equal(await prisma.question.count(), before);
});
