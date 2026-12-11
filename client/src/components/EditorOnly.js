import { Link, useParams } from "react-router-dom";
import { useIsEditor } from "../context/tournamentContext";

/** Shows a page only to editors of the set. */
export default function EditorOnly({ children }) {
  const { tournamentId } = useParams();
  const isEditor = useIsEditor();
  if (isEditor) return children;
  return (
    <div className="flex flex-col gap-3">
      <h2 className="m-0">Only editors can manage this set.</h2>
      <Link to={`/tournament/${tournamentId}/set-overview`} className="text-primary">Back to the set overview</Link>
    </div>
  );
}
