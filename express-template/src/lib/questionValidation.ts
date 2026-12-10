// The editor's Underline button writes <u>…</u>; _…_ is the documented plain-text form.
const HAS_UNDERLINE = /_[^_]+_|<u>[\s\S]*?\S[\s\S]*?<\/u>/i;

function parseAnswerBrackets(answer: string): {
  main: string;
  alternates: string[];
} {
  const bracketStart = answer.indexOf('[');
  const bracketEnd = answer.lastIndexOf(']');

  if (bracketStart === -1) {
    return { main: answer.trim(), alternates: [] };
  }

  const main = answer.slice(0, bracketStart).trim();
  const inside = answer.slice(bracketStart + 1, bracketEnd === -1 ? undefined : bracketEnd);
  const alternates = inside.split(';').map((s) => s.trim()).filter(Boolean);
  return { main, alternates };
}

type Clause = 'accept' | 'prompt' | 'reject';

/**
 * Classifies one bracket clause. Both the quoted style ("prompt on amines") and the
 * usual quizbowl style (prompt on amines; do not accept proteins) are understood.
 */
function clauseType(raw: string): Clause {
  const text = raw.replace(/^["“”]+|["“”]+$/g, '').replace(/<\/?[a-z]+>|[*_]/gi, '').trim().toLowerCase();
  if (text.startsWith('prompt')) return 'prompt';
  if (/^(reject|do not accept|don't accept|do not prompt|don't prompt)\b/.test(text)) return 'reject';
  return 'accept';
}

export function validateAnswerLine(answer: string): string | null {
  if (!answer.trim()) return 'Answer line is empty';
  const { main, alternates } = parseAnswerBrackets(answer);

  if (!HAS_UNDERLINE.test(main)) {
    return 'The main answer must have at least one underlined section';
  }

  const order: Clause[] = ['accept', 'prompt', 'reject'];
  let phase = 0;
  for (const alt of alternates) {
    const type = order.indexOf(clauseType(alt));
    if (type < phase) {
      return `"${alt}" is out of order: put alternate answers first, then prompts, then rejects`;
    }
    phase = type;
  }

  return null;
}

/** The final paragraph must contain the giveaway, starting "For 10 points, ". */
export function validateTossupText(text: string): string | null {
  const paragraphs = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const last = (paragraphs[paragraphs.length - 1] ?? '').replace(/&#x20;/g, ' ').replace(/<\/?[a-z]+>|\*/gi, '');
  if (!/(^|[.!?)"”]\s+)For 10 points, /.test(last)) {
    return 'The tossup must end with a sentence beginning "For 10 points, "';
  }
  return null;
}

export type ValidationErrors = Record<string, string>;

export function validateTossupFields(fields: { questionText: string; answer: string }): ValidationErrors {
  const errors: ValidationErrors = {};
  const textErr = validateTossupText(fields.questionText);
  if (textErr) errors.questionText = textErr;
  const ansErr = validateAnswerLine(fields.answer);
  if (ansErr) errors.answer = ansErr;
  return errors;
}

export function validateBonusFields(fields: {
  parts: { answer: string }[];
}): ValidationErrors {
  const errors: ValidationErrors = {};
  for (const [i, part] of fields.parts.entries()) {
    const err = validateAnswerLine(part.answer);
    if (err) errors[`parts[${i}].answer`] = err;
  }
  return errors;
}
