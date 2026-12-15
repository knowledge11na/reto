import { ALL_DECK_CARDS, CARD_DEFS, DECK_SIZE, MAX_COPIES } from './tcgCards.js';

export const RANDOM_POOL_SIZE = 40;
const RANDOM_EXCLUDED_NAMES = new Set(
  ['joyboy', 'hamburger', 'nashi', 'tarassa'].map((id) => CARD_DEFS[id].name)
);

export function isRandomDeckCard(id) {
  return Boolean(CARD_DEFS[id] && !CARD_DEFS[id].hidden && !RANDOM_EXCLUDED_NAMES.has(CARD_DEFS[id].name));
}

export function drawRandomDeckPool(random = Math.random) {
  const cards = ALL_DECK_CARDS.filter(isRandomDeckCard)
    .flatMap((id) => Array(MAX_COPIES).fill(id));
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  const pool = {};
  const names = new Map();
  let total = 0;
  for (const id of cards) {
    const name = CARD_DEFS[id].name;
    if ((names.get(name) || 0) >= MAX_COPIES) continue;
    pool[id] = (pool[id] || 0) + 1;
    names.set(name, (names.get(name) || 0) + 1);
    if (++total === RANDOM_POOL_SIZE) return pool;
  }
  throw new Error('抽選対象のカードが不足しています。');
}

export function isValidRandomDeckPool(pool, deck) {
  if (!pool || typeof pool !== 'object' || Array.isArray(pool)) return false;
  const eligible = new Set(ALL_DECK_CARDS);
  const names = new Map();
  let total = 0;
  for (const [id, count] of Object.entries(pool)) {
    if (!eligible.has(id) || CARD_DEFS[id].name === CARD_DEFS.joyboy.name ||
        !Number.isInteger(count) || count < 1 || count > MAX_COPIES) return false;
    const name = CARD_DEFS[id].name;
    names.set(name, (names.get(name) || 0) + count);
    if (names.get(name) > MAX_COPIES) return false;
    total += count;
  }
  return total === RANDOM_POOL_SIZE &&
    (!deck || (Object.values(deck).reduce((sum, count) => sum + count, 0) === DECK_SIZE &&
      Object.entries(deck).every(([id, count]) => Number.isInteger(count) && count > 0 && count <= (pool[id] || 0))));
}
