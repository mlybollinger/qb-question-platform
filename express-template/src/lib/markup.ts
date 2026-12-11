// The editor's stored markup as formatted runs of text. Mirrors client/src/lib/markup.js,
// so exports look like what the app shows.

export type Run = { text: string; bold?: boolean; italics?: boolean; underline?: boolean };

type Token = { text: string; mark?: string };

// Escapes, pronunciation guides, the power mark, then the formatting marks.
const TOKEN = /\\(.)|<PronunciationGuide\s+word="([^"]*)"\s+pg="([^"]*)"\s*\/>|\(\*\)|(\*\*\*|\*\*|\*|_|<\/?u>)|&#x20;|&nbsp;/g;

const STYLES: Record<string, Partial<Run>> = {
  '***': { bold: true, italics: true },
  '**': { bold: true },
  '*': { italics: true },
  // _…_ is the plain-text form of underline (see the answerline validation).
  _: { underline: true },
  '<u>': { underline: true },
};

const ENTITIES: Record<string, string> = { quot: '"', apos: "'", lt: '<', gt: '>', amp: '&' };
const decode = (s: string) => s.replace(/&(quot|apos|lt|gt|amp);/g, (_, name) => ENTITIES[name]);

const tokenize = (text: string): Token[] => {
  const tokens: Token[] = [];
  let last = 0;
  for (const match of text.matchAll(TOKEN)) {
    const [raw, escaped, word, guide, mark] = match;
    const index = match.index!;
    if (index > last) tokens.push({ text: text.slice(last, index) });
    if (mark) tokens.push({ mark, text: raw });
    else if (word !== undefined) tokens.push({ text: `${decode(word)} ("${decode(guide)}")` });
    else if (escaped !== undefined) tokens.push({ text: escaped });
    else tokens.push({ text: raw.startsWith('&') ? ' ' : raw });
    last = index + raw.length;
  }
  if (last < text.length) tokens.push({ text: text.slice(last) });
  return tokens;
};

// A mark with no partner is shown as the character it is.
const build = (tokens: Token[], style: Partial<Run>, out: Run[]) => {
  for (let i = 0; i < tokens.length; i++) {
    const { mark, text } = tokens[i];
    const close = mark === '<u>' ? '</u>' : mark;
    const end = mark && STYLES[mark] ? tokens.findIndex((t, j) => j > i && t.mark === close) : -1;
    if (end === -1) out.push({ ...style, text });
    else {
      build(tokens.slice(i + 1, end), { ...style, ...STYLES[mark!] }, out);
      i = end;
    }
  }
  return out;
};

export const parseMarkup = (text: string): Run[] => build(tokenize(text), {}, []);
