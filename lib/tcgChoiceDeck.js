import { ALL_DECK_CARDS, CARD_DEFS, MAX_COPIES } from './tcgCards.js';
import { isRandomDeckCard } from './tcgRandomDeck.js';
import { INITIAL_DECKS } from './tcgInitialDecks.js';

export const CHOICE_ROUNDS = 20;
export const CHOICE_REROLLS = 2;

export function choiceRoundRules(round) {
  if (!Number.isInteger(round) || round < 1 || round > CHOICE_ROUNDS) {
    throw new Error('選択回数が不正です。');
  }
  if (round <= 5) return [{ min: 1, max: 4, count: round <= 3 ? 2 : 1 }];
  if (round <= 10) return [{ min: 5, max: 7, count: round <= 7 ? 2 : 1 }];
  if (round <= 15) return [{ min: 1, max: 4, count: 1 }, { min: 5, max: 7, count: 1 }];
  if (round <= 17) return [{ min: 8, max: 9, count: 1 }];
  if (round === 18) return [{ min: 9, max: 10, count: 1 }];
  return [{ min: -Infinity, max: Infinity, count: 1 }];
}

export function drawChoiceOptions(round, deck, random = Math.random) {
  const names = new Map();
  for (const [id, count] of Object.entries(deck)) {
    const name = CARD_DEFS[id]?.name;
    if (!name || !Number.isInteger(count) || count < 0) throw new Error('デッキの内容が不正です。');
    names.set(name, (names.get(name) || 0) + count);
  }
  const rules = choiceRoundRules(round);
  if (rules.length === 2) {
    const pairs = new Map();
    for (const initialDeck of INITIAL_DECKS) {
      const candidates = (rule) => Object.keys(initialDeck.cards).filter((id) =>
        isRandomDeckCard(id) && CARD_DEFS[id].cost >= rule.min && CARD_DEFS[id].cost <= rule.max &&
        (names.get(CARD_DEFS[id].name) || 0) + rule.count <= MAX_COPIES
      );
      const low = candidates(rules[0]);
      const high = candidates(rules[1]);
      for (const first of low) for (const second of high) {
        if (CARD_DEFS[first].name !== CARD_DEFS[second].name) {
          pairs.set(`${first}:${second}`, [
            { id: first, count: rules[0].count },
            { id: second, count: rules[1].count },
          ]);
        }
      }
    }
    const candidates = [...pairs.values()];
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }
    for (const first of candidates) {
      const others = candidates.filter((pair) =>
        CARD_DEFS[pair[0].id].name !== CARD_DEFS[first[0].id].name &&
        CARD_DEFS[pair[1].id].name !== CARD_DEFS[first[1].id].name
      );
      if (others.length) return [first, others[Math.floor(random() * others.length)]];
    }
    throw new Error('同じ初期デッキから選択できるカードの組み合わせが不足しています。');
  }
  const options = [[], []];
  for (const { min, max, count } of rules) {
    const candidates = ALL_DECK_CARDS.filter((id) => {
      const card = CARD_DEFS[id];
      return isRandomDeckCard(id) && card.cost >= min && card.cost <= max &&
        (names.get(card.name) || 0) + count <= MAX_COPIES;
    });
    const first = Math.floor(random() * candidates.length);
    if (!candidates[first]) throw new Error('選択できるカードが不足しています。');
    const firstId = candidates[first];
    const others = candidates.filter((id) => CARD_DEFS[id].name !== CARD_DEFS[firstId].name);
    const secondId = others[Math.floor(random() * others.length)];
    if (!secondId) throw new Error('選択できるカードが不足しています。');
    options[0].push({ id: firstId, count });
    options[1].push({ id: secondId, count });
  }
  return options;
}

export function addChoiceCards(deck, option) {
  const next = { ...deck };
  for (const { id, count } of option) next[id] = (next[id] || 0) + count;
  return next;
}

export function rerollChoiceOptions(choice, random = Math.random) {
  if (!Number.isInteger(choice.rerollsRemaining) || choice.rerollsRemaining <= 0) {
    throw new Error('再抽選の残り回数がありません。');
  }
  return {
    ...choice,
    options: drawChoiceOptions(choice.round, choice.cards, random),
    rerollsRemaining: choice.rerollsRemaining - 1,
  };
}
