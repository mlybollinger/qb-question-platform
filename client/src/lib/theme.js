import { useCallback, useEffect, useState } from "react";

export const THEMES = ["default", "materia"];
const STORAGE_KEY = "qb_theme";

export const getStoredTheme = () => {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return THEMES.includes(stored) ? stored : "default";
  } catch {
    return "default";
  }
};

export const applyTheme = (theme) => {
  if (theme === "default") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
};

export function useTheme() {
  const [theme, setThemeState] = useState(getStoredTheme);

  useEffect(() => { applyTheme(theme); }, [theme]);

  const setTheme = useCallback((next) => {
    try { localStorage.setItem(STORAGE_KEY, next); } catch {}
    setThemeState(next);
  }, []);

  return [theme, setTheme];
}
