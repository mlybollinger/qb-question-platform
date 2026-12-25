import { authorInitials } from "../lib/format";

/**
 * The author's initials, e.g. "<MB>", with the full name on hover. Keeps the font and size of
 * the text beside it, so the two line up.
 */
export function AuthorTag({ author }) {
  const initials = authorInitials(author);
  if (!initials) return null;
  const name = [author.firstName, author.lastName].filter(Boolean).join(" ") || author.username;
  return <span title={name} className="shrink-0 opacity-75">{`<${initials}>`}</span>;
}
