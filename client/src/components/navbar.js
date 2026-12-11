import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { FaBell } from "react-icons/fa";
import { useTheme } from "../lib/theme";
import { getTournaments } from "../lib/api";
import { getCurrentUser, logout } from "../lib/auth";
import { confirmLeave } from "../lib/unsaved";
import { useIsEditor, useTournament } from "../context/tournamentContext";

export default function Navbar() {
  const { tournamentId } = useParams();
  const t = `/tournament/${tournamentId}`;
  const [theme, setTheme] = useTheme();
  const { tournament } = useTournament();
  const isEditor = useIsEditor();
  const [sets, setSets] = useState([]);
  const navigate = useNavigate();
  const location = useLocation();
  const user = getCurrentUser();

  useEffect(() => {
    getTournaments().then(setSets).catch(console.error);
  }, [tournamentId]);

  // Switching sets keeps you on the same page (a question's editor becomes the writer).
  const changeSet = (id) => {
    const section = location.pathname.slice(t.length).split("/")[1] || "set-overview";
    navigate(`/tournament/${id}/${section}`);
  };

  const signOut = () => {
    if (!confirmLeave()) return;
    logout();
    navigate("/login", { replace: true });
  };
  return (
    <nav className="flex flex-col bg-transparent w-[200px] min-w-[200px] border-0 border-r border-solid border-stroke">
      <div
        className="font-heading font-normal text-[3em] text-center bg-white py-1 border-0 border-b border-solid border-stroke"
        style={{ fontVariationSettings: "'SHRP' 50" }}
      >
        <Link to="/" className="text-primary no-underline">
          Quote
        </Link>
      </div>
      <div className="flex border-0 border-b border-solid border-stroke">
        <div className="flex flex-col [flex-grow:2] py-5 pl-5">
          <span className="text-2xl">{tournament?.name}</span>
          {sets.length > 1 && (
            <select
              aria-label="Change set"
              value=""
              onChange={(e) => changeSet(e.target.value)}
              className="mt-1 mr-2 min-w-0 cursor-pointer text-sm"
            >
              <option value="" disabled>Change set…</option>
              {sets.filter((s) => String(s.id) !== String(tournamentId)).map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          )}
        </div>
        <div className="flex min-w-[56px] bg-canvas text-primary text-[32px] items-center justify-center">
          <FaBell />
        </div>
      </div>
      <ul className="flex flex-col list-none pl-4">
        <Link to="/" className="text-primary underline-offset-[0.25em] py-2 px-4 font-body">
          Home
        </Link>
        <li className="text-primary underline-offset-[0.25em] py-2 px-4 font-body">Writing</li>
        <ul className="flex flex-col list-none pl-4">
          <Link to={`${t}/editor`} className="text-primary underline-offset-[0.25em] py-2 pr-4 pl-2">
            Question Writer
          </Link>
          <Link to={`${t}/all-questions`} className="text-primary underline-offset-[0.25em] py-2 pr-4 pl-2">
            All Questions
          </Link>
          <Link to={`${t}/import`} className="text-primary underline-offset-[0.25em] py-2 pr-4 pl-2">
            Import
          </Link>
        </ul>
        <li className="text-primary underline-offset-[0.25em] py-2 px-4 font-body">Editing</li>
        <ul className="flex flex-col list-none pl-4">
          <Link to={`${t}/set-overview`} className="text-primary underline-offset-[0.25em] py-2 pr-4 pl-2">
            Set Overview
          </Link>
          <Link to={`${t}/packetizing`} className="text-primary underline-offset-[0.25em] py-2 pr-4 pl-2">
            Packetizing
          </Link>
          {isEditor && (
            <Link to={`${t}/set-admin`} className="text-primary underline-offset-[0.25em] py-2 pr-4 pl-2">
              Set Admin
            </Link>
          )}
        </ul>
      </ul>
      <div className="mt-auto flex items-center justify-between gap-2 px-5 py-3 text-sm border-0 border-t border-solid border-stroke-light">
        <span className="truncate text-ink-subtle-dark" title={user?.username}>{user?.username}</span>
        <button type="button" onClick={signOut} className="cursor-pointer bg-transparent border-0 p-0 text-primary underline">
          Sign out
        </button>
      </div>
      <label className="flex items-center gap-2 px-5 py-4 text-sm text-ink-subtle-dark border-0 border-t border-solid border-stroke-light">
        Theme
        <select value={theme} onChange={(e) => setTheme(e.target.value)} className="min-w-0 flex-1 cursor-pointer">
          <option value="default">Default</option>
          <option value="materia">Materia</option>
        </select>
      </label>
    </nav>
  );
}
