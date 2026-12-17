import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setupQuizDerbyMode } from '../quizDerbyMode.js';
import {
  createDerbyHorses, derbyOdds, derbyBetWins, derbyBetNet, answerDerbyHorse, advanceDerbyRace,
  DERBY_QUIZ_MS, DERBY_BET_MS, DERBY_REVEAL_MS, DERBY_RACE_MS, DERBY_TICK_MS,
  DERBY_FINISH_DISPLAY_MS, DERBY_TRACK_DISTANCE,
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

function runner(id, overrides = {}) {
  return {
    id, speed: 3, stamina: 3, quiz: 3, pace: 3, style: 'バランス',
    distance: 0, correct: 0, attempts: 0, speedBoost: 0, staminaBoost: 0,
    finishTime: null, fallenUntil: 0, hasFallen: false, form: 1, variation: Array(12).fill(1),
    ...overrides,
  };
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
  const paceHorses = createDerbyHorses(['東の海'], () => 0.5);
  paceHorses[0].pace = 5;
  paceHorses[1].pace = 1;
  assert.ok(derbyOdds(paceHorses, 'win', [1]) > derbyOdds(paceHorses, 'win', [0]));
});

test('betting net subtracts all active stakes from payouts without losing precision', () => {
  const bets = [{ amount: '100' }, { amount: '200' }];
  assert.equal(derbyBetNet('700', bets), 400n);
  assert.equal(derbyBetNet('0', bets), -300n);
  assert.equal(derbyBetNet('300', bets), 0n);
  assert.equal(derbyBetNet('0', []), 0n);
  assert.equal(derbyBetNet('10000000000000000000000000', bets), 9999999999999999999999700n);
});

test('support boosts both stats and every wrong answer reduces the next correct boost', () => {
  const create = (quiz) => runner(0, { quiz });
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
  const unboosted = create(5);
  advanceDerbyRace([high, unboosted], 100, () => 0.5);
  assert.ok(high.distance > unboosted.distance);
  const topStamina = runner(0, { quiz: 5, stamina: 5 });
  const boostedStamina = { ...topStamina, staminaBoost: 0.01 };
  advanceDerbyRace([topStamina, boostedStamina], 100, () => 0.5);
  assert.ok(boostedStamina.distance > topStamina.distance);
});

test('race styles change speed during the race and low pace causes a late slowdown', () => {
  const escape = runner(0, { style: '逃げ' });
  const closer = runner(1, { style: '追い込み' });
  const poorPace = runner(2, { pace: 1 });
  const goodPace = runner(3, { pace: 5 });
  const horses = [escape, closer, poorPace, goodPace];
  for (let second = 1; second <= 40; second++) advanceDerbyRace(horses, second, () => 0.5);
  assert.ok(escape.distance > closer.distance);
  const before = horses.map((horse) => horse.distance);
  for (let second = 41; second <= 100; second++) advanceDerbyRace(horses, second, () => 0.5);
  assert.ok(closer.distance - before[1] > escape.distance - before[0]);
  assert.ok(goodPace.distance - before[3] > poorPace.distance - before[2]);
});

test('falls are rare, more likely with low stamina and stop a horse for several seconds', () => {
  const low = runner(0, { stamina: 1 });
  const high = runner(1, { stamina: 5 });
  const supported = runner(2, { stamina: 1, staminaBoost: 0.16 });
  advanceDerbyRace([low, high, supported], 1, () => 0.0002);
  assert.equal(low.fallenUntil, 4);
  assert.equal(high.fallenUntil, 0);
  assert.equal(supported.fallenUntil, 0);
  assert.equal(low.distance, 0);
  for (let second = 2; second <= 3; second++) advanceDerbyRace([low, high, supported], second, () => 0.5);
  assert.equal(low.distance, 0);
  advanceDerbyRace([low, high, supported], 4, () => 0.5);
  assert.ok(low.distance > 0);
  assert.equal(low.fallenUntil, 0);
});

test('three horses finish, the third at 120 seconds, even after a fall', () => {
  const horses = [
    runner(0, { speed: 5, stamina: 5, pace: 5, style: '逃げ' }),
    runner(1, { speed: 1, stamina: 1, pace: 1, style: '追い込み' }),
    runner(2, { speed: 3, stamina: 3, pace: 3 }),
  ];
  for (let second = 1; second <= 119; second++) {
    advanceDerbyRace(horses, second, () => second === 80 ? 0 : 0.5);
  }
  assert.ok(horses.some((horse) => horse.hasFallen));
  assert.ok(horses.some((horse) => horse.finishTime !== null));
  assert.ok(horses.some((horse) => horse.finishTime === null));
  advanceDerbyRace(horses, 120, () => 0.5);
  assert.ok(horses.every((horse) => horse.distance === DERBY_TRACK_DISTANCE && horse.finishTime !== null));
  assert.ok(Math.abs(Math.max(...horses.map((horse) => horse.finishTime)) - 120) < 1e-8);
});

test('late correct answers can turn a trailing horse into the winner', () => {
  const horses = [runner(0, { speed: 4, quiz: 5 }), runner(1, { speed: 3, quiz: 5 }), runner(2, { speed: 2, quiz: 5 })];
  for (let second = 1; second <= 75; second++) advanceDerbyRace(horses, second, () => 0.5);
  assert.ok(horses[2].distance < horses[1].distance);
  const normal = structuredClone(horses);
  const supported = structuredClone(horses);
  for (let i = 0; i < 5; i++) answerDerbyHorse(supported[2], true);
  for (let second = 76; second <= 120; second++) {
    advanceDerbyRace(normal, second, () => 0.5);
    advanceDerbyRace(supported, second, () => 0.5);
  }
  assert.ok(normal[2].finishTime > normal[0].finishTime);
  assert.ok(supported[2].finishTime < supported[0].finishTime);
  assert.ok(supported[2].finishTime < supported[1].finishTime);
});

test('varied races end with exactly three finishers and third at 120 seconds', () => {
  let seed = 1234567;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let race = 0; race < 100; race++) {
    const horses = createDerbyHorses(['東の海'], random).map((horse) => runner(horse.id, {
      ...horse, form: 0.75 + random() * 0.5, variation: Array.from({ length: 12 }, () => 0.85 + random() * 0.3),
    }));
    for (let tick = 1; tick <= DERBY_RACE_MS / DERBY_TICK_MS; tick++) {
      advanceDerbyRace(horses, tick * DERBY_TICK_MS / 1000, random, DERBY_TICK_MS / 1000);
    }
    const finished = horses.filter((horse) => horse.finishTime !== null);
    assert.equal(finished.length, 3);
    assert.ok(finished.every((horse) => horse.distance === DERBY_TRACK_DISTANCE));
    assert.ok(horses.filter((horse) => horse.finishTime === null).every((horse) => horse.distance < DERBY_TRACK_DISTANCE));
    assert.ok(Math.abs(Math.max(...finished.map((horse) => horse.finishTime)) - 120) < 1e-8);
  }
});

test('simultaneous finishes select only three horses deterministically', () => {
  const horses = Array.from({ length: 8 }, (_, id) => runner(id));
  for (let second = 1; second <= 120; second++) advanceDerbyRace(horses, second, () => 0.5);
  assert.deepEqual(horses.filter((horse) => horse.finishTime !== null).map((horse) => horse.id), [0, 1, 2]);
  assert.ok(horses.slice(3).every((horse) => horse.distance < DERBY_TRACK_DISTANCE));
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
  for (let i = 0; i < 8; i++) {
    a.send('derby:action', { type: 'support', horse: 0 });
    answer(a);
  }
  a.send('derby:action', { type: 'support', horse: 0 });
  t.mock.timers.tick(DERBY_RACE_MS - 1000);
  assert.notEqual(a.state.horses[0].finishTime, null);
  assert.equal(a.state.question, null);
  assert.match(a.state.feedback.message, /ゴール/);
  a.send('derby:action', { type: 'support', horse: 0 });
  assert.match(a.errors.at(-1).message, /ゴール済み/);
  b.send('derby:action', { type: 'support', horse: 7 });
  assert.notEqual(b.state.question, null);
  t.mock.timers.tick(1000);
  assert.equal(a.state.phase, 'race-finish');
  assert.equal(b.state.question, null);
  assert.match(b.state.feedback.message, /3着/);
  const finishers = a.state.horses.filter((horse) => horse.finishTime !== null);
  assert.equal(finishers.length, 3);
  assert.ok(finishers.every((horse) => horse.distance === DERBY_TRACK_DISTANCE));
  assert.ok(Math.abs(Math.max(...finishers.map((horse) => horse.finishTime)) - 120) < 1e-8);
  t.mock.timers.tick(DERBY_FINISH_DISPLAY_MS);
  assert.equal(a.state.phase, 'result');
  const ranking = a.state.result.ranking;
  assert.deepEqual(ranking, [0, 1, 2]);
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
    t.mock.timers.tick(DERBY_FINISH_DISPLAY_MS);
    assert.equal(a.state.phase, round === 5 ? 'finished' : 'result');
  }
  assert.equal(service.active('room'), false);
  assert.ok(a.state.winners.length >= 1);
});

test('race snapshots update at quarter-second intervals', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  t.mock.method(Math, 'random', () => 0.5);
  const { join } = harness(1);
  const player = join(0);
  await Promise.resolve();
  for (let i = 0; i < 3; i++) answer(player, false);
  t.mock.timers.tick(DERBY_BET_MS);
  t.mock.timers.tick(DERBY_REVEAL_MS);
  assert.equal(player.state.phase, 'race');
  t.mock.timers.tick(DERBY_TICK_MS - 1);
  assert.equal(player.state.horses[0].distance, 0);
  t.mock.timers.tick(1);
  const distance = player.state.horses[0].distance;
  assert.ok(distance > 0);
  t.mock.timers.tick(DERBY_TICK_MS);
  assert.ok(player.state.horses[0].distance > distance);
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
