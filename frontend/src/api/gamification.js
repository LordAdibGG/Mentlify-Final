import { api } from './client.js';

export function getMissions() {
  return api('/api/gamification/missions');
}

export function getDailyQuiz(faculty) {
  return api('/api/gamification/quiz/daily', { query: faculty ? { faculty } : undefined });
}

export function answerQuiz(questionId, selected) {
  return api('/api/gamification/quiz/answer', {
    method: 'POST',
    body: { question_id: questionId, selected },
  });
}

export function openChest() {
  return api('/api/gamification/missions/chest', { method: 'POST' });
}
