import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { judgeMonthlyAnswer } from '../lib/monthlyChallengeAnswers.js';

test('single and text answers follow challenge grading, including alternate answers', () => {
  assert.equal(judgeMonthlyAnswer({ type: 'single', correct: 'A', altAnswers: ['B'] }, 'B'), true);
  assert.equal(judgeMonthlyAnswer({ type: 'single', correct: 'A' }, 'a'), false);
  assert.equal(judgeMonthlyAnswer({ type: 'text', correct: 'Hello World' }, 'hello  world'), true);
  assert.equal(judgeMonthlyAnswer({ type: 'text', correct: '' }, ''), false);
});

test('multi answers ignore order while order answers require it', () => {
  const question = { type: 'multi', correct: '["A","B"]' };
  assert.equal(judgeMonthlyAnswer(question, ['B', 'A']), true);
  assert.equal(judgeMonthlyAnswer(question, ['A']), false);
  assert.equal(judgeMonthlyAnswer({ ...question, type: 'order' }, ['B', 'A']), false);
  assert.equal(judgeMonthlyAnswer({ ...question, type: 'order' }, ['A', 'B']), true);
});
