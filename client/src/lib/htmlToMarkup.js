// Turns HTML (a converted .docx, or a rich paste from Word or Google Docs) into the
// editor's markup, one paragraph per line, keeping bold, italics and underlining.

const BLOCKS = new Set(['P', 'DIV', 'LI', 'UL', 'OL', 'TABLE', 'TR', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE']);
const SKIP = new Set(['STYLE', 'SCRIPT', 'TITLE']);

// Inline styles override tags: Google Docs wraps pastes in <b style="font-weight:normal">.
const styleOf = (el, inherited) => {
  const style = { ...inherited };
  const tag = el.nodeName;
  if (tag === 'B' || tag === 'STRONG') style.bold = true;
  if (tag === 'I' || tag === 'EM') style.italic = true;
  if (tag === 'U') style.underline = true;
  const { fontWeight, fontStyle, textDecoration, textDecorationLine } = el.style ?? {};
  if (fontWeight) style.bold = fontWeight === 'bold' || Number(fontWeight) >= 600;
  if (fontStyle) style.italic = fontStyle === 'italic';
  if (`${textDecoration} ${textDecorationLine}`.includes('underline')) style.underline = true;
  return style;
};

// Characters the editor would read as formatting, except the power mark (*).
const escape = (text) => text.replace(/\(\*\)|[\\*_]/g, (m) => (m.length > 1 ? m : `\\${m}`));

// Marks go around the words, never around the spaces beside them.
const wrap = (text, open, close) => {
  const [, before, inner, after] = text.match(/^(\s*)([\s\S]*?)(\s*)$/);
  return inner ? `${before}${open}${inner}${close}${after}` : text;
};

const serialize = (segments) => {
  // Underlined stretches first, then bold and italic inside them.
  const groups = [];
  for (const s of segments) {
    const group = groups[groups.length - 1];
    if (group && group.underline === s.underline) {
      const last = group.parts[group.parts.length - 1];
      if (last.bold === s.bold && last.italic === s.italic) last.text += s.text;
      else group.parts.push({ ...s });
    } else groups.push({ underline: s.underline, parts: [{ ...s }] });
  }
  return groups
    .map(({ underline, parts }) => {
      const text = parts
        .map((p) => {
          const mark = '*'.repeat((p.bold ? 2 : 0) + (p.italic ? 1 : 0));
          return wrap(escape(p.text), mark, mark);
        })
        .join('');
      return underline ? wrap(text, '<u>', '</u>') : text;
    })
    .join('')
    .trim();
};

export const htmlToMarkup = (html) => {
  const lines = [];
  let segments = [];
  const flush = () => {
    const line = serialize(segments);
    if (line) lines.push(line);
    segments = [];
  };

  const walk = (node, style) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent.replace(/[\s ]+/g, ' ');
      segments.push({ bold: false, italic: false, underline: false, ...style, text });
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE || SKIP.has(node.nodeName)) return;
    if (node.nodeName === 'BR') return flush();
    const isBlock = BLOCKS.has(node.nodeName);
    if (isBlock) flush();
    // Automatic list numbers aren't part of the text; the importer splits questions on them.
    if (node.nodeName === 'LI' && node.parentNode.nodeName === 'OL' && !/^\s*\d+[.)]/.test(node.textContent)) {
      segments.push({ bold: false, italic: false, underline: false, text: '1. ' });
    }
    const inherited = styleOf(node, style);
    node.childNodes.forEach((child) => walk(child, inherited));
    if (isBlock) flush();
  };

  walk(new DOMParser().parseFromString(html, 'text/html').body, {});
  flush();
  return lines.join('\n');
};

/** The text of a .docx file as markup. */
export const docxToMarkup = async (file) => {
  // Loaded on first use: it's large, and only the import page needs it.
  const mammoth = await import('mammoth/mammoth.browser');
  const { value } = await mammoth.convertToHtml(
    { arrayBuffer: await file.arrayBuffer() },
    { styleMap: ['u => u'] },
  );
  return htmlToMarkup(value);
};
