import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_DECK_CARDS, SHANDIA_CARD_POOL, SHANDIA_DECK, normalizeDeck } from '../lib/tcgCards.js';
import { makeTagQuestion } from '../lib/tcgTagQuestions.js';
import { setupTcgMode } from '../tcgMode.js';

let sequence = 0;
const fillers = ['mugicha', 'zori', 'dorobou', 'hanap', 'prince', 'chappy', 'allholiday', 'riesen', 'corobokkle', 'hojiro', 'kavell'];

function makeDeck(prefix) {
  const entries = [...prefix];
  let total = entries.reduce((sum, [, count]) => sum + count, 0);
  for (const id of fillers) {
    if (total === 30) break;
    if (entries.some(([key]) => key === id)) continue;
    const count = Math.min(3, 30 - total);
    entries.push([id, count]);
    total += count;
  }
  return Object.fromEntries(entries);
}

function match(t, first, second = [['kiba', 3]]) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(Math, 'random', () => 0.999999);
  const sockets = new Map();
  let connect;
  setupTcgMode({
    on: (_, handler) => { connect = handler; },
    to: (id) => ({ emit: (event, data) => {
      if (event === 'tcg:state') sockets.get(id).state = data;
    } }),
  }, {
    questionLoader: async (tag) => makeTagQuestion({ type: 'text', question: 'test', correct_answer: 'ok' }, tag),
  });
  const roomId = `shandia-test-${++sequence}`;
  function join(id, deck) {
    const handlers = {};
    const socket = {
      id, data: {}, errors: [],
      on: (event, handler) => { handlers[event] = handler; },
      emit: (event, data) => { if (event === 'tcg:error') socket.errors.push(data.message); },
      send: (event, data) => handlers[event](data),
    };
    sockets.set(id, socket);
    connect(socket);
    socket.send('tcg:join', { roomId, clientId: id, name: id, deck });
    return socket;
  }
  const player = join('a', makeDeck(first));
  const opponent = join('b', makeDeck(second));
  player.send('tcg:mulligan', { redraw: false });
  opponent.send('tcg:mulligan', { redraw: false });
  const chooser = player.state.pending.mine ? player : opponent;
  chooser.send('tcg:order', { first: chooser === player });
  return { player, opponent };
}

async function ability(player, id) {
  player.send('tcg:ability', { charId: id });
  await Promise.resolve();
  assert.equal(player.state.pending.genre, 'タグ【空島】');
  player.send('tcg:answer', { text: 'ok' });
}

function play(player, defId, slot) {
  const card = player.state.me.hand.find((c) => c.defId === defId);
  assert.ok(card, `missing ${defId}`);
  player.send('tcg:play', { cardId: card.id, slot });
  return card;
}

test('Shandia preset is 30 cards; Verse is not deck-editable', () => {
  assert.equal(Object.values(SHANDIA_DECK).reduce((a, b) => a + b, 0), 30);
  assert.deepEqual(normalizeDeck(SHANDIA_DECK), SHANDIA_DECK);
  for (const id of ['shWarashi', 'shYotsubane', 'shMayushika']) {
    assert.ok(SHANDIA_CARD_POOL.includes(id));
    assert.equal(SHANDIA_DECK[id], undefined);
  }
  assert.ok(!ALL_DECK_CARDS.includes('verse'));
  assert.equal(normalizeDeck({ ...SHANDIA_DECK, shKalgara: 1, verse: 1 }), null);
});

test('Verse can be played from hand but cannot attack and disappears when destroyed', async (t) => {
  const { player, opponent } = match(t, [['shAisa', 1], ['shChief', 1], ['shChiya', 1]], [['kiba', 3]]);
  const aisa = play(player, 'shAisa', 0);
  await ability(player, aisa.id);
  player.send('tcg:end');
  opponent.send('tcg:end');
  const verse = play(player, 'verse', 1);
  assert.equal(player.state.me.board.find((c) => c.id === verse.id).canAttack, false);
  player.send('tcg:end');
  opponent.send('tcg:end');
  player.send('tcg:attack', { attackerId: verse.id, target: 'player' });
  assert.match(player.errors.at(-1), /攻撃できません/);
  player.send('tcg:end');
  opponent.send('tcg:end');
  player.send('tcg:end');
  const kiba = play(opponent, 'kiba', 0);
  opponent.send('tcg:end');
  player.send('tcg:end');
  opponent.send('tcg:attack', { attackerId: kiba.id, target: 'player' });
  await Promise.resolve();
  opponent.send('tcg:answer', { text: 'ok' });
  opponent.send('tcg:choose', { targetId: verse.id });
  assert.ok(!player.state.me.board.some((c) => c.id === verse.id));
  assert.ok(!player.state.me.trash.some((c) => c.id === verse.id));
  assert.deepEqual(opponent.errors, []);
  player.send('tcg:surrender');
});

test('Wyper spends two Verses and removes a life, triggering the life bonus before self-damage', async (t) => {
  const { player, opponent } = match(t, [['shChief', 1], ['shWyper', 1], ['shAisa', 1]]);
  player.send('tcg:end');
  opponent.send('tcg:end');
  const chief = play(player, 'shChief', 0);
  await ability(player, chief.id);
  player.send('tcg:end');
  opponent.send('tcg:end');
  await ability(player, chief.id);
  player.send('tcg:end');
  opponent.send('tcg:end');
  player.send('tcg:end');
  opponent.send('tcg:end');
  const wyper = play(player, 'shWyper', 3);
  player.send('tcg:end');
  opponent.send('tcg:end');
  const tokens = player.state.me.board.filter((c) => c.defId === 'verse');
  assert.equal(tokens.length, 2);
  player.send('tcg:attack', { attackerId: wyper.id, target: 'player' });
  await Promise.resolve();
  player.send('tcg:answer', { text: 'ok' });
  await Promise.resolve();
  player.send('tcg:answer', { text: 'ok' });
  player.send('tcg:choose', { targetId: tokens[0].id });
  player.send('tcg:choose', { targetId: tokens[1].id });
  assert.equal(opponent.state.me.life, 2);
  assert.match(opponent.state.pending.title, /ライフ減少ボーナス/);
  assert.equal(player.state.me.lifeHp, 10);
  opponent.send('tcg:answer', { text: 'wrong' });
  assert.equal(player.state.me.lifeHp, 5);
  assert.equal(opponent.state.me.lifeHp, 4);
  assert.ok(tokens.every((c) => !player.state.me.trash.some((t) => t.id === c.id)));
  assert.deepEqual(player.errors, []);
  assert.deepEqual(opponent.errors, []);
  player.send('tcg:surrender');
});

test('Kalgara spends two Verses, destroys an opposing character and recovers', async (t) => {
  const { player, opponent } = match(t, [['shChief', 1], ['shKalgara', 1], ['shAisa', 1]], [['chappy', 3]]);
  player.send('tcg:end');
  const chappy = play(opponent, 'chappy', 0);
  opponent.send('tcg:end');
  const chief = play(player, 'shChief', 0);
  await ability(player, chief.id);
  player.send('tcg:end');
  opponent.send('tcg:end');
  await ability(player, chief.id);
  player.send('tcg:end');
  opponent.send('tcg:end');
  player.send('tcg:end');
  opponent.send('tcg:end');
  const kalgara = play(player, 'shKalgara', 3);
  player.send('tcg:end');
  opponent.send('tcg:end');
  const tokens = player.state.me.board.filter((c) => c.defId === 'verse');
  player.send('tcg:attack', { attackerId: kalgara.id, target: 'player' });
  await Promise.resolve();
  player.send('tcg:answer', { text: 'ok' });
  await Promise.resolve();
  player.send('tcg:answer', { text: 'ok' });
  player.send('tcg:choose', { targetId: tokens[0].id });
  player.send('tcg:choose', { targetId: tokens[1].id });
  player.send('tcg:choose', { targetId: chappy.id });
  assert.ok(!opponent.state.me.board.some((c) => c.id === chappy.id));
  assert.equal(player.state.me.board.find((c) => c.id === kalgara.id).canAttack, true);
  assert.deepEqual(player.errors, []);
  player.send('tcg:surrender');
});

test('Seto adds a new Verse and searches Moose from the deck', async (t) => {
  const { player, opponent } = match(t, [['shSeto', 1], ['shAisa', 2], ['shChief', 2], ['shMoose', 2]]);
  player.send('tcg:end');
  opponent.send('tcg:end');
  player.send('tcg:end');
  opponent.send('tcg:end');
  const seto = play(player, 'shSeto', 0);
  player.send('tcg:end');
  opponent.send('tcg:end');
  const before = player.state.me.hand.filter((c) => c.defId === 'shMoose').length;
  player.send('tcg:attack', { attackerId: seto.id, target: 'player' });
  await Promise.resolve();
  player.send('tcg:answer', { text: 'ok' });
  assert.equal(player.state.me.hand.filter((c) => c.defId === 'shMoose').length, before + 1);
  assert.equal(player.state.me.hand.filter((c) => c.defId === 'verse').length, 1);
  assert.deepEqual(player.errors, []);
  player.send('tcg:surrender');
});

test('Moose prevents opposing character destruction until the next opposing turn ends', async (t) => {
  const { player, opponent } = match(t, [['shAisa', 1], ['shMoose', 1], ['shChief', 1]]);
  play(player, 'shAisa', 0);
  player.send('tcg:end');
  opponent.send('tcg:end');
  const moose = play(player, 'shMoose', 1);
  player.send('tcg:end');
  opponent.send('tcg:end');
  player.send('tcg:end');
  opponent.send('tcg:end');
  player.send('tcg:end');
  const kiba = play(opponent, 'kiba', 0);
  opponent.send('tcg:end');
  await ability(player, moose.id);
  player.send('tcg:end');
  opponent.send('tcg:attack', { attackerId: kiba.id, target: 'player' });
  await Promise.resolve();
  opponent.send('tcg:answer', { text: 'ok' });
  opponent.send('tcg:choose', { targetId: moose.id });
  assert.ok(player.state.me.board.some((c) => c.id === moose.id));
  opponent.send('tcg:end');
  player.send('tcg:end');
  opponent.send('tcg:attack', { attackerId: kiba.id, target: 'player' });
  await Promise.resolve();
  opponent.send('tcg:answer', { text: 'ok' });
  opponent.send('tcg:choose', { targetId: moose.id });
  assert.ok(!player.state.me.board.some((c) => c.id === moose.id));
  assert.deepEqual(opponent.errors, []);
  player.send('tcg:surrender');
});

test('Moose also prevents power penalties from your own effects', async (t) => {
  const { player, opponent } = match(t, [['shMoose', 1], ['house', 1], ['shAisa', 1]]);
  player.send('tcg:end');
  opponent.send('tcg:end');
  const moose = play(player, 'shMoose', 0);
  player.send('tcg:end');
  opponent.send('tcg:end');
  const house = play(player, 'house', 1);
  await ability(player, moose.id);
  player.send('tcg:ability', { charId: house.id });
  player.send('tcg:answer', { text: 'wrong' });
  assert.equal(player.state.me.board.find((c) => c.id === moose.id).power, 1);
  assert.equal(player.state.me.board.find((c) => c.id === house.id).power, 1);
  assert.deepEqual(player.errors, []);
  player.send('tcg:surrender');
});

test('Moose protection does not prevent battle destruction', async (t) => {
  const { player, opponent } = match(t, [['shChief', 1], ['shMoose', 1], ['shAisa', 1]]);
  player.send('tcg:end');
  opponent.send('tcg:end');
  const chief = play(player, 'shChief', 0);
  await ability(player, chief.id);
  player.send('tcg:end');
  opponent.send('tcg:end');
  const moose = play(player, 'shMoose', 2);
  player.send('tcg:end');
  opponent.send('tcg:end');
  player.send('tcg:end');
  const kiba = play(opponent, 'kiba', 0);
  opponent.send('tcg:end');
  await ability(player, moose.id);
  player.send('tcg:end');
  opponent.send('tcg:attack', { attackerId: kiba.id, target: 'player' });
  await Promise.resolve();
  opponent.send('tcg:answer', { text: 'wrong' });
  const verse = player.state.me.board.find((c) => c.defId === 'verse');
  assert.equal(player.state.pending.kind, 'block');
  player.send('tcg:block', { blockerId: verse.id });
  assert.ok(!player.state.me.board.some((c) => c.id === verse.id));
  assert.ok(!player.state.me.trash.some((c) => c.id === verse.id));
  assert.deepEqual(player.errors, []);
  player.send('tcg:surrender');
});

test('Warashi can select the same opponent once per Verse', async (t) => {
  const { player, opponent } = match(t, [['shChief', 1], ['shWarashi', 1], ['shAisa', 1]], [['prince', 3]]);
  play(player, 'shAisa', 0);
  player.send('tcg:end');
  opponent.send('tcg:end');
  const chief = play(player, 'shChief', 1);
  await ability(player, chief.id);
  player.send('tcg:end');
  opponent.send('tcg:end');
  await ability(player, chief.id);
  const warashi = play(player, 'shWarashi', 4);
  player.send('tcg:end');
  const prince = play(opponent, 'prince', 0);
  opponent.send('tcg:answer', { text: 'wrong' });
  opponent.send('tcg:end');
  player.send('tcg:attack', { attackerId: warashi.id, target: 'player' });
  await Promise.resolve();
  player.send('tcg:answer', { text: 'ok' });
  player.send('tcg:choose', { targetId: prince.id });
  player.send('tcg:choose', { targetId: prince.id });
  assert.equal(opponent.state.me.board.find((c) => c.id === prince.id).power, 2);
  assert.deepEqual(player.errors, []);
  player.send('tcg:surrender');
});

test('Laki and Chiya resolve their destruction effects', async (t) => {
  const { player, opponent } = match(t, [['shLaki', 1], ['shChiya', 1], ['shAisa', 1]]);
  const chiya = play(player, 'shChiya', 0);
  player.send('tcg:end');
  opponent.send('tcg:end');
  const laki = play(player, 'shLaki', 1);
  player.send('tcg:end');
  opponent.send('tcg:end');
  player.send('tcg:end');
  opponent.send('tcg:end');
  player.send('tcg:end');
  const kiba = play(opponent, 'kiba', 0);
  opponent.send('tcg:end');
  player.send('tcg:end');
  opponent.send('tcg:attack', { attackerId: kiba.id, target: 'player' });
  await Promise.resolve();
  opponent.send('tcg:answer', { text: 'ok' });
  opponent.send('tcg:choose', { targetId: chiya.id });
  await Promise.resolve();
  assert.equal(player.state.pending.genre, 'タグ【空島】');
  player.send('tcg:answer', { text: 'ok' });
  assert.equal(player.state.me.hand.filter((c) => c.defId === 'verse').length, 2);
  opponent.send('tcg:end');
  player.send('tcg:end');
  opponent.send('tcg:attack', { attackerId: kiba.id, target: 'player' });
  await Promise.resolve();
  opponent.send('tcg:answer', { text: 'ok' });
  opponent.send('tcg:choose', { targetId: laki.id });
  assert.match(player.state.pending.title, /ライフ減少ボーナス/);
  player.send('tcg:answer', { text: 'wrong' });
  await Promise.resolve();
  assert.equal(player.state.pending.genre, 'タグ【空島】');
  player.send('tcg:answer', { text: 'ok' });
  player.send('tcg:effect-choice', { choice: 'summon' });
  assert.ok(player.state.me.board.some((c) => c.defId === 'verse'));
  assert.deepEqual(player.errors, []);
  assert.deepEqual(opponent.errors, []);
  player.send('tcg:surrender');
});
