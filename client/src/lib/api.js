import axios from 'axios';
import { getToken, clearToken } from './auth';

const api_url = process.env.REACT_APP_API_URL || "http://localhost:3001/api"

const api = axios.create({
  baseURL: api_url,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Unwrap response data and surface server error messages on failure
api.interceptors.response.use(
  (res) => res.data,
  (err) => {
    // An expired or invalid session sends you to the login page. A failed login attempt
    // is also a 401, but that one should just show its error on the form.
    if (err.response?.status === 401 && !err.config?.url?.startsWith('/auth/')) {
      clearToken();
      window.location.href = '/login';
    }
    // Validation failures come back as { errors: { field: message } }.
    const fieldErrors = err.response?.data?.errors;
    const message = err.response?.data?.error
      ?? (fieldErrors ? Object.values(fieldErrors).join(' ') : err.message);
    // Keep the status and response so callers can tell e.g. 403 from 404.
    return Promise.reject(Object.assign(new Error(message), { status: err.response?.status, response: err.response }));
  }
);

// Tournaments
export const getTournament = (id) => api.get(`/tournaments/${id}`);
export const getTournamentCategories = (id) => api.get(`/tournaments/${id}/categories`);
export const getTournamentCategoryTree = (id) => api.get(`/tournaments/${id}/categoryTree`);
export const getTournamentQuestionCounts = (id) => api.get(`/tournaments/${id}/questionCounts`);
export const updateTournament = (id, data) => api.put(`/tournaments/${id}`, data);
export const updateTournamentDistribution = (id, entries) => api.put(`/tournaments/${id}/distribution`, entries);
export const getAvailableCategories = (id) => api.get(`/tournaments/${id}/availableCategories`);
export const removeTournamentCategory = (id, categoryId) => api.delete(`/tournaments/${id}/categories/${categoryId}`);
export const getTournaments = () => api.get(`/tournaments/`)
export const createTournament = (data) => api.post('/tournaments', data);
// Questions
export const getQuestion = (id) => api.get(`/questions/${id}`);
export const updateQuestion = (id, data) => api.put(`/questions/${id}`, data);
export const deleteQuestion = (id) => api.delete(`/questions/${id}`);

export const claimQuestion = (data) => api.post('/questions/claim', data);
export const createQuestion = (data) => api.post('/questions/', data);

export const getComments = (questionId) => api.get(`/questions/${questionId}/comments`);
export const addComment = (questionId, body) => api.post(`/questions/${questionId}/comments`, { body });

export const previewImport = (tournamentId, text) => api.post(`/tournaments/${tournamentId}/import/preview`, { text });
export const importQuestions = (tournamentId, questions) => api.post(`/tournaments/${tournamentId}/import`, { questions });

// Search within a set
export const searchQuestions = (tournamentId, params) => api.get(`/tournaments/${tournamentId}/search`, { params });

// Packets
export const getPackets = (tournamentId) => api.get('/packets', { params: { tournamentId } });
export const packetizeTournament = (id) => api.post(`/tournaments/${id}/packetize`);
/** Claims a tossup into an empty slot: { packetId, questionNumber, answer }. Returns the filled slot. */
export const claimPacketSlot = (data) => api.post('/packets/claim', data);
export const moveQuestion = (data) => api.post('/packets/move', data);
/** The set's packets as a zip of .docx files (a Blob). */
export const exportPackets = (id) =>
  api.get(`/tournaments/${id}/export`, { responseType: 'blob' }).catch(async (err) => {
    // Errors arrive as a Blob too, so read the server's message out of it.
    const body = await err.response?.data?.text?.().catch(() => null);
    try { err.message = JSON.parse(body).error ?? err.message; } catch {}
    throw err;
  });

// Auth
export const loginUser = (username, password) => api.post('/auth/login', { username, password });
export const createUser = (data) => api.post('/users', data);

// Set members (writer / editor roles)
export const getMembers = (tournamentId) => api.get(`/tournaments/${tournamentId}/members`);
export const addMember = (tournamentId, data) => api.post(`/tournaments/${tournamentId}/members`, data);
export const removeMember = (tournamentId, userId, role) =>
  api.delete(`/tournaments/${tournamentId}/members/${userId}`, { params: role ? { role } : undefined });
