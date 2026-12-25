/** A set's due date as e.g. "Mar 1, 2027", or null. Stored as midnight UTC, so shown in UTC. */
export const formatDueDate = (dueDate) =>
  dueDate
    ? new Date(dueDate).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' })
    : null;

/** "MB" for Mary Brown. Falls back to the username's first letter if there is no name. */
export const authorInitials = (author) => {
  const letters = [author?.firstName, author?.lastName].map((name) => name?.trim()[0] ?? '').join('');
  return (letters || author?.username?.[0] || '').toUpperCase();
};

/** A question as the editor's single block of text, or '' if it has no text yet. */
export const questionToText = ({ tossup, bonus }) => {
  if (tossup) return tossup.questionText + '\nANSWER: ' + tossup.answer;
  if (bonus) {
    return bonus.bonusLeadin + '\n' + bonus.parts.reduce(
      (prev, part) => prev + part.text + '\nANSWER: ' + part.answer + '\n',
      ''
    );
  }
  return '';
};

/** Characters of question text, not counting answerlines or markup. */
export const countCharacters = (value) => value
  .replace(/ANSWER:.*/g, '')
  .replace(/\\\[10[emh]?\] ?/g, '')
  .replace(/&#x20;?/g, '')
  .replace(/\*\*/g, '')
  .replace(/\*/g, '')
  .replace(/_/g, '')
  .replace(/`/g, '')
  .replace(/<[^>]+>/g, '')
  .replace(/\n/g, '')
  .length;
