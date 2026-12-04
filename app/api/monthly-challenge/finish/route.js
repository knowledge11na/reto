import { getCurrentSeason } from '@/lib/db.js';
import { isMonthlySeason } from '@/lib/monthlyChallengeSeasons.js';
import { getMonthlyAttempt, monthlyState, monthlyUser } from '@/lib/monthlyChallenge.js';

export async function POST(request) {
  try {
    const user = await monthlyUser();
    if (!user) return Response.json({ error: 'ログインが必要です。' }, { status: 401 });
    const { season } = await request.json();
    if (!isMonthlySeason(season) || season > getCurrentSeason()) {
      return Response.json({ error: 'シーズンが不正です。' }, { status: 400 });
    }
    const attempt = await getMonthlyAttempt(user.id, season);
    if (!attempt) return Response.json({ error: '挑戦が見つかりません。' }, { status: 404 });
    const state = await monthlyState(attempt);
    if (state.status !== 'finished') {
      return Response.json({ error: '全問回答するか、制限時間になるまで終了できません。' }, { status: 409 });
    }
    return Response.json(state);
  } catch (error) {
    console.error('monthly challenge finish error', error);
    return Response.json({ error: '結果を保存できませんでした。' }, { status: 500 });
  }
}
