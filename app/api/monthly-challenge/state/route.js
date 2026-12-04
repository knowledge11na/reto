import { getCurrentSeason } from '@/lib/db.js';
import { isMonthlySeason } from '@/lib/monthlyChallengeSeasons.js';
import { getMonthlyAttempt, monthlyState, monthlyUser } from '@/lib/monthlyChallenge.js';

export async function GET(request) {
  try {
    const user = await monthlyUser();
    if (!user) return Response.json({ error: 'ログインが必要です。' }, { status: 401 });
    const raw = new URL(request.url).searchParams.get('season');
    const season = raw === null ? getCurrentSeason() : Number(raw);
    if ((raw !== null && !/^\d{6}$/.test(raw)) || !isMonthlySeason(season) || season > getCurrentSeason()) {
      return Response.json({ error: 'シーズンが不正です。' }, { status: 400 });
    }
    const attempt = await getMonthlyAttempt(user.id, season);
    return Response.json(attempt ? await monthlyState(attempt) : { status: 'not_started', monthSeed: season });
  } catch (error) {
    console.error('monthly challenge state error', error);
    return Response.json({ error: 'サーバーエラーが発生しました。' }, { status: 500 });
  }
}
