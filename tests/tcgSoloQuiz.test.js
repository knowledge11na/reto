import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STANDARD_DECK } from '../lib/tcgCards.js';
import { setupTcgMode } from '../tcgMode.js';

const cpuDeck = Object.fromEntries([
  'shAisa', 'mugicha', 'zori', 'dorobou', 'hanap',
  'prince', 'chappy', 'allholiday', 'riesen', 'corobokkle',
].map((id) => [id, 3]));
let roomSequence = 0;

function harness() {
  let connect;
  const sockets = new Map();
  setupTcgMode({
    on: (_event, handler) => { connect = handler; },
    to: (id) => ({ emit: (event, state) => {
      if (event === 'tcg:state') sockets.get(id).state = state;
    } }),
  }, {
    questionLoader: async () => ({
      label: 'タグ', lines: ['問題'], type: 'text', reveal: '答え',
      check: (text) => text === '答え',
    }),
  });
  return (roomId, settings = {}) => {
    const handlers = {};
    const socket = {
      id: roomId, data: {}, errors: [],
      on: (event, handler) => { handlers[event] = handler; },
      emit: (event, data) => { if (event === 'tcg:error') socket.errors.push(data); },
      send: (event, data) => handlers[event](data),
    };
    sockets.set(socket.id, socket);
    connect(socket);
    socket.send('tcg:join', {
      roomId, clientId: roomId, deck: STANDARD_DECK, solo: true, cpuCards: cpuDeck, ...settings,
    });
    return socket;
  };
}

async function reachCpuQuiz(t, settings) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let random = 0.999999;
  t.mock.method(Math, 'random', () => random);
  const human = harness()(`solo-quiz-${++roomSequence}`, settings);
  human.send('tcg:mulligan', { redraw: false });
  t.mock.timers.tick(800);
  t.mock.timers.tick(300);
  t.mock.timers.tick(1200);
  t.mock.timers.tick(1200);
  await Promise.resolve();
  assert.equal(human.state.pending.kind, 'quiz');
  return { human, setRandom: (value) => { random = value; } };
}

for (const [accuracy, random, expected] of [
  ['0', 0, false],
  ['100', 0.999999, true],
  ['10', 0.099, true],
  ['10', 0.1, false],
]) {
  test(`CPU auto quiz uses ${accuracy}% accuracy with random ${random}`, async (t) => {
    const { human, setRandom } = await reachCpuQuiz(t, { cpuQuizMode: 'auto', cpuAccuracy: accuracy });
    const pending = human.state.pending;
    const handCount = human.state.opp.handCount;
    assert.equal(pending.mine, false);
    assert.equal(pending.auto, true);
    assert.equal(pending.total, 10000);
    assert.deepEqual(pending.lines, ['問題']);
    assert.equal(pending.deadline - Date.now(), 10000);

    human.send('tcg:answer', { text: '答え' });
    assert.match(human.errors.at(-1).message, /回答できません/);
    t.mock.timers.tick(9999);
    assert.equal(human.state.pending.quizId, pending.quizId);
    setRandom(random);
    t.mock.timers.tick(1);
    assert.equal(human.state.flash.auto, true);
    assert.equal(human.state.flash.ok, expected);
    assert.equal(human.state.flash.timeout, false);
    assert.equal(human.state.opp.handCount, handCount + (expected ? 1 : 0));
    assert.match(human.state.log.join('\n'), /自動判定/);
    human.send('tcg:surrender');
  });
}

test('manual solo mode still asks the player and inverts their answer', async (t) => {
  const { human } = await reachCpuQuiz(t, {});
  const pending = human.state.pending;
  const handCount = human.state.opp.handCount;
  assert.equal(pending.mine, true);
  assert.equal(pending.auto, false);
  assert.equal(pending.total, 40000);
  human.send('tcg:answer', { text: '間違い' });
  assert.equal(human.state.flash.ok, false);
  assert.equal(human.state.opp.handCount, handCount + 1);
  assert.deepEqual(human.errors, []);
  human.send('tcg:surrender');
});

test('successive CPU questions each wait ten seconds and resolve independently', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  t.mock.method(Math, 'random', () => 0.999999);
  const cards = Object.fromEntries([
    'inazuma', 'mugicha', 'zori', 'dorobou', 'hanap',
    'prince', 'chappy', 'allholiday', 'riesen', 'corobokkle',
  ].map((id) => [id, 3]));
  const human = harness()(`solo-quiz-${++roomSequence}`, {
    cpuQuizMode: 'auto', cpuAccuracy: '100', cpuCards: cards,
  });
  human.send('tcg:mulligan', { redraw: false });
  t.mock.timers.tick(800);
  t.mock.timers.tick(300);
  t.mock.timers.tick(1200);
  human.send('tcg:end');
  t.mock.timers.tick(1200);
  t.mock.timers.tick(1200);
  const first = human.state.pending;
  assert.equal(first.step, '1/2');
  assert.equal(first.total, 10000);
  t.mock.timers.tick(10000);
  const second = human.state.pending;
  assert.equal(human.state.flash.ok, true);
  assert.equal(second.step, '2/2');
  assert.notEqual(second.quizId, first.quizId);
  assert.equal(second.deadline - Date.now(), 10000);
  t.mock.timers.tick(9999);
  assert.equal(human.state.pending.quizId, second.quizId);
  t.mock.timers.tick(1);
  assert.equal(human.state.flash.ok, true);
  assert.equal(human.state.pending.kind, 'discard');
  human.send('tcg:surrender');
});

test('invalid auto-answer settings are rejected instead of starting a game', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const join = harness();
  for (const [index, settings] of [
    { cpuQuizMode: 'auto', cpuAccuracy: '101' },
    { cpuQuizMode: 'auto', cpuAccuracy: '' },
    { cpuQuizMode: 'auto', cpuAccuracy: null },
    { cpuQuizMode: 'invalid' },
  ].entries()) {
    const human = join(`solo-invalid-${index}`, settings);
    assert.equal(human.state, undefined);
    assert.equal(human.errors[0].fatal, true);
  }
});
