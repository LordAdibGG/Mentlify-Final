import { api } from './client.js';

let topicsPromise = null;

export function getMe(mode) {
  return api('/api/me', { query: mode ? { mode } : undefined });
}

export function listTopics() {
  if (!topicsPromise) {
    topicsPromise = api('/api/topics', { auth: false }).catch((err) => {
      topicsPromise = null;
      throw err;
    });
  }
  return topicsPromise;
}

export function syncMyTopics(topicIds, mode) {
  const body = mode ? { topic_ids: topicIds, mode } : { topic_ids: topicIds };
  return api('/api/me/topics', { method: 'PUT', body });
}

export function updateMenteeProfile(payload) {
  return api('/api/mentee/profile', { method: 'PUT', body: payload });
}

export function updateMentorProfile(payload) {
  return api('/api/mentor/profile', { method: 'PUT', body: payload });
}
