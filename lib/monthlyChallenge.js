import { cookies } from 'next/headers';
import db from '@/lib/db.js';
import { judgeMonthlyAnswer, shuffleMonthlyOptions } from '@/lib/monthlyChallengeAnswers.js';

export async function monthlyUser() {
  const username = (await cookies()).get('nb_username')?.value;
  if (!username) return null;
  return db.get('SELECT id FROM users WHERE username = $1 AND COALESCE(banned, 0) = 0', [username]);
}

export async function getMonthlyAttempt(userId, season) {
  return db.get(
    `SELECT a.*, s.questions_json,
       GREATEST(0, EXTRACT(EPOCH FROM (a.started_at + interval '45 minutes' - CURRENT_TIMESTAMP)) * 1000) AS remaining_ms
     FROM monthly_challenge_attempts a
     JOIN monthly_challenge_seasons s ON s.month_seed = a.month_seed
     WHERE a.user_id = $1 AND a.month_seed = $2`,
    [userId, season]
  );
}

export async function finishMonthlyAttempt(attempt) {
  if (!attempt.finished_at) {
    const correctCount = attempt.questions_json.reduce(
      (count, question, index) => count + (judgeMonthlyAnswer(question, attempt.answers_json[index]) ? 1 : 0), 0
    );
    await db.query(
      `WITH completed AS (
         UPDATE monthly_challenge_attempts
         SET correct_count = $1,
             duration_ms = LEAST(2700000, GREATEST(0, (EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - started_at)) * 1000)::integer)),
             finished_at = CURRENT_TIMESTAMP
         WHERE id = $2 AND user_id = $3 AND finished_at IS NULL
           AND (current_index >= 100 OR started_at + interval '45 minutes' <= CURRENT_TIMESTAMP)
         RETURNING user_id, correct_count
       )
       UPDATE users SET berries = COALESCE(berries, 0) + completed.correct_count * 50
       FROM completed WHERE users.id = completed.user_id`,
      [correctCount, attempt.id, attempt.user_id]
    );
    attempt = await getMonthlyAttempt(attempt.user_id, attempt.month_seed);
  }
  return attempt;
}

export function monthlyResult(attempt) {
  const questions = attempt.questions_json.map((question, index) => {
    const answer = attempt.answers_json[index] ?? null;
    return { ...question, userAnswer: answer, isCorrect: judgeMonthlyAnswer(question, answer) };
  });
  return {
    status: 'finished',
    monthSeed: attempt.month_seed,
    correctCount: attempt.correct_count,
    duration: attempt.duration_ms,
    berriesEarned: attempt.correct_count * 50,
    questions,
  };
}

export async function monthlyState(attempt) {
  if (!attempt.finished_at && (attempt.current_index >= 100 || Number(attempt.remaining_ms) <= 0)) {
    attempt = await finishMonthlyAttempt(attempt);
  }
  if (attempt.finished_at) return monthlyResult(attempt);
  const question = attempt.questions_json[attempt.current_index];
  if (!question) throw new Error('Monthly challenge question is missing');
  return {
    status: 'playing',
    monthSeed: attempt.month_seed,
    currentIndex: attempt.current_index,
    remainingMs: Number(attempt.remaining_ms),
    question: {
      id: question.id, type: question.type, question: question.question,
      options: shuffleMonthlyOptions(question.options, `${attempt.month_seed}:${question.id}`),
    },
  };
}
