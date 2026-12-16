import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setupQuizDerbyMode } from '../quizDerbyMode.js';
import {
  createDerbyHorses, derbyOdds, derbyBetWins, answerDerbyHorse, advanceDerbyHorse,
  DERBY_QUIZ_MS, DERBY_BET_MS, DERBY_REVEAL_MS, DERBY_RACE_MS,
} from '../lib/quizDerby.js';

const rows = [
  { id: 1, type: 'single', correct_answer: 'right', options_json: '["right","wrong"]' },
  { id: 2, type: 'multi', correct_answer: '["right"]', options_json: '["right","wrong"]' },
  { id: 3, type: 'text', correct_answer: 'right', options_json: '[]' },
  { id: 4, type: 'order', correct_answer: '["right","wrong"]', options_json: '["right","wrong"]' },
].map((row) => ({ ...row, question: `question ${row.id}`, alt_answers_json: '[]', tags_json: '["東の海"]' }));

function harness(count, questionLoader = async () => rows) {
  let connect;
  const sockets = new Map();
  const service = setupQuizDerbyMode({
    on: (_event, handler) => { connect = handler; },
    to: (id) => ({ emit: (event, data) => {
      if (event === 'derby:state') sockets.get(id).state = data;
    } }),
  }, { questionLoader });
  const participants = Array.from({ length: count }, (_, index) => ({ name: `P${index}`, token: `token${index}` }));
  assert.equal(service.prepare('room', participants), true);
  const join = (index, token = `token${index}`) => {
    const handlers = {};
    const socket = {
      id: `${index}-${sockets.size}`, data: {}, errors: [],
      on: (event, handler) => { handlers[event] = handler; },
      emit: (event, data) => { if (event === 'derby:error') socket.errors.push(data); },
      send: (event, data, acknowledge) => handlers[event](data, acknowledge),
    };
    sockets.set(socket.id, socket);
    connect(socket);
    socket.send('derby:join', { roomId: 'room', token });
    return socket;
  };
  return { join, service };
}

function answer(socket, correct = true) {
  const question = socket.state.question;
  const value = !correct ? 'wrong'
    : question.type === 'multi' ? ['right']
      : question.type === 'order' ? ['right', 'wrong'] : 'right';
  socket.send('derby:action', { type: 'answer', questionId: question.id, answer: value });
}

test('odds follow total stats and bets use the exact finishing order', () => {
  const horses = createDerbyHorses(['東の海'], () => 0.5);
  horses[0] = { ...horses[0], speed: 5, stamina: 5, quiz: 5 };
  horses[1] = { ...horses[1], speed: 1, stamina: 1, quiz: 1 };
  assert.ok(derbyOdds(horses, 'win', [1]) > derbyOdds(horses, 'win', [0]));
  assert.ok(derbyOdds(horses, 'place', [1]) > derbyOdds(horses, 'place', [0]));
  assert.equal(derbyBetWins({ type: 'win', picks: [1] }, [1, 2, 3]), true);
  assert.equal(derbyBetWins({ type: 'place', picks: [3] }, [1, 2, 3]), true);
  assert.equal(derbyBetWins({ type: 'place', picks: [4] }, [1, 2, 3]), false);
  assert.equal(derbyBetWins({ type: 'trio', picks: [1, 2, 3] }, [1, 2, 3]), true);
  assert.equal(derbyBetWins({ type: 'trio', picks: [1, 3, 2] }, [1, 2, 3]), false);
});

test('support boosts both stats and every wrong answer reduces the next correct boost', () => {
  const create = (quiz) => ({ speed: 3, stamina: 3, quiz, correct: 0, attempts: 0, speedBoost: 0, staminaBoost: 0, distance: 0, form: 1, variation: Array(12).fill(1) });
  const low = create(1);
  const high = create(5);
  answerDerbyHorse(low, true);
  answerDerbyHorse(high, true);
  assert.ok(high.speedBoost > low.speedBoost);
  assert.ok(high.staminaBoost > low.staminaBoost);
  const first = high.speedBoost;
  const firstStamina = high.staminaBoost;
  answerDerbyHorse(high, true);
  assert.ok(high.speedBoost - first < first);
  assert.ok(high.staminaBoost - firstStamina < firstStamina);
  const missed = create(5);
  answerDerbyHorse(missed, false);
  assert.equal(missed.speedBoost, 0);
  assert.equal(missed.staminaBoost, 0);
  assert.equal(missed.correct, 0);
  answerDerbyHorse(missed, true);
  assert.ok(missed.speedBoost < first);
  assert.ok(missed.staminaBoost < firstStamina);
  const missedTwice = create(5);
  answerDerbyHorse(missedTwice, false);
  answerDerbyHorse(missedTwice, false);
  answerDerbyHorse(missedTwice, true);
  assert.ok(missedTwice.speedBoost < missed.speedBoost);
  assert.ok(missedTwice.staminaBoost < missed.staminaBoost);
  advanceDerbyHorse(high, 100);
  const unboosted = create(5);
  advanceDerbyHorse(unboosted, 100);
  assert.ok(high.distance > unboosted.distance);
  const topStamina = { ...create(5), stamina: 5 };
  const boostedStamina = { ...topStamina, staminaBoost: 0.01 };
  advanceDerbyHorse(topStamina, 120);
  advanceDerbyHorse(boostedStamina, 120);
  assert.ok(boostedStamina.distance > topStamina.distance);
});

test('one player gets eight choice, one text and one ordering question per ten', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { join } = harness(1);
  const player = join(0);
  await Promise.resolve();
  assert.equal(player.state.phase, 'quiz');
  const counts = { choice: 0, text: 0, order: 0 };
  for (let i = 0; i < 10; i++) {
    const type = player.state.question.type;
    counts[type === 'single' || type === 'multi' ? 'choice' : type]++;
    answer(player);
  }
  assert.deepEqual(counts, { choice: 8, text: 1, order: 1 });
  assert.equal(player.state.players[0].coins, '13000');
  t.mock.timers.tick(DERBY_QUIZ_MS);
  assert.equal(player.state.phase, 'betting');
});

test('multiplayer game handles quiz, bets, race, payout and five rounds', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  t.mock.method(Math, 'random', () => 0.5);
  const { join, service } = harness(2);
  const a = join(0);
  assert.equal(a.state.phase, 'waiting');
  const b = join(1);
  await Promise.resolve();
  assert.equal(a.state.phase, 'quiz');
  assert.equal(service.active('room'), true);
  const firstId = a.state.question.id;
  answer(a);
  assert.equal(a.state.players[0].coins, '10300');
  a.send('derby:action', { type: 'answer', questionId: firstId, answer: 'right' });
  assert.match(a.errors.at(-1).message, /回答できません/);
  for (let i = 0; i < 3; i++) answer(a, false);
  assert.equal(a.state.quizDone, true);
  assert.equal(a.state.phase, 'quiz');
  for (let i = 0; i < 3; i++) answer(b, false);
  assert.equal(a.state.phase, 'betting');
  const placeOdds = a.state.horses[0].placeOdds;
  a.send('derby:action', { type: 'bet', betType: 'win', picks: [0], amount: '100' });
  a.send('derby:action', { type: 'bet', betType: 'place', picks: [0], amount: '200' });
  a.send('derby:action', { type: 'bet', betType: 'trio', picks: [0, 1, 2], amount: '300' });
  b.send('derby:action', { type: 'bet', betType: 'win', picks: [1], amount: '400' });
  assert.equal(b.state.players[0].bets, undefined);
  assert.equal(a.state.players[1].bets, undefined);
  assert.equal(a.state.players[0].coins, '9700');
  a.send('derby:action', { type: 'bet', betType: 'trio', picks: [0, 0, 2], amount: '100' });
  a.send('derby:action', { type: 'bet', betType: 'win', picks: [0], amount: '150' });
  a.send('derby:action', { type: 'bet', betType: 'win', picks: [0], amount: '1000000' });
  assert.equal(a.errors.length, 4);
  assert.equal(a.state.players[0].coins, '9700');
  a.send('derby:action', { type: 'cancel-bet', betId: a.state.bets[2].id });
  assert.equal(a.state.players[0].coins, '10000');
  assert.equal(a.state.bets[1].odds, placeOdds);
  a.send('derby:action', { type: 'bet', betType: 'trio', picks: [0, 1, 2], amount: '300' });
  t.mock.timers.tick(119999);
  assert.equal(a.state.phase, 'betting');
  t.mock.timers.tick(1);
  assert.equal(a.state.phase, 'bet-reveal');
  assert.deepEqual(b.state.players[0].bets.map(({ type, picks, amount }) => ({ type, picks, amount })), [
    { type: 'win', picks: [0], amount: '100' },
    { type: 'place', picks: [0], amount: '200' },
    { type: 'trio', picks: [0, 1, 2], amount: '300' },
  ]);
  assert.equal(a.state.players[1].bets[0].amount, '400');
  a.send('derby:action', { type: 'bet', betType: 'win', picks: [0], amount: '100' });
  assert.match(a.errors.at(-1).message, /賭けられません/);
  t.mock.timers.tick(29999);
  assert.equal(a.state.phase, 'bet-reveal');
  t.mock.timers.tick(1);
  assert.equal(a.state.phase, 'race');
  assert.equal(a.state.players[1].bets[0].amount, '400');
  b.send('derby:action', { type: 'support', horse: 0 });
  answer(b, false);
  assert.equal(a.state.horses[0].correct, 0);
  assert.equal(a.state.horses[0].attempts, 1);
  a.send('derby:action', { type: 'support', horse: 0 });
  const supportId = a.state.question.id;
  a.send('derby:action', { type: 'support', horse: 1 });
  assert.equal(a.state.question.id, supportId);
  assert.match(a.errors.at(-1).message, /先に応援クイズ/);
  answer(a);
  assert.equal(a.state.horses[0].correct, 1);
  assert.equal(a.state.horses[0].attempts, 2);
  a.send('derby:action', { type: 'answer', questionId: supportId, answer: 'right' });
  assert.equal(a.state.horses[0].correct, 1);
  b.send('derby:action', { type: 'support', horse: 0 });
  answer(b);
  assert.equal(a.state.horses[0].correct, 2);
  assert.equal(a.state.horses[0].attempts, 3);
  t.mock.timers.tick(DERBY_RACE_MS);
  assert.equal(a.state.phase, 'result');
  const ranking = a.state.result.ranking;
  assert.deepEqual(ranking.slice(0, 3), [0, 1, 2]);
  const expectedPayout = a.state.bets.reduce((total, bet) =>
    total + (derbyBetWins(bet, ranking) ? BigInt(bet.amount) * BigInt(bet.odds) / 10n : 0n), 0n);
  assert.ok(a.state.bets.every((bet) => derbyBetWins(bet, ranking)));
  assert.equal(a.state.result.payouts[0], expectedPayout.toString());
  assert.equal(a.state.players[0].coins, (9700n + expectedPayout).toString());
  a.send('derby:action', { type: 'bet', betType: 'win', picks: [0], amount: '100' });
  assert.match(a.errors.at(-1).message, /賭けられません/);
  for (let round = 2; round <= 5; round++) {
    a.send('derby:action', { type: 'ready' });
    b.send('derby:action', { type: 'ready' });
    assert.equal(a.state.round, round);
    t.mock.timers.tick(DERBY_QUIZ_MS);
    t.mock.timers.tick(DERBY_BET_MS);
    t.mock.timers.tick(DERBY_REVEAL_MS);
    t.mock.timers.tick(DERBY_RACE_MS);
    assert.equal(a.state.phase, round === 5 ? 'finished' : 'result');
  }
  assert.equal(service.active('room'), false);
  assert.ok(a.state.winners.length >= 1);
});

test('deadline rejects late answers and four players can join', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { join } = harness(4);
  const players = Array.from({ length: 4 }, (_, index) => join(index));
  await Promise.resolve();
  const last = players[3];
  assert.equal(last.state.players.length, 4);
  const questionId = last.state.question.id;
  t.mock.timers.setTime(Date.now() + DERBY_QUIZ_MS);
  last.send('derby:action', { type: 'answer', questionId, answer: 'right' });
  assert.equal(last.state.phase, 'betting');
  assert.equal(last.state.players[3].coins, '10000');
  assert.match(last.errors.at(-1).message, /回答できません/);
});

test('reconnection retains the seat and rejects stale sockets', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { join } = harness(1);
  const original = join(0);
  await Promise.resolve();
  const questionId = original.state.question.id;
  const reconnected = join(0);
  assert.equal(reconnected.state.question.id, questionId);
  original.send('disconnect');
  assert.equal(reconnected.state.players[0].connected, true);
  let response;
  original.send('derby:action', { type: 'answer', questionId, answer: 'right' }, (value) => { response = value; });
  assert.equal(response.ok, false);
  answer(reconnected);
  assert.equal(reconnected.state.players[0].coins, '10300');
});

test('missing questions and unauthorized players fail explicitly', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { join, service } = harness(1, async () => []);
  const stranger = join(1, 'invalid');
  assert.equal(stranger.errors[0].fatal, true);
  const player = join(0);
  await Promise.resolve();
  assert.equal(player.state.phase, 'error');
  assert.match(player.state.error, /不足/);
  assert.equal(service.active('room'), false);
});
