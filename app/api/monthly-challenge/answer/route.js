import db, { getCurrentSeason } from '@/lib/db.js';
import { isMonthlySeason } from '@/lib/monthlyChallengeSeasons.js';
import { getMonthlyAttempt, monthlyState, monthlyUser } from '@/lib/monthlyChallenge.js';

export async function POST(request) {
  try {
    const user = await monthlyUser();
    if (!user) return Response.json({ error: 'ログインが必要です。' }, { status: 401 });
    const { season, index, answer } = await request.json();
    if (!isMonthlySeason(season) || season > getCurrentSeason() ||
        !Number.isInteger(index) || index < 0 || index >= 100 ||
        !(typeof answer === 'string' || (Array.isArray(answer) && answer.every((value) => typeof value === 'string'))) ||
        JSON.stringify(answer).length > 10000) {
      return Response.json({ error: '回答が不正です。' }, { status: 400 });
    }
    const attempt = await getMonthlyAttempt(user.id, season);
    if (!attempt) return Response.json({ error: '挑戦が見つかりません。' }, { status: 404 });

    await db.run(
      `UPDATE monthly_challenge_attempts
       SET answers_json = jsonb_set(answers_json, ARRAY[$1::text], $2::jsonb, true),
           current_index = current_index + 1
       WHERE id = $3 AND user_id = $4 AND current_index = $1 AND finished_at IS NULL
         AND started_at + interval '45 minutes' > CURRENT_TIMESTAMP`,
      [index, JSON.stringify(answer), attempt.id, user.id]
    );
    const updated = await getMonthlyAttempt(user.id, season);
    return Response.json(await monthlyState(updated));
  } catch (error) {
    console.error('monthly challenge answer error', error);
    return Response.json({ error: '回答を保存できませんでした。' }, { status: 500 });
  }
}
