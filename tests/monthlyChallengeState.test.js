import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { judgeMonthlyAnswer, shuffleMonthlyOptions, toggleMonthlySelection } from '../lib/monthlyChallengeAnswers.js';

async function loadMonthly(db) {
  const source = await readFile(new URL('../lib/monthlyChallenge.js', import.meta.url), 'utf8');
  const body = source.replace(/^import .*;\r?\n/gm, '').replace(/export (async function|function)/g, '$1');
  return new Function('db', 'cookies', 'judgeMonthlyAnswer',
    'shuffleMonthlyOptions',
    `${body}\nreturn { monthlyState };`)(db, () => {}, judgeMonthlyAnswer, shuffleMonthlyOptions);
}

test('active challenge exposes only the current question without answers', async () => {
  const { monthlyState } = await loadMonthly({});
  const state = await monthlyState({
    current_index: 0,
    remaining_ms: 1000,
    month_seed: 202612,
    questions_json: [
      { id: 1, type: 'single', question: 'first', options: ['A'], correct: 'A', altAnswers: ['B'] },
      { id: 2, type: 'single', question: 'second', correct: 'secret' },
    ],
  });
  assert.deepEqual(state.question, {
    id: 1, type: 'single', question: 'first',
    options: shuffleMonthlyOptions(['A'], '202612:1'),
  });
  assert.equal('questions' in state, false);
});

test('active monthly choices are shuffled deterministically for every participant', async () => {
  const questions = [{
    id: 42, type: 'order', question: 'order these', options: ['A', 'B', 'C', 'D'],
    correct: '["A","B","C","D"]', altAnswers: [],
  }];
  const { monthlyState } = await loadMonthly({});
  const attempt = {
    current_index: 0, remaining_ms: 1000, month_seed: 202612,
    questions_json: questions,
  };
  const first = await monthlyState(attempt);
  const second = await monthlyState(attempt);
  assert.deepEqual(first.question.options, second.question.options);
  assert.deepEqual([...first.question.options].sort(), ['A', 'B', 'C', 'D']);
  assert.notDeepEqual(first.question.options, ['A', 'B', 'C', 'D']);
});

test('multi-select and ordering options can be toggled off and back on', () => {
  const ordered = ['B', 'A'];
  const corrected = toggleMonthlySelection(ordered, 'B');
  assert.deepEqual(corrected, ['A']);
  assert.deepEqual(toggleMonthlySelection(corrected, 'B'), ['A', 'B']);
  assert.deepEqual(toggleMonthlySelection(['A', 'C'], 'A'), ['C']);
});

test('finishing grades persisted answers once and returns the review', async () => {
  const questions = [{ id: 1, type: 'single', question: 'first', correct: 'A', altAnswers: [] }];
  let attempt = {
    id: 3, user_id: 7, month_seed: 202612, current_index: 100,
    remaining_ms: 1000, questions_json: questions, answers_json: ['A'], finished_at: null,
  };
  let updates = 0;
  const db = {
    query: async (_sql, params) => {
      updates++;
      assert.equal(params[0], 1);
      attempt = { ...attempt, correct_count: params[0], duration_ms: 500, finished_at: new Date() };
    },
    get: async () => attempt,
  };
  const { monthlyState } = await loadMonthly(db);
  const result = await monthlyState(attempt);
  assert.equal(result.correctCount, 1);
  assert.equal(result.questions[0].isCorrect, true);
  assert.equal(result.questions[0].correct, 'A');
  await monthlyState(attempt);
  assert.equal(updates, 1);
});
