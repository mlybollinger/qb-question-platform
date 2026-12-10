const TOKEN_KEY = 'qb_token';
const LAST_SET_KEY = 'qb_last_set';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (token) => localStorage.setItem(TOKEN_KEY, token);
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);
export const isAuthenticated = () => Boolean(getToken());

/** The signed-in user's { id, username }, read from the token (not verified: display only). */
export const getCurrentUser = () => {
  const token = getToken();
  if (!token) return null;
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return { id: Number(payload.sub), username: payload.username };
  } catch {
    return null;
  }
};

/** Signs out: forgets the token and the last opened set. */
export const logout = () => {
  clearToken();
  localStorage.removeItem(LAST_SET_KEY);
};

// The set opened most recently, so Home can show it first.
export const getLastSetId = () => Number(localStorage.getItem(LAST_SET_KEY)) || null;
export const setLastSetId = (id) => localStorage.setItem(LAST_SET_KEY, String(id));
