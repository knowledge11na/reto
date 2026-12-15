import {
  STANDARD_DECK, STANDARD_CARD_POOL,
  VILLAINS_DECK, VILLAINS_CARD_POOL,
  REVOLUTIONARY_DECK, REVOLUTIONARY_CARD_POOL,
  WORLD_DECK, WORLD_CARD_POOL,
  KID_DECK, KID_CARD_POOL,
  PRISONER_DECK, PRISONER_CARD_POOL,
  SHABONDY_DECK, SHABONDY_CARD_POOL,
  WALRUS_DECK, WALRUS_CARD_POOL,
  SHANDIA_DECK, SHANDIA_CARD_POOL,
} from './tcgCards.js';

export const INITIAL_DECKS = [
  { id: 'standard', name: 'スタンダードデッキ', cards: STANDARD_DECK, allowedCards: STANDARD_CARD_POOL, fixed: true },
  { id: 'villains', name: 'ヴィランズデッキ', cards: VILLAINS_DECK, allowedCards: VILLAINS_CARD_POOL, fixed: true },
  { id: 'revolutionary', name: '革命軍デッキ', cards: REVOLUTIONARY_DECK, allowedCards: REVOLUTIONARY_CARD_POOL, fixed: true },
  { id: 'world', name: '世界会議デッキ', cards: WORLD_DECK, allowedCards: WORLD_CARD_POOL, fixed: true },
  { id: 'kid', name: 'キッド海賊団デッキ', cards: KID_DECK, allowedCards: KID_CARD_POOL, fixed: true },
  { id: 'prisoner', name: '囚人デッキ', cards: PRISONER_DECK, allowedCards: PRISONER_CARD_POOL, fixed: true },
  { id: 'shabondy', name: 'シャボン舞う諸島デッキ', cards: SHABONDY_DECK, allowedCards: SHABONDY_CARD_POOL, fixed: true },
  { id: 'walrus', name: 'セイウチの学校デッキ', cards: WALRUS_DECK, allowedCards: WALRUS_CARD_POOL, fixed: true },
  { id: 'shandia', name: 'シャンディアデッキ', cards: SHANDIA_DECK, allowedCards: SHANDIA_CARD_POOL, fixed: true },
];
