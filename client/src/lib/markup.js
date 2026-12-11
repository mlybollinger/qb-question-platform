import { Fragment } from 'react';

// Escapes, pronunciation guides, the power mark, then the formatting marks.
const TOKEN = /\\(.)|<PronunciationGuide\s+word="([^"]*)"\s+pg="([^"]*)"\s*\/>|\(\*\)|(\*\*\*|\*\*|\*|_|<\/?u>)|&#x20;|&nbsp;/g;

const MARKS = {
  '***': (children, key) => <strong key={key}><em>{children}</em></strong>,
  '**': (children, key) => <strong key={key}>{children}</strong>,
  '*': (children, key) => <em key={key}>{children}</em>,
  // _…_ is the plain-text form of underline (see the answerline validation).
  _: (children, key) => <u key={key}>{children}</u>,
  '<u>': (children, key) => <u key={key}>{children}</u>,
};

function tokenize(text) {
  const tokens = [];
  let last = 0;
  for (const match of text.matchAll(TOKEN)) {
    const [raw, escaped, word, guide, mark] = match;
    if (match.index > last) tokens.push({ text: text.slice(last, match.index) });
    if (mark) tokens.push({ mark, text: raw });
    else if (word !== undefined) tokens.push({ text: `${word} ("${guide}")` });
    else if (escaped !== undefined) tokens.push({ text: escaped });
    else tokens.push({ text: raw.startsWith('&') ? ' ' : raw });
    last = match.index + raw.length;
  }
  if (last < text.length) tokens.push({ text: text.slice(last) });
  return tokens;
}

// A mark with no partner is shown as the character it is.
function build(tokens) {
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
    const { mark, text } = tokens[i];
    const close = mark === '<u>' ? '</u>' : mark;
    const end = mark && MARKS[mark] ? tokens.findIndex((t, j) => j > i && t.mark === close) : -1;
    if (end === -1) out.push(<Fragment key={i}>{text}</Fragment>);
    else {
      out.push(MARKS[mark](build(tokens.slice(i + 1, end)), i));
      i = end;
    }
  }
  return out;
}

/** The editor's markup (bold, italic, underline) as React elements. */
export const renderMarkup = (text = '') => build(tokenize(text));
