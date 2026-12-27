import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import {
  checkWorldTriggerAnswer,
  sortWorldTriggerCharacters,
  toggleWorldTriggerAnswer,
  WORLD_TRIGGER_ALL_PARAMETERS,
  WORLD_TRIGGER_OPERATOR_PARAMETERS,
  worldTriggerConstellation,
  worldTriggerParameters,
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

test('character sorting handles numeric text, every parameter, and keeps missing values last', () => {
  const people = [
    { id: 1, name: 'C', data: { height: '175cm', overallRank: '12位', parameters: { attack: 4, trion: 8 } } },
    { id: 2, name: 'A', data: { height: '160cm', overallRank: '2位', parameters: { attack: 9, trion: 3 } } },
    { id: 3, name: 'B', data: { height: '', overallRank: '', parameters: {} } },
  ];
  assert.deepEqual(sortWorldTriggerCharacters(people, 'height:asc').map((item) => item.id), [2, 1, 3]);
  assert.deepEqual(sortWorldTriggerCharacters(people, 'overallRank:asc').map((item) => item.id), [2, 1, 3]);
  assert.deepEqual(sortWorldTriggerCharacters(people, 'parameter:attack:desc').map((item) => item.id), [2, 1, 3]);
  assert.deepEqual(sortWorldTriggerCharacters(people, 'parameter:trion:asc').map((item) => item.id), [2, 1, 3]);
});

test('operator profiles use the six operator ratings and share trion and command keys safely', () => {
  assert.deepEqual(worldTriggerParameters('operator'), WORLD_TRIGGER_OPERATOR_PARAMETERS);
  assert.equal(worldTriggerParameters('operator').length, 6);
  assert.equal(new Set(WORLD_TRIGGER_ALL_PARAMETERS.map(([key]) => key)).size, WORLD_TRIGGER_ALL_PARAMETERS.length);
  assert.ok(WORLD_TRIGGER_ALL_PARAMETERS.some(([key]) => key === 'deviceOperation'));
  assert.ok(WORLD_TRIGGER_ALL_PARAMETERS.some(([key]) => key === 'informationAnalysis'));
});
