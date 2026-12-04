import db, { getCurrentSeason } from '@/lib/db.js';
import { isMonthlySeason, monthlySeasonLabel } from '@/lib/monthlyChallengeSeasons.js';

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const monthSeedParam = searchParams.get('month_seed');

    const monthSeed = monthSeedParam === null ? getCurrentSeason() : Number(monthSeedParam);
    if ((monthSeedParam !== null && !/^\d{6}$/.test(monthSeedParam)) ||
        !isMonthlySeason(monthSeed) || monthSeed > getCurrentSeason()) {
      return Response.json({ error: '存在しないシーズンです。' }, { status: 404 });
    }

    // ★ ランキング取得：最高正解数でソート
    const rows = await db.query(
      `
        SELECT
          u.username,
          u.id AS user_id,
          u.display_name,
          MAX(mca.correct_count) AS best_correct,
          ROW_NUMBER() OVER (ORDER BY MAX(mca.correct_count) DESC) AS rank
        FROM monthly_challenge_attempts mca
        JOIN users u ON u.id = mca.user_id
        WHERE mca.month_seed = $1 AND mca.finished_at IS NOT NULL
        GROUP BY u.id, u.username, u.display_name
        ORDER BY best_correct DESC
        LIMIT 10
      `,
      [monthSeed]
    );

    // ランキング用にフォーマット
    const ranking = rows.map((row, idx) => ({
      rank: idx + 1,
      user_id: row.user_id,
      username: row.username,
      display_name: row.display_name,
      best_correct: row.best_correct,
    }));

    return new Response(
      JSON.stringify({
        ok: true,
        month_seed: monthSeed,
        season_label: monthlySeasonLabel(monthSeed),
        ranking,
      }),
      { status: 200 }
    );
  } catch (err) {
    console.error('monthly-challenge/ranking error', err);
    return new Response(
      JSON.stringify({
        error: 'サーバーエラーが発生しました。',
      }),
      { status: 500 }
    );
  }
}
