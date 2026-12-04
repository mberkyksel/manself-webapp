import { api } from './api.js';

export const dailyLogService = {
  // { days: { 'YYYY-MM-DD': log } } for the days in [from, to] that have a log.
  getRange: (from, to) => api.get('/daily-logs', { params: { from, to } }).then((res) => res.data),
  save: (dateKey, log) => api.put(`/daily-logs/${dateKey}`, log).then((res) => res.data),
};
