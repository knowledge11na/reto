import db, { getCurrentSeason } from '@/lib/db.js';
import { isMonthlySeason } from '@/lib/monthlyChallengeSeasons.js';
import { getMonthlyAttempt, monthlyState, monthlyUser } from '@/lib/monthlyChallenge.js';

async function queryRows(sql, params = []) {
  const res = await db.query(sql, params);
  return Array.isArray(res) ? res : res.rows;
}

function toStringArray(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value.map(String);

  if (typeof value === 'string') {
    const t = value.trim();
    if (!t) return [];

    if (t.startsWith('[')) {
      try {
        const parsed = JSON.parse(t);
        if (Array.isArray(parsed)) return parsed.map(String);
      } catch {}
    }

    return t
      .split(/[、，,／/]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

// 月をシードに使用して、同じ月は同じ100問が選ばれるようにする
function generateSeededQuestions(allQuestions, monthSeed) {
  // monthSeed: YYYYMM (e.g., 202412)
  const shuffled = [...allQuestions];
  
  // Fisher-Yates shuffle with seeded randomness
  let seed = monthSeed;
  const random = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  
  return shuffled.slice(0, 100);
}

export async function POST() {
  try {
    const user = await monthlyUser();
    if (!user) return Response.json({ error: 'ログインが必要です。' }, { status: 401 });
    const user_id = user.id;

    const monthSeed = getCurrentSeason();
    if (!isMonthlySeason(monthSeed)) {
      return Response.json({ error: 'マンスリーチャレンジはまだ開始されていません。' }, { status: 403 });
    }

    // ★ 今月のマンスリーチャレンジを既にプレイしたか確認
    const existingAttempt = await getMonthlyAttempt(user_id, monthSeed);
    if (existingAttempt) return Response.json(await monthlyState(existingAttempt));

    let season = await db.get(
      'SELECT questions_json FROM monthly_challenge_seasons WHERE month_seed = $1',
      [monthSeed]
    );
    if (!season) {
      const rows = await queryRows(
      `
        SELECT
          id,
          type,
          question_text,
          question,
          options_json,
          correct_answer,
          alt_answers_json,
          tags_json
        FROM question_submissions
        WHERE status = 'approved'
        ORDER BY id
      `
    );

      if (rows.length < 100) {
        return Response.json({ error: '承認済みの問題が100問に達していません。' }, { status: 503 });
      }

      const questions = generateSeededQuestions(rows, monthSeed).map((row) => ({
        id: row.id,
        type: row.type || 'single',
        question: (row.question ?? row.question_text ?? '').toString(),
        options: toStringArray(row.options_json),
        correct: row.correct_answer ?? '',
        altAnswers: toStringArray(row.alt_answers_json),
        tags: toStringArray(row.tags_json),
      }));

      await db.run(
        `INSERT INTO monthly_challenge_seasons (month_seed, questions_json)
         VALUES ($1, $2::jsonb) ON CONFLICT (month_seed) DO NOTHING`,
        [monthSeed, JSON.stringify(questions)]
      );
      season = await db.get(
        'SELECT questions_json FROM monthly_challenge_seasons WHERE month_seed = $1',
        [monthSeed]
      );
    }
    // ★ 挑戦ログを作成（開始時点では完了していない）
    await db.run(
      `
        INSERT INTO monthly_challenge_attempts (user_id, month_seed)
        VALUES ($1, $2)
        ON CONFLICT (user_id, month_seed) DO NOTHING
      `,
      [user_id, monthSeed]
    );

    const attempt = await getMonthlyAttempt(user_id, monthSeed);
    return Response.json(await monthlyState(attempt));
  } catch (err) {
    console.error('monthly-challenge/start error', err);
    return new Response(
      JSON.stringify({
        error: 'サーバーエラーが発生しました。',
      }),
      { status: 500 }
    );
  }
}
