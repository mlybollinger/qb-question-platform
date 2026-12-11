import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import JSZip from 'jszip';
import prisma from '../lib/prisma';
import { HttpError } from '../lib/httpError';
import { parseMarkup } from '../lib/markup';

const questionInclude = {
  tossup: true,
  bonus: { include: { parts: { orderBy: { partNumber: 'asc' as const } } } },
  category: true,
  author: { select: { firstName: true, lastName: true } },
};

const loadSet = (id: number) =>
  prisma.tournament.findUniqueOrThrow({
    where: { id },
    include: {
      tournamentCategories: true,
      packets: {
        orderBy: { packetNumber: 'asc' },
        include: { packetQuestions: { include: { question: { include: questionInclude } } } },
      },
    },
  });

type LoadedSet = Awaited<ReturnType<typeof loadSet>>;
type Packet = LoadedSet['packets'][number];
type Question = NonNullable<Packet['packetQuestions'][number]['question']>;
type Type = 'tossup' | 'bonus';

// Word sizes are in half-points. Headings match the body, set apart by bold. BODY also
// goes on each run, because some viewers ignore document and style defaults.
const BODY = { font: 'Times New Roman', size: 20 };
const HEADING = { run: { ...BODY, bold: true, color: '000000' } };

// Control characters aren't allowed in XML and would leave Word unable to open the file.
const clean = (text: string) => text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');

/** Marked-up text as Word runs, keeping its line breaks. */
const runs = (text: string) =>
  parseMarkup(clean(text)).flatMap(({ text: value, bold, italics, underline }) =>
    value.split(/\r?\n/).map((line, i) =>
      new TextRun({ ...BODY, text: line, bold, italics, underline: underline ? {} : undefined, break: i > 0 ? 1 : 0 })));

// keepNext/keepLines hold a question and its answers together across page breaks.
const line = (text: string, { prefix = '', keepNext = true, spaceAfter = 0 } = {}) =>
  new Paragraph({
    keepNext,
    keepLines: true,
    spacing: { after: spaceAfter },
    children: [...(prefix ? [new TextRun({ ...BODY, text: prefix })] : []), ...runs(text)],
  });

const headingLine = (text: string, level: typeof HeadingLevel[keyof typeof HeadingLevel], spaceAfter = 0) =>
  new Paragraph({
    heading: level,
    spacing: { after: spaceAfter },
    children: [new TextRun({ ...BODY, bold: true, text })],
  });

const questionParagraphs = (number: number, question: Question | null | undefined): Paragraph[] => {
  const prefix = `${number}. `;
  if (!question || (!question.tossup && !question.bonus)) {
    return [line('[No question in this slot]', { prefix, keepNext: false, spaceAfter: 240 })];
  }
  const body = question.tossup
    ? [
        line(question.tossup.questionText, { prefix }),
        line(question.tossup.answer, { prefix: 'ANSWER: ' }),
      ]
    : [
        line(question.bonus!.bonusLeadin ?? '', { prefix }),
        ...question.bonus!.parts.flatMap((part) => [line(part.text), line(part.answer, { prefix: 'ANSWER: ' })]),
      ];
  const author = `${question.author.firstName} ${question.author.lastName}`;
  return [...body, line('', { prefix: clean(`<${author}, ${question.category.name}>`), keepNext: false, spaceAfter: 240 })];
};

/** How many tossups and bonuses the distribution puts in each packet. */
const perPacket = (set: LoadedSet) => {
  // As in packetizing: a category listed twice counts once.
  const byCategory = new Map<number, { tossup: number; bonus: number }>();
  for (const row of set.tournamentCategories) {
    if (row.categoryId === null) continue;
    const c = byCategory.get(row.categoryId) ?? { tossup: 0, bonus: 0 };
    byCategory.set(row.categoryId, {
      tossup: Math.max(c.tossup, row.numTossups ?? 0),
      bonus: Math.max(c.bonus, row.numBonuses ?? 0),
    });
  }
  const total = (type: Type) => [...byCategory.values()].reduce((sum, c) => sum + c[type], 0);
  return { tossup: total('tossup'), bonus: total('bonus') };
};

const packetDocument = (setName: string, packet: Packet, expected: Record<Type, number>) => {
  const section = (type: Type, heading: string) => {
    const slots = new Map(
      packet.packetQuestions.filter((pq) => pq.questionType === type).map((pq) => [pq.questionNumber, pq.question]));
    const count = Math.max(expected[type], ...slots.keys());
    if (count === 0) return [];
    return [
      headingLine(heading, HeadingLevel.HEADING_2, 240),
      ...Array.from({ length: count }, (_, i) => questionParagraphs(i + 1, slots.get(i + 1))).flat(),
    ];
  };
  return new Document({
    styles: { default: { document: { run: BODY }, heading1: HEADING, heading2: HEADING } },
    sections: [{
      children: [
        headingLine(clean(`${setName}: Packet ${packet.packetNumber}`), HeadingLevel.HEADING_1),
        ...section('tossup', 'Tossups'),
        ...section('bonus', 'Bonuses'),
      ],
    }],
  });
};

const fileName = (name: string) => name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'set';

/** One .docx per packet of the set, zipped. */
export const exportPackets = async (tournamentId: number): Promise<Buffer> => {
  const set = await loadSet(tournamentId);
  // As on the Packetizing page, packets beyond the set's packet count are left out.
  const packets = set.packets.filter((p) => !set.numberOfPackets || p.packetNumber <= set.numberOfPackets);
  if (!packets.some((p) => p.packetQuestions.some((pq) => pq.question))) {
    throw new HttpError('There are no packets to download yet. Packetize the set first.', 400);
  }
  const expected = perPacket(set);
  const zip = new JSZip();
  for (const packet of packets) {
    const name = `${fileName(set.name)}-packet-${String(packet.packetNumber).padStart(2, '0')}.docx`;
    zip.file(name, await Packer.toBuffer(packetDocument(set.name, packet, expected)));
  }
  return zip.generateAsync({ type: 'nodebuffer' });
};
