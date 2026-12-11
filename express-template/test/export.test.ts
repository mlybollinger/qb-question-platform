/** Downloading packets as .docx files. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import JSZip from 'jszip';
import { api, download, makeUser, prisma, start, stop } from './helpers';
import { parseMarkup } from '../src/lib/markup';

let editor: any, outsider: any, set: any;

before(async () => {
  await start();
  editor = await makeUser('editor');
  outsider = await makeUser('outsider');
  const category = await prisma.category.create({ data: { name: 'History' } });
  set = await prisma.tournament.create({
    data: {
      name: 'Spring Open: 2027',
      numberOfPackets: 2,
      roles: { create: { userId: editor.id, roleName: 'editor' } },
      tournamentCategories: { create: { categoryId: category.id, displayOrder: 0, numTossups: 1, numBonuses: 1 } },
    },
  });
  const base = { authorId: editor.id, tournamentId: set.id, categoryId: category.id };
  // One tossup for two packets, so one slot stays empty.
  await prisma.question.create({
    data: {
      ...base, questionType: 'tossup',
      tossup: {
        create: {
          questionText: '**Bold clue** about *Ulysses* by <PronunciationGuide word="Goethe" pg="GUR-tuh" />. For 10 points, name this.',
          answer: '<u>**Faust**</u> [or _Dr. Faustus_] & <others>',
        },
      },
    },
  });
  for (const n of [1, 2]) {
    await prisma.question.create({
      data: {
        ...base, questionType: 'bonus',
        bonus: {
          create: {
            bonusLeadin: `Leadin ${n}.`,
            parts: { create: [1, 2, 3].map((p) => ({ partNumber: p, text: `[10e] Part ${p}.`, answer: `<u>answer ${p}</u>` })) },
          },
        },
      },
    });
  }
});

after(stop);

test('markup becomes formatted runs, and unpaired marks stay as text', () => {
  assert.deepEqual(parseMarkup('a <u>**b**</u> _c_ 2 * 3'), [
    { text: 'a ' }, { underline: true, bold: true, text: 'b' }, { text: ' ' },
    { underline: true, text: 'c' }, { text: ' 2 ' }, { text: '*' }, { text: ' 3' },
  ]);
});

test('nothing to download before packetizing', async () => {
  assert.equal((await download(`/tournaments/${set.id}/export`, editor)).status, 400);
});

test('only members can download', async () => {
  assert.equal((await download(`/tournaments/${set.id}/export`, outsider)).status, 403);
});

test('downloads one formatted .docx per packet', async () => {
  assert.equal((await api('POST', `/tournaments/${set.id}/packetize`, editor)).status, 200);
  const res = await download(`/tournaments/${set.id}/export`, editor);
  assert.equal(res.status, 200);
  const zip = await JSZip.loadAsync(res.body);
  assert.deepEqual(Object.keys(zip.files).sort(), ['Spring-Open-2027-packet-01.docx', 'Spring-Open-2027-packet-02.docx']);

  let all = '';
  for (const [name, file] of Object.entries(zip.files)) {
    const docx = await file.async('nodebuffer');
    if (process.env.EXPORT_SAMPLE_DIR) writeFileSync(`${process.env.EXPORT_SAMPLE_DIR}/${name}`, docx);
    const parts = await JSZip.loadAsync(docx);
    all += await parts.file('word/document.xml')!.async('string');
    // Everything is 10 pt (20 half-points) Times New Roman, headings included.
    const styles = await parts.file('word/styles.xml')!.async('string');
    for (const id of ['Heading1', 'Heading2']) {
      const heading = styles.match(new RegExp(`<w:style [^>]*w:styleId="${id}".*?</w:style>`, 's'))![0];
      assert.match(heading, /w:ascii="Times New Roman"/);
      assert.match(heading, /<w:sz w:val="20"\/>/);
    }
    assert.match(styles.match(/<w:docDefaults>.*?<\/w:docDefaults>/s)![0], /<w:sz w:val="20"\/>/);
  }
  const runs = all.match(/<w:r>.*?<\/w:r>/g)!;
  const run = (text: string) => runs.find((r) => r.includes(`>${text}</w:t>`))!;
  assert.match(run('Bold clue'), /<w:b\/>/);
  assert.match(run('Ulysses'), /<w:i\/>/);
  assert.match(run('Faust'), /<w:u [^>]*\/>/);
  assert.match(run('Faust'), /<w:b\/>/);
  assert.match(run('Dr. Faustus'), /<w:u [^>]*\/>/);
  assert.match(all, /Goethe \(&quot;GUR-tuh&quot;\)/);
  assert.match(all, /&lt;editor T, History&gt;/);
  assert.equal(all.match(/\[No question in this slot\]/g)!.length, 1);
});
