import { NextResponse } from 'next/server';
import { tenipuriAll, tenipuriGet, tenipuriRun } from '@/lib/tenipuriDb.js';
import {
  checkWorldTriggerAnswer,
  WORLD_TRIGGER_ALL_PARAMETERS,
  WORLD_TRIGGER_QUESTION_TYPES,
} from '@/lib/worldTrigger.js';

export const runtime = 'nodejs';

const imageTypes = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
const maxImageBytes = 10 * 1024 * 1024;
const kinds = new Set(['question', 'character', 'vocabulary', 'unit', 'clothing', 'trion-soldier']);

function response(data, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

function parsePayload(form) {
  const raw = form.get('payload');
  if (typeof raw !== 'string') throw new Error('登録データがありません。');
  const payload = JSON.parse(raw);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('登録データの形式が正しくありません。');
  }
  return payload;
}

async function saveImage(file, required = false) {
  if (!file || typeof file.arrayBuffer !== 'function' || file.size === 0) {
    if (required) throw new Error('画像を選択してください。');
    return null;
  }
  if (!imageTypes.has(file.type)) throw new Error('JPEG、PNG、GIF、WebP画像を使用してください。');
  if (file.size > maxImageBytes) throw new Error('画像は10MB以下にしてください。');
  const data = Buffer.from(await file.arrayBuffer()).toString('base64');
  return `data:${file.type};base64,${data}`;
}

function validateQuestion(payload, imageUrl) {
  if (!['image', 'text'].includes(payload.contentType)) throw new Error('問題形式を選択してください。');
  if (!WORLD_TRIGGER_QUESTION_TYPES.includes(payload.type)) throw new Error('回答形式を選択してください。');
  if (typeof payload.question !== 'string' || !payload.question.trim()) throw new Error('問題文を入力してください。');
  if (payload.contentType === 'image' && !imageUrl) throw new Error('画像問題には画像が必要です。');
  if (payload.type === 'text') {
    if (typeof payload.correct !== 'string' || !payload.correct.trim()) throw new Error('正解を入力してください。');
    return { question: payload.question.trim(), options: [], correct: payload.correct.trim() };
  }
  if (!Array.isArray(payload.options) || payload.options.length < 2 ||
      payload.options.some((option) => typeof option !== 'string' || !option.trim())) {
    throw new Error('2つ以上の選択肢をすべて入力してください。');
  }
  const options = payload.options.map((option) => option.trim());
  if (new Set(options).size !== options.length) throw new Error('選択肢に同じ内容を重複させないでください。');
  if (payload.type === 'single' && (!options.includes(payload.correct) || typeof payload.correct !== 'string')) {
    throw new Error('正解を選択肢から選んでください。');
  }
  if (['multi', 'order'].includes(payload.type) &&
      (!Array.isArray(payload.correct) || payload.correct.length < 1 ||
        payload.correct.some((value) => !options.includes(value)) ||
        new Set(payload.correct).size !== payload.correct.length ||
        (payload.type === 'order' && payload.correct.length !== options.length))) {
    throw new Error('正解を選択肢から1つ以上選んでください。');
  }
  return { question: payload.question.trim(), options, correct: payload.correct };
}

function validateCharacter(data) {
  if (typeof data.name !== 'string' || !data.name.trim()) throw new Error('キャラクター名を入力してください。');
  if (!data.parameters || typeof data.parameters !== 'object' || Array.isArray(data.parameters)) {
    throw new Error('パラメーターの形式が正しくありません。');
  }
  const parameters = {};
  for (const [key] of WORLD_TRIGGER_ALL_PARAMETERS) {
    const raw = data.parameters[key];
    if (raw === '' || raw == null) parameters[key] = null;
    else {
      const value = Number(raw);
      if (!Number.isFinite(value) || value < 0 || value > 10000) throw new Error('パラメーターは0以上の数値で入力してください。');
      parameters[key] = value;
    }
  }
  return {
    ...data,
    name: data.name.trim(),
    parameterType: data.parameterType === 'operator' ? 'operator' : 'combatant',
    parameters,
  };
}

export async function GET(request) {
  try {
    const params = new URL(request.url).searchParams;
    const kind = params.get('kind');
    const id = params.get('id');
    if (!kinds.has(kind)) return response({ error: '取得対象が正しくありません。' }, 400);
    if (id !== null) {
      if (kind === 'unit') return response({ error: '部隊情報は一覧から取得してください。' }, 400);
      if (!/^\d+$/.test(id)) return response({ error: 'IDが正しくありません。' }, 400);
      const table = kind === 'question' ? 'world_trigger_questions' :
        kind === 'character' ? 'world_trigger_characters' :
          kind === 'clothing' ? 'world_trigger_clothing' :
            kind === 'trion-soldier' ? 'world_trigger_trion_soldiers' : 'world_trigger_vocabulary';
      const columns = kind === 'question' && params.get('mode') !== 'edit'
        ? 'id, content_type, question, image_url, question_type, options, created_at, updated_at'
        : '*';
      const row = await tenipuriGet(`SELECT ${columns} FROM ${table} WHERE id = $1`, [id]);
      return row ? response({ item: row }) : response({ error: 'データが見つかりません。' }, 404);
    }
    if (kind === 'question') {
      const search = (params.get('search') || '').trim();
      if (params.get('mode') === 'quiz') {
        const rows = await tenipuriAll(
          `SELECT id, content_type, question, image_url, question_type, options
           FROM world_trigger_questions
           WHERE $1 = '' OR question ILIKE '%' || $1 || '%'
           ORDER BY created_at DESC, id DESC LIMIT 500`,
          [search]
        );
        return response({ items: rows });
      }
      const rows = await tenipuriAll(
        `SELECT id, content_type, question, image_url, question_type, options, created_at, updated_at
         FROM world_trigger_questions
         WHERE $1 = '' OR question ILIKE '%' || $1 || '%'
         ORDER BY created_at DESC, id DESC LIMIT 500`,
        [search]
      );
      return response({ items: rows });
    }
    if (kind === 'character') {
      const search = (params.get('search') || '').trim();
      const rows = await tenipuriAll(
        `SELECT id, name, data, image_url, created_at, updated_at
         FROM world_trigger_characters
         WHERE $1 = '' OR name ILIKE '%' || $1 || '%' OR data::text ILIKE '%' || $1 || '%'
         ORDER BY name, id LIMIT 1000`,
        [search]
      );
      return response({ items: rows });
    }
    if (kind === 'unit') {
      const rows = await tenipuriAll('SELECT * FROM world_trigger_units ORDER BY team_number');
      return response({ items: rows });
    }
    if (kind === 'clothing') {
      const rows = await tenipuriAll('SELECT * FROM world_trigger_clothing ORDER BY id DESC');
      return response({ items: rows });
    }
    if (kind === 'trion-soldier') {
      const rows = await tenipuriAll('SELECT * FROM world_trigger_trion_soldiers ORDER BY id DESC');
      return response({ items: rows });
    }
    const search = (params.get('search') || '').trim();
    const rows = await tenipuriAll(
      `SELECT * FROM world_trigger_vocabulary
       WHERE $1 = '' OR term ILIKE '%' || $1 || '%' OR reading ILIKE '%' || $1 || '%' OR meaning ILIKE '%' || $1 || '%'
       ORDER BY term, id LIMIT 1000`,
      [search]
    );
    return response({ items: rows });
  } catch (error) {
    console.error('[world-trigger] GET failed', error);
    return response({ error: 'データを読み込めませんでした。データベースのマイグレーションを確認してください。' }, 500);
  }
}

async function persist(request, id = null) {
  const form = await request.formData();
  const kind = String(form.get('kind') || '');
  if (!kinds.has(kind)) return response({ error: '登録対象が正しくありません。' }, 400);
  const payload = parsePayload(form);

  if (kind === 'question') {
    const uploaded = await saveImage(form.get('image'), payload.contentType === 'image' && id === null);
    const priorImage = typeof payload.imageUrl === 'string' ? payload.imageUrl : null;
    const imageUrl = uploaded || priorImage;
    const question = validateQuestion(payload, imageUrl);
    if (payload.contentType === 'image' && !imageUrl) throw new Error('画像問題には画像が必要です。');
    if (id === null) {
      const item = await tenipuriGet(
        `INSERT INTO world_trigger_questions (content_type, question, image_url, question_type, options, correct_answer)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb) RETURNING *`,
        [payload.contentType, question.question, imageUrl, payload.type, JSON.stringify(question.options), JSON.stringify(question.correct)]
      );
      return response({ item }, 201);
    }
    const item = await tenipuriGet(
      `UPDATE world_trigger_questions SET content_type=$1, question=$2, image_url=$3, question_type=$4,
       options=$5::jsonb, correct_answer=$6::jsonb, updated_at=CURRENT_TIMESTAMP WHERE id=$7 RETURNING *`,
      [payload.contentType, question.question, imageUrl, payload.type, JSON.stringify(question.options), JSON.stringify(question.correct), id]
    );
    return item ? response({ item }) : response({ error: '問題が見つかりません。' }, 404);
  }

  if (kind === 'unit') throw new Error('部隊編成の登録・編集には対応していません。');

  if (kind === 'character') {
    const uploaded = await saveImage(form.get('image'));
    const data = validateCharacter(payload.data || {});
    const priorImage = typeof payload.imageUrl === 'string' ? payload.imageUrl : null;
    const imageUrl = uploaded || priorImage;
    if (id === null) {
      const item = await tenipuriGet(
        `INSERT INTO world_trigger_characters (name, data, image_url) VALUES ($1, $2::jsonb, $3) RETURNING *`,
        [data.name, JSON.stringify(data), imageUrl]
      );
      return response({ item }, 201);
    }
    const item = await tenipuriGet(
      `UPDATE world_trigger_characters SET name=$1, data=$2::jsonb, image_url=$3, updated_at=CURRENT_TIMESTAMP
       WHERE id=$4 RETURNING *`,
      [data.name, JSON.stringify(data), imageUrl, id]
    );
    return item ? response({ item }) : response({ error: 'キャラクターが見つかりません。' }, 404);
  }

  if (kind === 'clothing') {
    const characterName = typeof payload.characterName === 'string' ? payload.characterName.trim() : '';
    if (!characterName) throw new Error('キャラクター名を入力してください。');
    const uploaded = await saveImage(form.get('image'), id === null);
    const priorImage = typeof payload.imageUrl === 'string' ? payload.imageUrl : null;
    const imageUrl = uploaded || priorImage;
    if (!imageUrl) throw new Error('服装画像を選択してください。');
    const item = id === null
      ? await tenipuriGet(
        'INSERT INTO world_trigger_clothing (character_name, image_url) VALUES ($1, $2) RETURNING *',
        [characterName, imageUrl]
      )
      : await tenipuriGet(
        'UPDATE world_trigger_clothing SET character_name=$1, image_url=$2 WHERE id=$3 RETURNING *',
        [characterName, imageUrl, id]
      );
    return item
      ? response({ item }, id === null ? 201 : 200)
      : response({ error: '服装が見つかりません。' }, 404);
  }

  if (kind === 'trion-soldier') {
    const unitName = typeof payload.unitName === 'string' ? payload.unitName.trim() : '';
    const creatorName = typeof payload.creatorName === 'string' ? payload.creatorName.trim() : '';
    if (!unitName) throw new Error('ユニット名を入力してください。');
    if (!creatorName) throw new Error('製作者の名前を入力してください。');
    const uploaded = await saveImage(form.get('image'), id === null);
    const priorImage = typeof payload.imageUrl === 'string' ? payload.imageUrl : null;
    const imageUrl = uploaded || priorImage;
    if (!imageUrl) throw new Error('トリオン兵の画像を選択してください。');
    const item = id === null
      ? await tenipuriGet(
        'INSERT INTO world_trigger_trion_soldiers (unit_name, creator_name, image_url) VALUES ($1, $2, $3) RETURNING *',
        [unitName, creatorName, imageUrl]
      )
      : await tenipuriGet(
        'UPDATE world_trigger_trion_soldiers SET unit_name=$1, creator_name=$2, image_url=$3 WHERE id=$4 RETURNING *',
        [unitName, creatorName, imageUrl, id]
      );
    return item
      ? response({ item }, id === null ? 201 : 200)
      : response({ error: 'トリオン兵の記録が見つかりません。' }, 404);
  }

  if (typeof payload.term !== 'string' || !payload.term.trim()) throw new Error('単語を入力してください。');
  const values = [payload.term.trim(), String(payload.reading || '').trim(), String(payload.meaning || '').trim()];
  if (!values[2]) throw new Error('意味を入力してください。');
  const item = id === null
    ? await tenipuriGet(`INSERT INTO world_trigger_vocabulary (term, reading, meaning) VALUES ($1,$2,$3) RETURNING *`, values)
    : await tenipuriGet(`UPDATE world_trigger_vocabulary SET term=$1, reading=$2, meaning=$3, updated_at=CURRENT_TIMESTAMP WHERE id=$4 RETURNING *`, [...values, id]);
  return item ? response({ item }, id === null ? 201 : 200) : response({ error: '単語が見つかりません。' }, 404);
}

async function gradeAnswer(request) {
  const body = await request.json();
  if (!body || !/^\d+$/.test(String(body.id || '')) || !WORLD_TRIGGER_QUESTION_TYPES.includes(body.type)) {
    return response({ error: '回答データが正しくありません。' }, 400);
  }
  const row = await tenipuriGet(
    'SELECT question_type, correct_answer FROM world_trigger_questions WHERE id=$1',
    [body.id]
  );
  if (!row) return response({ error: '問題が見つかりません。' }, 404);
  if (row.question_type !== body.type) return response({ error: '問題形式が一致しません。' }, 400);
  const correct = checkWorldTriggerAnswer(
    { type: row.question_type, correct: row.correct_answer },
    body.answer
  );
  return response({ correct, correctAnswer: row.correct_answer });
}

export async function POST(request) {
  try {
    if (request.headers.get('content-type')?.includes('application/json')) {
      return await gradeAnswer(request);
    }
    return await persist(request);
  } catch (error) {
    console.error('[world-trigger] POST failed', error);
    const status = error instanceof SyntaxError ? 400 : error.code ? 500 : 400;
    return response({ error: status === 500 ? 'データベースへ保存できませんでした。' : error.message || '登録に失敗しました。' }, status);
  }
}

export async function PUT(request) {
  try {
    const id = new URL(request.url).searchParams.get('id');
    if (!id || !/^\d+$/.test(id)) return response({ error: 'IDが正しくありません。' }, 400);
    return await persist(request, id);
  } catch (error) {
    console.error('[world-trigger] PUT failed', error);
    const status = error instanceof SyntaxError ? 400 : error.code ? 500 : 400;
    return response({ error: status === 500 ? 'データベースを更新できませんでした。' : error.message || '更新に失敗しました。' }, status);
  }
}

export async function DELETE(request) {
  try {
    const params = new URL(request.url).searchParams;
    const kind = params.get('kind');
    const id = params.get('id');
    if (!kinds.has(kind) || !id || !/^\d+$/.test(id)) return response({ error: '削除対象が正しくありません。' }, 400);
    if (kind === 'unit') return response({ error: '部隊情報は削除できません。' }, 400);
    const table = kind === 'question' ? 'world_trigger_questions' :
      kind === 'character' ? 'world_trigger_characters' :
        kind === 'clothing' ? 'world_trigger_clothing' :
          kind === 'trion-soldier' ? 'world_trigger_trion_soldiers' : 'world_trigger_vocabulary';
    const result = await tenipuriRun(`DELETE FROM ${table} WHERE id=$1`, [id]);
    return result.rowCount ? response({ ok: true }) : response({ error: 'データが見つかりません。' }, 404);
  } catch (error) {
    console.error('[world-trigger] DELETE failed', error);
    return response({ error: '削除に失敗しました。' }, 500);
  }
}
