import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import {
  ALL_DECK_CARDS, CARD_DEFS, DECK_SIZE, MAX_COPIES, normalizeDeck,
  STANDARD_DECK, VILLAINS_DECK, REVOLUTIONARY_DECK, WORLD_DECK, KID_DECK,
  PRISONER_DECK, SHABONDY_DECK, WALRUS_DECK, SHANDIA_DECK,
} from '../lib/tcgCards.js';
import {
  addChoiceCards, CHOICE_REROLLS, CHOICE_ROUNDS, choiceRoundRules, drawChoiceOptions, rerollChoiceOptions,
} from '../lib/tcgChoiceDeck.js';

const INITIAL_DECKS = [
  STANDARD_DECK, VILLAINS_DECK, REVOLUTIONARY_DECK, WORLD_DECK, KID_DECK,
  PRISONER_DECK, SHABONDY_DECK, WALRUS_DECK, SHANDIA_DECK,
];

function randomSeed(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

test('all 20 choices respect their cost ranges and build a valid 30-card deck', () => {
  const excluded = new Set(['ジョイボーイ', 'ハン・バーガー', 'ナシ', 'タラッサ・ルーカス']);
  const mariRounds = new Set();
  for (let seed = 0; seed < 500; seed++) {
    const random = randomSeed(seed);
    let deck = {};
    for (let round = 1; round <= CHOICE_ROUNDS; round++) {
      const options = drawChoiceOptions(round, deck, random);
      assert.equal(options.length, 2);
      const expected = round <= 5 ? [[1, 4, round <= 3 ? 2 : 1]]
        : round <= 10 ? [[5, 7, round <= 7 ? 2 : 1]]
          : round <= 15 ? [[1, 4, 1], [5, 7, 1]]
            : round <= 17 ? [[8, 9, 1]]
              : round === 18 ? [[9, 10, 1]] : [[-Infinity, Infinity, 1]];
      for (const option of options) {
        assert.equal(option.length, expected.length);
        if (round >= 11 && round <= 15) {
          assert.ok(INITIAL_DECKS.some((initial) => option.every(({ id }) => Object.hasOwn(initial, id))));
        }
        for (let i = 0; i < option.length; i++) {
          const { id, count } = option[i];
          const def = CARD_DEFS[id];
          if (id === 'mari') mariRounds.add(round >= 11 && round <= 15 ? 'paired' : 'single');
          const [min, max, quantity] = expected[i];
          assert.ok(!def.hidden && !excluded.has(def.name));
          assert.ok(def.cost >= min && def.cost <= max);
          assert.equal(count, quantity);
          const already = Object.entries(deck).reduce((sum, [key, n]) => sum + (CARD_DEFS[key].name === def.name ? n : 0), 0);
          assert.ok(already + count <= MAX_COPIES);
        }
      }
      for (let i = 0; i < expected.length; i++) {
        assert.notEqual(CARD_DEFS[options[0][i].id].name, CARD_DEFS[options[1][i].id].name);
      }
      deck = addChoiceCards(deck, options[seed % 2]);
    }
    assert.equal(Object.values(deck).reduce((sum, count) => sum + count, 0), DECK_SIZE);
    assert.ok(normalizeDeck(deck));
  }
  assert.deepEqual(mariRounds, new Set(['single', 'paired']));
});

test('paired choices exclude names already at the copy limit', () => {
  for (let seed = 0; seed < 100; seed++) {
    const options = drawChoiceOptions(11, { buggy: 3, enel: 3 }, randomSeed(seed));
    assert.ok(options.flat().every(({ id }) => ![CARD_DEFS.buggy.name, CARD_DEFS.enel.name].includes(CARD_DEFS[id].name)));
  }
});

test('rerolls redraw the current round without changing its deck and stop after two uses', () => {
  const cards = { buggy: 3, enel: 3 };
  const original = {
    round: 11,
    cards,
    options: drawChoiceOptions(11, cards, randomSeed(1)),
    rerollsRemaining: CHOICE_REROLLS,
    name: 'choice',
  };
  const first = rerollChoiceOptions(original, randomSeed(2));
  assert.equal(first.rerollsRemaining, 1);
  assert.equal(first.round, 11);
  assert.deepEqual(first.cards, cards);
  assert.deepEqual(first.options, drawChoiceOptions(11, cards, randomSeed(2)));
  assert.equal(original.rerollsRemaining, 2);

  const lastRound = { ...first, round: 20 };
  const second = rerollChoiceOptions(lastRound, randomSeed(3));
  assert.equal(second.rerollsRemaining, 0);
  assert.equal(second.round, 20);
  assert.deepEqual(second.cards, cards);
  assert.deepEqual(second.options, drawChoiceOptions(20, cards, randomSeed(3)));
  assert.throws(() => rerollChoiceOptions(second), /残り回数/);
});

test('a failed reroll leaves the remaining uses and choices unchanged', () => {
  const choice = {
    round: 11,
    cards: Object.fromEntries(ALL_DECK_CARDS.map((id) => [id, MAX_COPIES])),
    options: [[{ id: 'buggy', count: 1 }], [{ id: 'enel', count: 1 }]],
    rerollsRemaining: 2,
  };
  assert.throws(() => rerollChoiceOptions(choice), /組み合わせが不足/);
  assert.equal(choice.rerollsRemaining, 2);
  assert.deepEqual(choice.options, [[{ id: 'buggy', count: 1 }], [{ id: 'enel', count: 1 }]]);
});

test('paired choices fail explicitly when no eligible initial-deck pairs remain', () => {
  const deck = Object.fromEntries(ALL_DECK_CARDS.map((id) => [id, MAX_COPIES]));
  assert.throws(() => drawChoiceOptions(11, deck, () => 0), /組み合わせが不足/);
});

test('cards without sufficient remaining copies cannot be offered', () => {
  for (let seed = 0; seed < 100; seed++) {
    const options = drawChoiceOptions(1, { hanap: 2, dorobou: 3 }, randomSeed(seed));
    assert.ok(options.flat().every(({ id }) => id !== 'hanap' && id !== 'dorobou'));
  }
  assert.throws(() => choiceRoundRules(0));
  assert.throws(() => choiceRoundRules(21));
});
