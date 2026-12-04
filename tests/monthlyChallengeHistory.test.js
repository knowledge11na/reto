import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import * as seasonHelpers from '../lib/monthlyChallengeSeasons.js';

async function loadRoute(db, currentSeason) {
  const source = await readFile(new URL('../app/api/monthly-challenge/questions/route.js', import.meta.url), 'utf8');
  const body = source.replace(/^import .*;\r?\n/gm, '').replace('export async function GET', 'async function GET');
  return new Function('db', 'getCurrentSeason', 'FIRST_MONTHLY_SEASON', 'isMonthlySeason', 'monthlySeasonLabel',
    `${body}\nreturn GET;`)(
    db, () => currentSeason, seasonHelpers.FIRST_MONTHLY_SEASON,
    seasonHelpers.isMonthlySeason, seasonHelpers.monthlySeasonLabel
  );
}

test('history excludes seasons before S1 and current or future questions', async () => {
  let queries = 0;
  const GET = await loadRoute({
    query: async (sql, params) => {
      queries++;
      assert.deepEqual(Array.from(params), [202612, 202612]);
      return [];
    },
    get: async () => { throw new Error('Forbidden requests must not query questions'); },
  }, 202612);

  const list = await GET(new Request('http://localhost/api/monthly-challenge/questions'));
  assert.deepEqual(await list.json(), { ok: true, seasons: [] });
  assert.equal(queries, 1);
  for (const [seed, status] of [['202611', 404], ['202612', 403], ['202701', 403]]) {
    const response = await GET(new Request(`http://localhost/api/monthly-challenge/questions?month_seed=${seed}`));
    assert.equal(response.status, status);
  }
});

test('past history returns saved questions rather than regenerating them', async () => {
  const questions = [{ id: 1, question: 'saved' }];
  const GET = await loadRoute({
    query: async () => [{ month_seed: 202612 }],
    get: async (sql, params) => {
      assert.deepEqual(Array.from(params), [202612]);
      return { questions_json: questions };
    },
  }, 202701);
  const list = await GET(new Request('http://localhost/api/monthly-challenge/questions'));
  assert.deepEqual(await list.json(), { ok: true, seasons: [{ seed: 202612, label: 'S1' }] });
  const response = await GET(new Request('http://localhost/api/monthly-challenge/questions?month_seed=202612'));
  assert.deepEqual((await response.json()).questions, questions);
});
