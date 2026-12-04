import db, { getCurrentSeason } from '@/lib/db.js';
import { FIRST_MONTHLY_SEASON, isMonthlySeason, monthlySeasonLabel } from '@/lib/monthlyChallengeSeasons.js';

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const monthSeedParam = searchParams.get('month_seed');
    const currentSeason = getCurrentSeason();

    if (monthSeedParam === null) {
      const rows = await db.query(
        `SELECT month_seed FROM monthly_challenge_seasons
         WHERE month_seed >= $1 AND month_seed < $2 ORDER BY month_seed DESC`,
        [FIRST_MONTHLY_SEASON, currentSeason]
      );
      return Response.json({
        ok: true,
        seasons: rows.map(({ month_seed }) => ({
          seed: month_seed,
          label: monthlySeasonLabel(month_seed),
        })),
      });
    }

    if (!/^\d{6}$/.test(monthSeedParam) || !isMonthlySeason(Number(monthSeedParam))) {
      return Response.json({ error: '存在しないシーズンです。' }, { status: 404 });
    }
    const monthSeed = Number(monthSeedParam);
    if (monthSeed >= currentSeason) {
      return Response.json({ error: '現在および今後のシーズンの問題は閲覧できません。' }, { status: 403 });
    }

    const season = await db.get(
      'SELECT questions_json FROM monthly_challenge_seasons WHERE month_seed = $1',
      [monthSeed]
    );
    if (!season) {
      return Response.json({ error: 'このシーズンの問題は保存されていません。' }, { status: 404 });
    }

    return Response.json({
      ok: true,
      monthSeed,
      questions: season.questions_json,
      totalQuestions: season.questions_json.length,
    });
  } catch (err) {
    console.error('monthly-challenge/questions error', err);
    return Response.json({ error: 'サーバーエラーが発生しました。' }, { status: 500 });
  }
}
