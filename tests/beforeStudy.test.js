import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gradeSorting, isCorrectAnswer, selectQuestions } from '../lib/beforeStudy.js';

const items = [
  { event: 'A', yearsAgo: 0 },
  { event: 'B', yearsAgo: 10 },
  { event: 'C', yearsAgo: 10 },
  { event: 'D', yearsAgo: 20 },
];

test('selects inclusive year range, count and original order', () => {
  assert.deepEqual(selectQuestions(items, 10, 20, 2, false).map((item) => item.id), [1, 2]);
  assert.equal(selectQuestions(items, 0, 20, 99, false).length, 4);
});

test('randomizes before limiting the number of questions', () => {
  assert.deepEqual(selectQuestions(items, 0, 20, 2, true, () => 0).map((item) => item.id), [1, 2]);
});

test('checks numerical answers without accepting empty input as zero', () => {
  assert.equal(isCorrectAnswer(' 010 ', 10), true);
  assert.equal(isCorrectAnswer('', 0), false);
  assert.equal(isCorrectAnswer('10年前', 10), false);
});

test('grades each card including duplicate year values and unplaced cards', () => {
  const cards = selectQuestions(items, 0, 20, 4, false);
  assert.deepEqual(gradeSorting(cards, { 0: '0', 1: '10', 2: '20' }).map((card) => card.correct), [true, true, false, false]);
});
