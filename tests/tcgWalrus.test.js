import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_DECK_CARDS, CARD_DEFS, WALRUS_DECK, WALRUS_CARD_POOL, normalizeDeck } from '../lib/tcgCards.js';
import { makeTagQuestion } from '../lib/tcgTagQuestions.js';
import { setupTcgMode } from '../tcgMode.js';

let sequence = 0;

function match(t, firstCard, opponentCard = firstCard) {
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
  const deck = (first) => Object.fromEntries([first, ...['mugicha', 'zori', 'dorobou', 'hanap', 'prince', 'chappy', 'allholiday', 'riesen', 'corobokkle'].filter((id) => id !== first), ...(first === 'chappy' ? ['hojiro'] : [])].map((id) => [id, 3]));
  const roomId = `walrus-test-${++sequence}`;
  function join(id, cards) {
    const handlers = {};
    const socket = {
      id, data: {}, errors: [],
      on: (event, handler) => { handlers[event] = handler; },
      emit: (event, data) => { if (event === 'tcg:error') socket.errors.push(data.message); },
      send: (event, data) => handlers[event](data),
    };
    sockets.set(id, socket);
    connect(socket);
    socket.send('tcg:join', { roomId, clientId: id, name: id, deck: cards });
    return socket;
  }
  const a = join('a', deck(firstCard));
  const b = join('b', deck(opponentCard));
  a.send('tcg:mulligan', { redraw: false });
  b.send('tcg:mulligan', { redraw: false });
  const chooser = a.state.pending.mine ? a : b;
  chooser.send('tcg:order', { first: chooser === a });
  return { player: a, opponent: b };
}

test('Walrus deck contains 30 cards; additional cards are editable but MMA is not', () => {
  assert.equal(Object.values(WALRUS_DECK).reduce((a, b) => a + b, 0), 30);
  assert.deepEqual(normalizeDeck(WALRUS_DECK), WALRUS_DECK);
  assert.equal(WALRUS_DECK.biblo, 1);
  assert.equal(WALRUS_DECK.kiba, 1);
  assert.ok(['aegir', 'blade'].every((id) => WALRUS_CARD_POOL.includes(id) && !WALRUS_DECK[id]));
  for (const id of Object.keys(CARD_DEFS).filter((key) => key.startsWith('mma'))) {
    assert.ok(!ALL_DECK_CARDS.includes(id));
    assert.equal(normalizeDeck({ ...WALRUS_DECK, biblo: 0, [id]: 1 }), null);
  }
});

test('Scald summons Nika through an Elbaf quiz, and Nika is destroyed at turn end', async (t) => {
  const { player, opponent } = match(t, 'scald');
  player.send('tcg:end');
  opponent.send('tcg:end');
  const scald = player.state.me.hand.find((card) => card.defId === 'scald');
  player.send('tcg:play', { cardId: scald.id, slot: 0 });
  player.send('tcg:ability', { charId: scald.id });
  await Promise.resolve();
  assert.equal(player.state.pending.genre, 'タグ【エルバフ】');
  player.send('tcg:answer', { text: 'ok' });
  assert.equal(player.state.pending.kind, 'effectChoice');
  player.send('tcg:effect-choice', { choice: 'summon' });
  assert.equal(player.state.pending.genre, '技漢字');
  player.send('tcg:answer', { text: 'wrong' });
  assert.ok(player.state.me.board.some((card) => card.defId === 'mmaNika'));
  player.send('tcg:end');
  assert.ok(!player.state.me.board.some((card) => card.defId === 'mmaNika'));
  assert.ok(player.state.me.trash.some((card) => card.defId === 'mmaNika'));
  assert.deepEqual(player.errors, []);
  player.send('tcg:surrender');
});

test('Summoning another Draugr destroys the older one, not the new one', async (t) => {
  const { player, opponent } = match(t, 'orab');
  player.send('tcg:end');
  opponent.send('tcg:end');
  player.send('tcg:end');
  opponent.send('tcg:end');
  const orab = player.state.me.hand.find((card) => card.defId === 'orab');
  player.send('tcg:play', { cardId: orab.id, slot: 0 });
  async function summon() {
    player.send('tcg:ability', { charId: orab.id });
    await Promise.resolve();
    player.send('tcg:answer', { text: 'ok' });
    player.send('tcg:effect-choice', { choice: 'summon' });
    player.send('tcg:answer', { text: 'wrong' });
  }
  await summon();
  const old = player.state.me.board.find((card) => card.defId === 'mmaDraugr');
  assert.ok(old);
  player.send('tcg:end');
  opponent.send('tcg:end');
  await summon();
  const current = player.state.me.board.filter((card) => card.defId === 'mmaDraugr');
  assert.equal(current.length, 1);
  assert.notEqual(current[0].id, old.id);
  assert.ok(player.state.me.trash.some((card) => card.id === old.id));
  assert.deepEqual(player.errors, []);
  player.send('tcg:surrender');
});

test('Biblo prevents an incorrect attack until the affected turn ends', async (t) => {
  const { player, opponent } = match(t, 'biblo', 'chappy');
  player.send('tcg:end');
  const chappy = opponent.state.me.hand.find((card) => card.defId === 'chappy');
  opponent.send('tcg:play', { cardId: chappy.id, slot: 0 });
  opponent.send('tcg:end');
  for (let i = 0; i < 2; i++) {
    player.send('tcg:end');
    opponent.send('tcg:end');
  }
  const biblo = player.state.me.hand.find((card) => card.defId === 'biblo');
  player.send('tcg:play', { cardId: biblo.id, slot: 0 });
  player.send('tcg:ability', { charId: biblo.id });
  await Promise.resolve();
  player.send('tcg:answer', { text: 'ok' });
  player.send('tcg:end');
  const hp = player.state.me.lifeHp;
  opponent.send('tcg:attack', { attackerId: chappy.id, target: 'player' });
  assert.equal(opponent.state.pending.kind, 'quiz');
  opponent.send('tcg:answer', { text: 'wrong' });
  assert.equal(player.state.me.lifeHp, hp);
  assert.equal(opponent.state.me.board[0].rested, false);
  opponent.send('tcg:end');
  player.send('tcg:end');
  opponent.send('tcg:attack', { attackerId: chappy.id, target: 'player' });
  assert.equal(opponent.state.pending, null);
  assert.equal(player.state.me.lifeHp, hp - CARD_DEFS.chappy.power);
  assert.deepEqual(opponent.errors, []);
  player.send('tcg:surrender');
});

test('Johanna resolves both optional summons in sequence', async (t) => {
  const { player, opponent } = match(t, 'johanna');
  for (let i = 0; i < 4; i++) {
    player.send('tcg:end');
    opponent.send('tcg:end');
  }
  const johanna = player.state.me.hand.find((card) => card.defId === 'johanna');
  player.send('tcg:play', { cardId: johanna.id, slot: 0 });
  player.send('tcg:ability', { charId: johanna.id });
  await Promise.resolve();
  player.send('tcg:answer', { text: 'ok' });
  await Promise.resolve();
  player.send('tcg:answer', { text: 'ok' });
  player.send('tcg:effect-choice', { choice: 'summon' });
  assert.ok(player.state.me.board.some((card) => card.defId === 'mmaGhost'));
  assert.equal(player.state.pending.kind, 'effectChoice');
  player.send('tcg:effect-choice', { choice: 'summon' });
  assert.equal(player.state.pending.kind, 'quiz');
  player.send('tcg:answer', { text: 'wrong' });
  assert.ok(player.state.me.board.some((card) => card.defId === 'mmaThunder'));
  assert.deepEqual(player.errors, []);
  player.send('tcg:surrender');
});

test('Biblo also prevents an incorrect block before the next opposing turn ends', async (t) => {
  const { player, opponent } = match(t, 'biblo', 'chappy');
  player.send('tcg:end');
  const chappy = opponent.state.me.hand.find((card) => card.defId === 'chappy');
  opponent.send('tcg:play', { cardId: chappy.id, slot: 0 });
  opponent.send('tcg:end');
  const attacker = player.state.me.hand.find((card) => card.defId === 'mugicha');
  for (let i = 0; i < 2; i++) {
    player.send('tcg:end');
    opponent.send('tcg:end');
  }
  const biblo = player.state.me.hand.find((card) => card.defId === 'biblo');
  player.send('tcg:play', { cardId: biblo.id, slot: 0 });
  player.send('tcg:ability', { charId: biblo.id });
  await Promise.resolve();
  player.send('tcg:answer', { text: 'ok' });
  player.send('tcg:end');
  opponent.send('tcg:end');
  player.send('tcg:play', { cardId: attacker.id, slot: 1 });
  player.send('tcg:end');
  opponent.send('tcg:end');
  player.send('tcg:ability', { charId: biblo.id });
  await Promise.resolve();
  player.send('tcg:answer', { text: 'ok' });
  player.send('tcg:attack', { attackerId: attacker.id, target: 'player' });
  assert.equal(opponent.state.pending.kind, 'block');
  opponent.send('tcg:block', { blockerId: chappy.id });
  assert.equal(opponent.state.pending.kind, 'quiz');
  opponent.send('tcg:answer', { text: 'wrong' });
  assert.equal(opponent.state.me.board[0].rested, false);
  assert.equal(opponent.state.me.lifeHp, 5);
  assert.deepEqual(player.errors, []);
  assert.deepEqual(opponent.errors, []);
  player.send('tcg:surrender');
});
