// Splits a block of marked-up text in the standard quizbowl layout into questions:
//
//   1. question text            1. leadin
//   ANSWER: answerline          [10e] part
//   <Author, Category>          ANSWER: answerline      (three parts)

export type ParsedQuestion = {
  questionType: 'tossup' | 'bonus';
  /** The question as the editor writes it, without its number or tag. */
  text: string;
  /** What the <…> tag said, if there was one. */
  tag?: string;
  /** Layout problems the editor's own format can't express. */
  errors: string[];
};

export type ParseResult = { questions: ParsedQuestion[]; ignored: string[] };

const MARK = String.raw`(?:\*\*\*|\*\*|\*|_|<u>|<\/u>)`;
const MARKS = `(${MARK}*)`;
const ALL_MARKS = new RegExp(MARK, 'g');
const ANSWER = new RegExp(`^${MARKS}\\s*ANSWER\\s*:${MARKS}\\s*`, 'i');
const NUMBER = new RegExp(`^${MARKS}\\s*\\d{1,3}\\s*[.)]${MARKS}\\s+`);
const PART = new RegExp(`^${MARKS}\\s*\\\\?\\[(\\d{1,2})([emh]?)\\\\?\\]${MARKS}\\s*`, 'i');
const TAG = /\s*\\?<(?!\/?u>|PronunciationGuide)([^<>]*?)\\?>\s*$/;
const HEADER = /^((toss-?ups?|bonus(es)?|extras?|tie-?breakers?)\s*:?|.*\bpacket\s*\d+|\[no question in this slot\])$/i;

const plain = (line: string) => line.replace(ALL_MARKS, '').trim();

// Removing a prefix can leave marks that were opened inside it and close later: keep those.
const stillOpen = (...groups: string[]) => {
  const open: string[] = [];
  // Matched group by group: joined, "**" + "**" would read as "***" + "*".
  for (const mark of groups.flatMap((g) => g.match(ALL_MARKS) ?? [])) {
    const at = open.lastIndexOf(mark === '</u>' ? '<u>' : mark);
    if (at !== -1) open.splice(at, 1);
    else if (mark !== '</u>') open.push(mark);
  }
  return open.join('');
};

const answerOf = (line: string) => line.replace(ANSWER, (_, a, b) => stillOpen(a, b));
const withoutNumber = (line: string) => line.replace(NUMBER, (_, a, b) => stillOpen(a, b));
const asPart = (line: string) =>
  line.replace(PART, (_, a, value, difficulty, b) => `[${value}${difficulty.toLowerCase()}] ${stillOpen(a, b)}`);

const isAnswer = (line: string) => ANSWER.test(line);
const isPart = (line: string) => PART.test(line);

// A tag alone on its line, possibly formatted, e.g. *<Smith, History>*.
const tagLine = (line: string | undefined) => {
  const match = line === undefined ? null : plain(line).match(TAG);
  return match && match.index === 0 ? match[1] : undefined;
};

// Text that the editor would read as a tag or an expression is escaped.
const escape = (text: string) => text.replace(/(?<!\\)(<(?!\/?u>|PronunciationGuide\s)|\{)/g, '\\$1');

export const parseQuestions = (input: string): ParseResult => {
  const lines = input.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !HEADER.test(plain(l)));
  const questions: ParsedQuestion[] = [];
  const ignored: string[] = [];
  let buffer: string[] = [];

  // Everything before a question's number is front matter, not part of the question.
  const fromNumber = (block: string[]) => {
    let start = block.length - 1;
    while (start >= 0 && !NUMBER.test(block[start])) start--;
    if (start === -1) return block;
    ignored.push(...block.slice(0, start));
    return [withoutNumber(block[start]), ...block.slice(start + 1)];
  };

  for (let i = 0; i < lines.length; i++) {
    if (!isAnswer(lines[i])) {
      buffer.push(lines[i]);
      continue;
    }
    if (!buffer.length) {
      ignored.push(lines[i]);
      continue;
    }
    const block = fromNumber(buffer);
    buffer = [];
    let tag: string | undefined;
    // A tag can also end an answer line.
    const readAnswer = (line: string) => {
      const answer = answerOf(line);
      const match = answer.match(TAG);
      if (!match) return answer;
      tag = match[1];
      return answer.slice(0, match.index);
    };

    const errors: string[] = [];
    let questionType: ParsedQuestion['questionType'] = 'tossup';
    let text: string;
    const firstPart = block.findIndex(isPart);
    if (firstPart === -1) {
      text = `${block.join('\n')}\nANSWER: ${readAnswer(lines[i])}`;
    } else {
      questionType = 'bonus';
      const leadin = block.slice(0, firstPart).join(' ');
      const parts = [{ text: asPart(block.slice(firstPart).join(' ')), answer: readAnswer(lines[i]) }];
      while (lines[i + 1] !== undefined && isPart(lines[i + 1])) {
        let end = i + 1;
        while (end < lines.length && !isAnswer(lines[end])) end++;
        if (end === lines.length) break;
        parts.push({ text: asPart(lines.slice(i + 1, end).join(' ')), answer: readAnswer(lines[end]) });
        i = end;
      }
      if (!leadin) errors.push('A bonus needs a leadin before its first part');
      if (parts.length !== 3) errors.push(`A bonus needs three parts; this one has ${parts.length}`);
      parts.forEach((part, n) => {
        if (!/^\[10[emh]\] \S/.test(part.text)) errors.push(`Start part ${n + 1} with [10e], [10m] or [10h]`);
      });
      text = [leadin, ...parts.flatMap((p) => [p.text, `ANSWER: ${p.answer}`])].join('\n');
    }

    const next = tagLine(lines[i + 1]);
    if (next !== undefined) {
      tag = next;
      i++;
    }
    questions.push({ questionType, text: escape(text), tag, errors });
  }

  // Anything left that looks like a question is reported, not silently dropped.
  if (buffer.some((l) => NUMBER.test(l) || isPart(l))) {
    questions.push({ questionType: 'tossup', text: escape(fromNumber(buffer).join('\n')), errors: ['There is no "ANSWER:" line'] });
  } else {
    ignored.push(...buffer);
  }
  return { questions, ignored };
};

/** The category a tag names, matching whole pieces of it, e.g. <Smith, European History>. */
export const categoryFromTag = (tag: string | undefined, categories: { id: number; name: string }[]) => {
  if (!tag) return null;
  const byName = new Map(categories.map((c) => [c.name.toLowerCase(), c.id]));
  const pieces = [tag, ...tag.split(/[,;]/), ...tag.split(/[,;]|\s[-–—/:]\s/)].map((p) => plain(p).toLowerCase());
  for (const piece of pieces.reverse()) {
    const id = byName.get(piece);
    if (id !== undefined) return id;
  }
  return null;
};
