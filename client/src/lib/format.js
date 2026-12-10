/** A set's due date as e.g. "Mar 1, 2027", or null. Stored as midnight UTC, so shown in UTC. */
export const formatDueDate = (dueDate) =>
  dueDate
    ? new Date(dueDate).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' })
    : null;
