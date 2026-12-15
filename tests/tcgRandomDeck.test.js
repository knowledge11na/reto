import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { ALL_DECK_CARDS, CARD_DEFS, DECK_SIZE, MAX_COPIES, normalizeDeck } from '../lib/tcgCards.js';
import { drawRandomDeckPool, isValidRandomDeckPool, RANDOM_POOL_SIZE } from '../lib/tcgRandomDeck.js';

function randomSeed(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

test('random draws contain exactly 40 eligible cards, including duplicate copies', () => {
  let mariDrawn = false;
  for (let seed = 0; seed < 100; seed++) {
    const pool = drawRandomDeckPool(randomSeed(seed));
    if (pool.mari) mariDrawn = true;
    assert.equal(Object.values(pool).reduce((sum, count) => sum + count, 0), RANDOM_POOL_SIZE);
    assert.equal(pool.joyboy, undefined);
    for (const id of ['hamburger', 'nashi', 'tarassa']) {
      assert.equal(pool[id], undefined);
    }
    const names = new Map();
    for (const [id, count] of Object.entries(pool)) {
      assert.ok(ALL_DECK_CARDS.includes(id));
      assert.ok(!['ジョイボーイ', 'ハン・バーガー', 'ナシ', 'タラッサ・ルーカス'].includes(CARD_DEFS[id].name));
      names.set(CARD_DEFS[id].name, (names.get(CARD_DEFS[id].name) || 0) + count);
    }
    assert.ok([...names.values()].every((count) => count <= MAX_COPIES));
    assert.equal(isValidRandomDeckPool(pool), true);
  }
  assert.ok(mariDrawn);
  const pool = drawRandomDeckPool(() => 0);
  assert.ok(Object.values(pool).some((count) => count > 1));
});

test('previously saved pools remain valid when they include newly excluded cards', () => {
  for (const excluded of ['hamburger', 'nashi']) {
    const pool = drawRandomDeckPool(randomSeed(12));
    const id = Object.keys(pool)[0];
    pool[id]--;
    if (!pool[id]) delete pool[id];
    pool[excluded] = 1;
    assert.equal(isValidRandomDeckPool(pool), true);
  }
});

test('saved random deck must consist of 30 drawn cards within drawn quantities', () => {
  const pool = drawRandomDeckPool(randomSeed(12));
  const deck = {};
  let remaining = DECK_SIZE;
  for (const [id, count] of Object.entries(pool)) {
    const chosen = Math.min(count, remaining);
    if (chosen) deck[id] = chosen;
    remaining -= chosen;
    if (!remaining) break;
  }
  assert.ok(normalizeDeck(deck));
  assert.equal(isValidRandomDeckPool(pool, deck), true);
  const singleId = Object.keys(pool).find((id) => pool[id] === 1);
  assert.ok(singleId);
  assert.equal(isValidRandomDeckPool(pool, { ...deck, [singleId]: 2 }), false);
  assert.equal(isValidRandomDeckPool({ ...pool, joyboy: 1 }), false);
  assert.equal(isValidRandomDeckPool(pool, {}), false);
  assert.equal(isValidRandomDeckPool(null, deck), false);
});
