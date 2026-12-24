import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import {
  checkWorldTriggerAnswer,
  toggleWorldTriggerAnswer,
  worldTriggerConstellation,
} from '../lib/worldTrigger.js';

test('constellation is calculated at inclusive date boundaries and rejects invalid dates', () => {
  assert.equal(worldTriggerConstellation('2025-03-21'), 'はやぶさ座');
  assert.equal(worldTriggerConstellation('4/19'), 'はやぶさ座');
  assert.equal(worldTriggerConstellation('11/23'), 'くじら座');
  assert.equal(worldTriggerConstellation('12/21'), 'くじら座');
  assert.equal(worldTriggerConstellation('12/22'), 'かぎ座');
  assert.equal(worldTriggerConstellation('2/30'), '');
});

test('question answer grading distinguishes multi-select and ordered answers', () => {
  assert.equal(checkWorldTriggerAnswer({ type: 'multi', correct: ['A', 'B'] }, ['B', 'A']), true);
  assert.equal(checkWorldTriggerAnswer({ type: 'multi', correct: ['A', 'B'] }, ['A', 'A']), false);
  assert.equal(checkWorldTriggerAnswer({ type: 'order', correct: ['A', 'B'] }, ['B', 'A']), false);
  assert.equal(checkWorldTriggerAnswer({ type: 'text', correct: ' answer ' }, 'answer'), true);
});

test('multi-select and ordering options can be toggled off', () => {
  assert.deepEqual(toggleWorldTriggerAnswer(['A', 'B'], 'A', 'order'), ['B']);
  assert.deepEqual(toggleWorldTriggerAnswer(['A'], 'B', 'multi'), ['A', 'B']);
});
