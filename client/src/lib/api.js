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
    if (err.response?.status === 401) {
      clearToken();
      window.location.href = '/login';
    }
    const message = err.response?.data?.error ?? err.message;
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
// Questions
export const getQuestion = (id) => api.get(`/questions/${id}`);
export const updateQuestion = (id, data) => api.put(`/questions/${id}`, data);
export const deleteQuestion = (id) => api.delete(`/questions/${id}`);

export const claimQuestion = (data) => api.post('/questions/claim', data);
export const createQuestion = (data) => api.post('/questions/', data);

// Packets
export const getPackets = (tournamentId) => api.get('/packets', { params: { tournamentId } });
export const packetizeTournament = (id) => api.post(`/tournaments/${id}/packetize`);
export const moveQuestion = (data) => api.post('/packets/move', data);

// Auth
export const loginUser = (username, password) => api.post('/auth/login', { username, password });

// Set members (writer / editor roles)
export const getMembers = (tournamentId) => api.get(`/tournaments/${tournamentId}/members`);
export const addMember = (tournamentId, data) => api.post(`/tournaments/${tournamentId}/members`, data);
export const removeMember = (tournamentId, userId, role) =>
  api.delete(`/tournaments/${tournamentId}/members/${userId}`, { params: role ? { role } : undefined });
