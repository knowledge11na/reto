// file: tcgMode.js
// ONE PIECE TCG（仮）のオンライン対戦サーバー処理
// server.js から setupTcgMode(io) を呼ぶ
import {
  CARD_DEFS,
  ACTIVE_CARDS,
  MUGICHA_GENRES,
  DESTROY_DRAW_CARDS,
  COST_FIRST,
  COST_SECOND,
  INITIAL_LIFE,
  LIFE_HP,
  INITIAL_HAND,
  BOARD_SIZE,
  QUIZ_MS,
  STANDARD_DECK,
  VILLAINS_DECK,
  REVOLUTIONARY_DECK,
  WORLD_DECK,
  KID_DECK,
  PRISONER_DECK,
  SHABONDY_DECK,
  WALRUS_DECK,
  SHANDIA_DECK,
  WORLD_CARD_POOL,
  normalizeDeck,
} from './lib/tcgCards.js';
import { makeQuestion, ALL_GENRES } from './lib/tcgQuestions.js';
import { loadTagQuestion } from './lib/tcgTagQuestions.js';

const games = new Map();
let IO = null;

class GameError extends Error {}

const fail = (msg) => {
  throw new GameError(msg);
};

const rnd = (n) => Math.floor(Math.random() * n);

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function askDiscard(game, owner, title, cb, drawAfter = 2) {
  const P = game.players[owner];
  if (!P.hand.length) {
    addLog(game, `${game.seats[owner].name} は手札がなく、捨てるカードを選べなかった。`);
    cb(false);
    return;
  }
  const pending = {
    kind: 'discard',
    owner,
    title,
    options: P.hand.map(({ id, defId }) => ({ id, defId, name: CARD_DEFS[defId].name })),
    deadline: Date.now() + QUIZ_MS,
    drawAfter,
    cb,
  };
  game.pending = pending;
  armTimer(game, pending, () => {
    game.pending = null;
    addLog(game, `${game.seats[owner].name} はカードを捨てなかった。`);
    cb(false);
  });
}

function resolveDiscard(game, pending, cardId) {
  const player = game.players[pending.owner];
  if (pending.source === 'trash') {
    const picked = cardId ? pending.options.find((o) => o.id === cardId) : null;
    if (cardId && !picked) fail('そのカードは選べません。');
    clearTimeout(game.timer);
    game.pending = null;
    pending.cb(picked ? { id: picked.id, defId: picked.defId } : null);
    return;
  }
  const card = player.hand.find((c) => c.id === cardId);
  if (!card || !pending.options.some((option) => option.id === cardId)) fail('そのカードは捨てられません。');
  clearTimeout(game.timer);
  game.pending = null;
  player.hand = player.hand.filter((c) => c.id !== cardId);
  if (card.defId !== 'verse') player.trash.push({ id: card.id, defId: card.defId });
  addLog(game, `${game.seats[pending.owner].name} は ${CARD_DEFS[card.defId].name} を${card.defId === 'verse' ? '除外した' : '捨てた'}。`);
  if (pending.drawAfter > 0) {
    const drawn = draw(game, pending.owner, pending.drawAfter);
    addLog(game, `${game.seats[pending.owner].name} はカードを${drawn}枚引いた。`);
  }
  pending.cb(true);
}

// ===== ゲーム生成 =====
function createGame(roomId, questionLoader = loadTagQuestion) {
  return {
    roomId,
    questionLoader,
    seats: [null, null],
    players: [],
    phase: 'waiting', // waiting | playing | finished
    current: 0,
    first: 0,
    pending: null,
    combat: null,
    timer: null,
    log: [],
    seq: 0,
    winner: null,
    flash: null,
    flashSeq: 0,
    cleanup: null,
  };
}

function modifyTempPower(game, owner, c, amount) {
  if (amount < 0 && game.players[owner].shMooseProtection) {
    addLog(game, `${CARD_DEFS[c.defId].name} はパワーマイナス効果を受けない。`);
    return;
  }
  c.temp += amount;
  addLog(game, `${CARD_DEFS[c.defId].name} のパワーが${amount > 0 ? '+' : ''}${amount}（現在 ${currentPower(c)}）。`);
  if (currentPower(c) <= 0) destroy(game, owner, c);
}

function newId(game) {
  game.seq += 1;
  return game.seq;
}

function addLog(game, text) {
  game.log.push(text);
  if (game.log.length > 60) game.log.shift();
}

// ジョイボーイは常にデッキの一番下に置く
const shuffleKeepBottom = (cards) => [
  ...shuffle(cards.filter((c) => c.defId !== 'joyboy')),
  ...cards.filter((c) => c.defId === 'joyboy'),
];

function createPlayerState(game, deckSpec) {
  const cards = [];
  for (const [defId, n] of Object.entries(deckSpec || STANDARD_DECK)) {
    for (let i = 0; i < n; i++) cards.push({ id: newId(game), defId });
  }
  const joy = cards.filter((c) => c.defId === 'joyboy').length;
  const deck = shuffleKeepBottom(cards);
  return {
    life: INITIAL_LIFE,
    lifeHp: LIFE_HP,
    deck: deck.slice(INITIAL_HAND + joy),
    hand: deck.slice(0, INITIAL_HAND + joy),
    joy,
    board: [],
    trash: [],
    powerMods: [],
    turns: 0,
    cost: 0,
    maxCost: 0,
  };
}

function startGame(game) {
  game.players = game.seats.map((s) => createPlayerState(game, s.deck));
  game.first = null;
  game.current = null;
  game.phase = 'playing';
  game.winner = null;
  addLog(game, '対戦開始！ 先攻・後攻を決める前に、初手を1回引き直せます。');
  askMulligan(game, 0);
}

function askMulligan(game, owner) {
  const pending = {
    kind: 'mulligan',
    owner,
    ms: 30000,
    deadline: Date.now() + 30000,
    cb: (redraw) => {
      const P = game.players[owner];
      if (redraw) {
        const handSize = P.hand.length;
        const deck = shuffleKeepBottom([...P.deck, ...P.hand]);
        P.hand = deck.slice(0, handSize);
        P.deck = deck.slice(handSize);
      }
      addLog(game, `${game.seats[owner].name} は初手を${redraw ? '引き直した' : '維持した'}。`);
      if (owner === 0) askMulligan(game, 1);
      else chooseFirstPlayer(game);
    },
  };
  game.pending = pending;
  armTimer(game, pending, () => {
    game.pending = null;
    pending.cb(false);
  });
}

function chooseFirstPlayer(game) {
  const chooser = rnd(2);
  addLog(game, `ランダムで ${game.seats[chooser].name} が先攻・後攻を選びます。`);
  const decide = (first) => {
    game.first = first;
    addLog(game, `先攻は ${game.seats[first].name} です。`);
    startTurn(game, first);
  };
  const pending = { kind: 'order', owner: chooser, ms: 30000, deadline: Date.now() + 30000, cb: decide, chooser };
  game.pending = pending;
  armTimer(game, pending, () => {
    game.pending = null;
    decide(chooser);
  });
}

// ===== 基本操作 =====
const power = (c) =>
  CARD_DEFS[c.defId].power + c.bonus + c.turnTemp + c.temp + (c.joy || 0)
  - (c.powerMods || []).reduce((total, mod) => total + mod.amount, 0)
  + (c.powerBuffs || []).reduce((total, buff) => total + buff.amount, 0);

const currentPower = power;

const isBlocker = (c) => !!CARD_DEFS[c.defId].blocker || !!c.blockBuff;

function applyPowerDebuff(game, sourceOwner, sourceId, targetId, amount, expires = null) {
  const found = findChar(game, targetId);
  if (!found) return;
  if (game.players[found.pi].shMooseProtection) {
    addLog(game, `${CARD_DEFS[found.c.defId].name} はパワーマイナス効果を受けない。`);
    return;
  }
  if (game.current === sourceOwner && found.pi !== sourceOwner) {
    amount += game.players[sourceOwner].debuffBoost || 0;
  }
  found.c.powerMods.push({
    amount,
    sourceOwner,
    sourceId,
    expiresOwner: expires?.owner ?? null,
    expiresTurn: expires?.turn ?? null,
  });
  addLog(
    game,
    `${CARD_DEFS[found.c.defId].name} のパワーが${amount}下がった（現在 ${currentPower(found.c)}）。`
  );
  if (currentPower(found.c) <= 0) destroy(game, found.pi, found.c);
}

function applyPowerBuff(game, sourceOwner, sourceId, targetId, amount, expires) {
  const found = findChar(game, targetId);
  if (!found) return;
  found.c.powerBuffs.push({
    amount,
    sourceOwner,
    sourceId,
    expiresOwner: expires.owner,
    expiresTurn: expires.turn,
  });
  addLog(game, `${CARD_DEFS[found.c.defId].name} のパワーが${amount}上がった（現在 ${currentPower(found.c)}）。`);
}

function recoverRested(game, owner, predicate = () => true) {
  const targets = game.players[owner].board.filter((c) => c.rested && predicate(c));
  for (const c of targets) c.rested = false;
  if (targets.length) addLog(game, `${targets.map((c) => CARD_DEFS[c.defId].name).join('、')} が回復した。`);
}

function chooseRestedAlly(game, owner, defId, title, cb = () => {}) {
  const options = game.players[owner].board
    .filter((c) => c.rested && c.defId === defId)
    .map((c) => c.id);
  askChoose(game, owner, title, options, (id) => {
    const target = id && findChar(game, id);
    if (target) {
      target.c.rested = false;
      addLog(game, `${CARD_DEFS[target.c.defId].name} が回復した。`);
    }
    cb();
  });
}

function findChar(game, id) {
  for (let pi = 0; pi < 2; pi++) {
    const c = game.players[pi].board.find((x) => x.id === id);
    if (c) return { pi, c };
  }
  return null;
}

function newChar(card, slot, P) {
  return {
    id: card.id,
    defId: card.defId,
    slot,
    rested: false,
    bonus: 0,
    joy: P.joy || 0,
    temp: 0,
    turnTemp: 0,
    powerMods: [],
    powerBuffs: [],
    haste: false,
    summonedOn: P.turns,
    abilityUsed: false,
    benthamAttackUsed: false,
    genresUsed: [],
  };
}

function bounce(game, found) {
  const { pi, c } = found;
  const P = game.players[pi];
  P.board = P.board.filter((x) => x.id !== c.id);
  P.hand.push({ id: c.id, defId: baseId(c.defId) });
  addLog(game, `${CARD_DEFS[c.defId].name} が手札に戻った。`);
}

function healLife(game, pi, n) {
  const P = game.players[pi];
  P.lifeHp = Math.min(LIFE_HP, P.lifeHp + n);
  addLog(game, `${game.seats[pi].name} のライフ耐久力が${n}回復した（${P.lifeHp}/${LIFE_HP}）。`);
}

function gainCost(game, pi, n) {
  const P = game.players[pi];
  P.cost = Math.min(P.maxCost, P.cost + n);
  addLog(game, `${game.seats[pi].name} のコストが回復した（${P.cost}/${P.maxCost}）。`);
}

function hasOnBoard(game, pi, ...defIds) {
  return game.players[pi].board.some((c) => defIds.includes(c.defId));
}

const verses = (game, pi) => game.players[pi].board.filter((c) => c.defId === 'verse');

function addVersesToHand(game, pi, count) {
  for (let i = 0; i < count; i++) game.players[pi].hand.push({ id: newId(game), defId: 'verse' });
  addLog(game, `${game.seats[pi].name} はヴァース${count}枚を手札に加えた。`);
}

function placeVerse(game, pi) {
  putOnBoard(game, pi, { id: newId(game), defId: 'verse' }, '効果', 'verse');
}

function offerVerse(game, pi, done = () => {}) {
  askEffectChoice(game, pi, 'ヴァースを場に出しますか？', [
    { id: 'summon', label: '場に出す' }, { id: 'skip', label: '出さない' },
  ], (choice) => {
    if (choice === 'summon') {
      placeVerse(game, pi);
      (game.afterQueue ||= []).push(done);
    } else done();
  });
}

function spendVerses(game, pi, count, done) {
  const selected = [];
  const choose = () => {
    const turnNo = game.players[0].turns + game.players[1].turns;
    const available = verses(game, pi).filter((c) => !selected.includes(c.id) && !(c.indestructibleThroughTurn >= turnNo));
    askChoose(game, pi, `破壊するヴァースを選んでください（${selected.length + 1}/${count}）`, available.map((c) => c.id), (id) => {
      if (!id) { done(false); return; }
      selected.push(id);
      if (selected.length < count) { choose(); return; }
      for (const verseId of selected) destroy(game, pi, findChar(game, verseId).c);
      done(true);
    });
  };
  choose();
}

const boardCost = (game, pi) => game.players[pi].board.reduce((sum, c) => sum + CARD_DEFS[c.defId].cost, 0);

function saulEffect(game, owner, card, cont) {
  askSeq(game, owner, [['tag:エルバフ'], ['tag:エルバフ']], 'サウロ：正解1問につき相手のダウンしていないキャラのパワー-1', (results) => {
    const amount = results.filter(Boolean).length;
    if (amount) {
      const expiry = { owner: game.current, turn: game.players[game.current].turns };
      for (const target of [...game.players[1 - owner].board]) {
        if (!target.rested) applyPowerDebuff(game, owner, card.id, target.id, amount, expiry);
      }
    }
    cont();
  });
}

function summonMma(game, pi, ids) {
  if (!ids.length) return;
  const [defId, ...rest] = ids;
  askEffectChoice(game, pi, `${CARD_DEFS[defId].name}を場に出しますか？`, [
    { id: 'summon', label: '場に出す' }, { id: 'skip', label: '出さない' },
  ], (choice) => {
    if (choice === 'summon') {
      putOnBoard(game, pi, { id: newId(game), defId }, '効果', 'mma');
      (game.afterQueue ||= []).push(() => summonMma(game, pi, rest));
    } else summonMma(game, pi, rest);
  });
}

function chooseOpp(game, owner, title, filter, cb) {
  const options = game.players[1 - owner].board.filter(filter).map((x) => x.id);
  askChoose(game, owner, title, options, (id) => cb(id ? findChar(game, id) : null));
}

function pickAlly(game, owner, title, filter, cb) {
  const options = game.players[owner].board.filter(filter).map((x) => x.id);
  askChoose(game, owner, title, options, (id) => {
    const t = id && findChar(game, id);
    if (t) cb(t);
  });
}

function addTurnTemp(game, owner, c, amount) {
  if (amount < 0 && game.players[owner].shMooseProtection) {
    addLog(game, `${CARD_DEFS[c.defId].name} はパワーマイナス効果を受けない。`);
    return;
  }
  c.turnTemp += amount;
  addLog(game, `${CARD_DEFS[c.defId].name} のパワーがこのターン中${amount > 0 ? '+' : ''}${amount}（現在 ${currentPower(c)}）。`);
  if (currentPower(c) <= 0) destroy(game, owner, c);
}

function checkWorldWin(game, pi) {
  const kinds = new Set(
    game.players[pi].trash.map((t) => t.defId).filter((id) => WORLD_CARD_POOL.includes(id))
  );
  if (kinds.size >= 20) {
    finishGame(game, pi, `トラッシュに世界の王達が${kinds.size}種類`);
  } else {
    addLog(game, `トラッシュの世界の王達は${kinds.size}種類（20種類で勝利）。`);
  }
}

// お互いのキャラ1体ずつ（片方のみも可）を相手ターン終了時までパワー-1
function pairDebuff(game, pi, source, rounds) {
  if (rounds <= 0 || game.phase !== 'playing') return;
  const opp = 1 - pi;
  const expires = { owner: opp, turn: game.players[opp].turns + 1 };
  const mine = game.players[pi].board.map((x) => x.id);
  askChoose(game, pi, 'パワー-1にする味方キャラを選んでください（スキップ可）', mine, (myId) => {
    if (myId) applyPowerDebuff(game, pi, source.id, myId, 1, expires);
    const theirs = game.players[opp].board.map((x) => x.id);
    askChoose(game, pi, 'パワー-1にする相手キャラを選んでください（スキップ可）', theirs, (oppId) => {
      if (oppId) applyPowerDebuff(game, pi, source.id, oppId, 1, expires);
      pairDebuff(game, pi, source, rounds - 1);
    });
  });
}

function draw(game, pi, n) {
  const P = game.players[pi];
  let drawn = 0;
  for (let i = 0; i < n; i++) {
    if (!P.deck.length) break;
    P.hand.push(P.deck.shift());
    drawn += 1;
  }
  return drawn;
}

function startTurn(game, pi) {
  const P = game.players[pi];
  P.turns += 1;
  const schedule = pi === game.first ? COST_FIRST : COST_SECOND;
  P.maxCost = Math.min(10, schedule[Math.min(P.turns - 1, schedule.length - 1)] + (P.joy || 0));
  P.cost = P.maxCost;
  P.commonUsed = false;
  P.commonUses = 0;
  P.commonLimit = 1;
  P.debuffBoost = 0;
  for (const c of P.board) {
    if (c.noRecover) c.noRecover = false;
    else c.rested = false;
    c.abilityUsed = false;
    c.benthamAttackUsed = false;
  }
  game.current = pi;

  // 先攻の最初のターンは山札から引かない
  const skipDraw = pi === game.first && P.turns === 1;
  if (!skipDraw) draw(game, pi, 1);

  addLog(game, `${game.seats[pi].name} のターン（コスト ${P.maxCost}）${skipDraw ? '※先攻は最初のターンはドローなし' : ''}`);
}

const baseId = (defId) => CARD_DEFS[defId].revertTo || defId;

// バトル・効果で破壊されたとき（破壊時効果）。場の押し出し交換は破壊ではない
const ON_DESTROY = new Set(['pankuta', 'goen', 'anzen', 'shLaki', 'shChiya']);

function destroy(game, pi, c, sourceOwner = null) {
  if (sourceOwner !== null && sourceOwner !== pi && game.players[pi].shMooseProtection) {
    addLog(game, `${CARD_DEFS[c.defId].name} は相手キャラの効果では破壊されない。`);
    return false;
  }
  const turnNo = game.players[0].turns + game.players[1].turns;
  if (c.indestructibleThroughTurn >= turnNo) {
    addLog(game, `${CARD_DEFS[c.defId].name} はこのターン破壊されない。`);
    return false;
  }
  const P = game.players[pi];
  P.board = P.board.filter((x) => x.id !== c.id);
  if (c.defId !== 'verse') P.trash.push({ id: c.id, defId: baseId(c.defId) });
  addLog(game, `${CARD_DEFS[c.defId].name} が破壊された${c.defId === 'verse' ? '（ゲームから除外）' : ''}。`);
  if (ON_DESTROY.has(c.defId) || DESTROY_DRAW_CARDS.has(c.defId)) {
    (game.afterQueue ||= []).push(() => runDestroyTrigger(game, pi, c));
  }
  return true;
}

function flushAfterQueue(game) {
  while (game.phase === 'playing' && !game.pending && game.afterQueue?.length) {
    game.afterQueue.shift()();
  }
}

function destroyOwn(game, pi, title, filter, cb) {
  const options = game.players[pi].board.filter(filter).map((x) => x.id);
  askChoose(game, pi, title, options, (id) => {
    const t = id && findChar(game, id);
    cb(t ? destroy(game, t.pi, t.c) : false);
  });
}

// トラッシュからカードを1枚選ぶ（選ばない場合は null）
function pickTrash(game, owner, title, filter, cb) {
  const options = game.players[owner].trash
    .filter((t) => filter(t))
    .map(({ id, defId }) => ({ id, defId, name: CARD_DEFS[defId].name }));
  if (!options.length) {
    addLog(game, '対象になるトラッシュのカードがなかった。');
    cb(null);
    return;
  }
  const pending = {
    kind: 'discard',
    source: 'trash',
    skippable: true,
    owner,
    title,
    options,
    deadline: Date.now() + QUIZ_MS,
    drawAfter: 0,
    cb,
  };
  game.pending = pending;
  armTimer(game, pending, () => {
    game.pending = null;
    cb(null);
  });
}

function placeFromTrash(game, pi, card) {
  const P = game.players[pi];
  P.trash = P.trash.filter((t) => t.id !== card.id);
  (game.afterQueue ||= []).push(() => putOnBoard(game, pi, { id: card.id, defId: card.defId }, 'トラッシュ'));
}

// 手札のカードを1枚選ぶ（コスト軽減などの対象選択用。選ばない場合は null）
function pickHand(game, owner, title, cb) {
  const options = game.players[owner].hand.map(({ id, defId }) => ({ id, defId, name: CARD_DEFS[defId].name }));
  if (!options.length) {
    addLog(game, '対象になる手札がなかった。');
    cb(null);
    return;
  }
  const pending = {
    kind: 'discard',
    source: 'trash',
    skippable: false,
    owner,
    title,
    options,
    deadline: Date.now() + QUIZ_MS,
    drawAfter: 0,
    cb,
  };
  game.pending = pending;
  armTimer(game, pending, () => {
    game.pending = null;
    cb(null);
  });
}

// 山札から指定カードを1枚手札に加える
function searchDeck(game, pi, defId) {
  const P = game.players[pi];
  const i = P.deck.findIndex((x) => x.defId === defId);
  if (i === -1) {
    addLog(game, `山札に ${CARD_DEFS[defId].name} がなかった。`);
    return false;
  }
  const [card] = P.deck.splice(i, 1);
  P.hand.push(card);
  P.deck = shuffleKeepBottom(P.deck);
  addLog(game, `${game.seats[pi].name} は山札の ${CARD_DEFS[defId].name} を手札に加えた。`);
  return true;
}

// 手札／トラッシュの指定カードを自分で選んで場に出す。スキップなら何もしない
function offerPlace(game, pi, title, defIds, zones = ['hand', 'trash']) {
  (game.afterQueue ||= []).push(() => {
    const P = game.players[pi];
    const list = [];
    if (zones.includes('hand')) list.push(...P.hand.filter((c) => defIds.includes(c.defId)).map((c) => ({ ...c, from: 'hand' })));
    if (zones.includes('trash')) list.push(...P.trash.filter((c) => defIds.includes(c.defId)).map((c) => ({ ...c, from: 'trash' })));
    if (!list.length) {
      addLog(game, `${title.split('：')[0]}：場に出せるカードがなかった。`);
      return;
    }
    const options = list.map(({ id, defId }) => ({ id, defId, name: CARD_DEFS[defId].name }));
    const pending = {
      kind: 'discard',
      source: 'trash',
      skippable: true,
      owner: pi,
      title,
      options,
      deadline: Date.now() + QUIZ_MS,
      drawAfter: 0,
      cb: (picked) => {
        const src = picked && list.find((x) => x.id === picked.id);
        if (!src) {
          addLog(game, `${game.seats[pi].name} は場に出さなかった。`);
          return;
        }
        if (src.from === 'hand') {
          P.hand = P.hand.filter((c) => c.id !== src.id);
          (game.afterQueue ||= []).push(() => putOnBoard(game, pi, { id: src.id, defId: src.defId }, '手札', 'hand'));
        } else {
          P.trash = P.trash.filter((t) => t.id !== src.id);
          (game.afterQueue ||= []).push(() => putOnBoard(game, pi, { id: src.id, defId: src.defId }, 'トラッシュ', 'trash'));
        }
      },
    };
    game.pending = pending;
    armTimer(game, pending, () => {
      game.pending = null;
      pending.cb(null);
    });
  });
}

const effCost = (c) => Math.max(0, CARD_DEFS[c.defId].cost - (c.costDown || 0));

function trashToHand(game, pi, card) {
  const P = game.players[pi];
  P.trash = P.trash.filter((t) => t.id !== card.id);
  P.hand.push({ id: card.id, defId: card.defId });
  addLog(game, `${game.seats[pi].name} はトラッシュの ${CARD_DEFS[card.defId].name} を手札に加えた。`);
}

function runDestroyTrigger(game, pi, c) {
  const name = CARD_DEFS[c.defId].name;
  switch (c.defId) {
    case 'shLaki':
      ask(game, pi, ['tag'], `${name}：正解でヴァースを場に出せる`, (ok) => {
        if (ok) offerVerse(game, pi);
      });
      return;
    case 'shChiya':
      ask(game, pi, ['tag'], `${name}：正解でヴァース2枚を手札に加える`, (ok) => {
        if (ok) addVersesToHand(game, pi, 2);
      });
      return;
    case 'pankuta':
      ask(game, pi, ['image'], `${name}：破壊時、正解で相手のライフに2ダメージ`, (ok) => {
        if (ok) damageLife(game, 1 - pi, 2);
      });
      return;
    case 'goen':
      ask(game, pi, ['hobby', 'hate', 'season'], `${name}：破壊時、正解でカードを2枚引く`, (ok) => {
        if (!ok) return;
        const n = draw(game, pi, 2);
        addLog(game, `${game.seats[pi].name} はカードを${n}枚引いた。`);
      });
      return;
    case 'anzen':
      ask(game, pi, ['between'], `${name}：破壊時、正解でトラッシュからコスト3以下のキャラを場に出す`, (ok) => {
        if (!ok) return;
        pickTrash(game, pi, '場に出すキャラ（コスト3以下）を選んでください', (t) => CARD_DEFS[t.defId].cost <= 3, (card) => {
          if (card) placeFromTrash(game, pi, card);
        });
      });
      return;
    default:
      if (DESTROY_DRAW_CARDS.has(c.defId)) {
        askSeq(game, pi, [ALL_GENRES, ALL_GENRES], `${name}：破壊時、両方正解でカードを1枚引く`, (res) => {
          if (!res.every(Boolean)) return;
          const n = draw(game, pi, 1);
          addLog(game, `${game.seats[pi].name} はカードを${n}枚引いた。`);
        });
      }
  }
}

function checkWin(game) {
  if (game.phase !== 'playing') return true;
  for (let pi = 0; pi < 2; pi++) {
    if (game.players[pi].life <= 0) {
      finishGame(game, 1 - pi, 'ライフが0になった');
      return true;
    }
  }
  return false;
}

function finishGame(game, winner, reason) {
  game.phase = 'finished';
  game.winner = winner;
  game.pending = null;
  game.combat = null;
  clearTimeout(game.timer);
  addLog(game, `${game.seats[winner].name} の勝利！（${reason}）`);
}

// ===== クイズ =====
function armTimer(game, pending, onTimeout) {
  clearTimeout(game.timer);
  game.timer = setTimeout(() => {
    if (game.pending !== pending) return;
    try {
      onTimeout();
    } catch (e) {
      console.error('[tcg] timeout error', e);
    }
    settle(game);
  }, (pending.ms || QUIZ_MS) + (pending.strictDeadline ? 0 : 1500));
}

function quizMs(game, owner) {
  const until = game.players[owner].shortUntil;
  return until && game.players[owner].turns <= until ? 20000 : QUIZ_MS;
}

function ask(game, owner, genres, title, cb, step = null) {
  const auto = !!game.seats[owner]?.cpu && game.cpuQuizAccuracy != null;
  const invert = !!game.seats[owner]?.cpu && !auto;
  const answerer = invert ? 1 - owner : owner;
  const start = (q, isTag) => {
    const ms = auto ? 10000 : isTag ? QUIZ_MS : quizMs(game, answerer);
    const pending = {
      kind: 'quiz',
      owner: answerer,
      invert,
      auto,
      title: invert ? `【CPUの効果】${title} ／ あなたが不正解だと成功、正解すると失敗` : title,
      genre: q.label,
      lines: q.lines,
      ms,
      strictDeadline: auto || isTag,
      quizId: game.quizSeq = (game.quizSeq || 0) + 1,
      deadline: Date.now() + ms,
      q,
      cb,
      step,
    };
    game.pending = pending;
    armTimer(game, pending, () => {
      if (auto) resolveQuiz(game, pending, '', false, Math.random() < game.cpuQuizAccuracy / 100);
      else resolveQuiz(game, pending, '', true);
    });
  };
  const remaining = shuffle(genres);
  const next = () => {
    while (remaining.length) {
      const genre = remaining.shift();
      if (genre === 'tag' || genre.startsWith('tag:')) {
        const tag = genre === 'tag' ? '空島' : genre.slice(4);
        const loading = { kind: 'loading', owner: -1, title: `タグ【${tag}】の問題を読み込み中` };
        game.pending = loading;
        game.questionLoader(tag, (game.usedQ ||= new Map())).then((q) => {
          if (game.pending !== loading || game.phase !== 'playing') return;
          game.pending = null;
          if (q) start(q, true);
          else next();
          settle(game);
        }, (error) => {
          console.error('[tcg] タグ問題の取得に失敗しました:', error);
          if (game.pending !== loading || game.phase !== 'playing') return;
          game.pending = null;
          addLog(game, `タグ【${tag}】の問題取得に失敗しました。`);
          cb(false);
          settle(game);
        });
        return;
      }
      const q = makeQuestion(genre, (game.usedQ ||= new Map()));
      if (q) {
        start(q, false);
        return;
      }
    }
    addLog(game, '出題できる問題がありませんでした（データ不足）。');
    cb(false);
  };
  next();
}

function askSeq(game, owner, specs, title, done) {
  const results = [];
  const next = (i) => {
    if (i >= specs.length) {
      done(results);
      return;
    }
    ask(
      game,
      owner,
      specs[i],
      title,
      (ok) => {
        results.push(ok);
        next(i + 1);
      },
      specs.length > 1 ? `${i + 1}/${specs.length}` : null
    );
  };
  next(0);
}

function resolveQuiz(game, pending, text, timeout, autoResult = null) {
  const auto = typeof autoResult === 'boolean';
  const ok = auto ? autoResult : !timeout && pending.q.check(text);
  game.pending = null;
  clearTimeout(game.timer);
  game.flashSeq += 1;
  game.flash = {
    seq: game.flashSeq,
    owner: pending.owner,
    ok,
    timeout: !!timeout,
    auto,
    genre: pending.genre,
    reveal: pending.q.reveal,
  };
  addLog(
    game,
    `【${pending.genre}】${game.seats[pending.owner].name}：${timeout ? '時間切れ' : ok ? '正解！' : '不正解'}` +
      `（${auto ? '自動判定' : `回答：${timeout ? 'なし' : (Array.isArray(text) ? text.join(' / ') : String(text ?? '')).trim().slice(0, 40) || 'なし'}`} ／ 答え：${pending.q.reveal}）`
  );
  pending.cb(pending.invert ? !ok : ok);
}

function askChoose(game, owner, title, options, cb) {
  if (!options.length) {
    cb(null);
    return;
  }
  const pending = { kind: 'choose', owner, title, options, deadline: Date.now() + QUIZ_MS, cb };
  game.pending = pending;
  armTimer(game, pending, () => {
    game.pending = null;
    cb(null);
  });
}

function askEffectChoice(game, owner, title, options, cb) {
  const pending = { kind: 'effectChoice', owner, title, options, deadline: Date.now() + QUIZ_MS, cb };
  game.pending = pending;
  armTimer(game, pending, () => {
    game.pending = null;
    cb(null);
  });
}

function loseLife(game, target, n, done = () => {}) {
  const P = game.players[target];
  P.life = Math.max(0, P.life - n);
  P.lifeHp = LIFE_HP;
  addLog(game, `${game.seats[target].name} のライフが${n}減った！（残り${P.life}）`);
  if (checkWin(game)) {
    done();
    return;
  }
  ask(game, target, ALL_GENRES, 'ライフ減少ボーナス：正解でカードを2枚引く', (ok) => {
    if (ok) {
      const n2 = draw(game, target, 2);
      addLog(game, `${game.seats[target].name} はカードを${n2}枚引いた。`);
    }
    done();
  });
}

// ライフ1つにつき耐久力 LIFE_HP。1回の攻撃で減るライフは最大1で、余剰ダメージは次のライフに持ち越さない
function damageLife(game, target, dmg, done = () => {}) {
  const P = game.players[target];
  P.lifeHp -= dmg;
  if (P.lifeHp > 0) {
    addLog(game, `${game.seats[target].name} のライフに${dmg}ダメージ！（耐久力 残り${P.lifeHp}/${LIFE_HP}）`);
    done();
    return;
  }
  loseLife(game, target, 1, done);
}

// ===== 戦闘 =====
function resolveBattle(game, att, attOwner, def, defOwner, noKill = false) {
  if (!findChar(game, att.id) || !findChar(game, def.id)) {
    revertHyogoro(game, att);
    game.combat = null;
    return;
  }
  const a = currentPower(att);
  const d = currentPower(def);
  const an = CARD_DEFS[att.defId].name;
  const dn = CARD_DEFS[def.defId].name;
  addLog(game, `バトル：${an}(${a}) VS ${dn}(${d})`);

  const lost = [];
  const kill = (owner, c, other, otherOwner) => {
    if (destroy(game, owner, c)) lost.push({ c, owner, other, otherOwner });
  };

  if (a > d) {
    kill(defOwner, def, att, attOwner);
  } else if (a < d) {
    if (!noKill) kill(attOwner, att, def, defOwner);
    else addLog(game, `${dn} は相手を破壊できない。`);
  } else {
    kill(defOwner, def, att, attOwner);
    if (!noKill) kill(attOwner, att, def, defOwner);
  }
  att.temp = 0;
  def.temp = 0;
  revertHyogoro(game, att);
  game.combat = null;
  diveTriggers(game, lost);
}

function diveTriggers(game, lost) {
  const next = lost.find((l) => l.c.defId === 'dive');
  if (!next || game.phase !== 'playing') return;
  const rest = lost.filter((l) => l !== next);
  ask(game, next.owner, ['hint'], 'ダイブ：正解でバトルした相手キャラを破壊', (ok) => {
    if (ok && findChar(game, next.other.id)) destroy(game, next.otherOwner, next.other, next.owner);
    diveTriggers(game, rest);
  });
}

function failAttack(game, att) {
  addLog(game, `${CARD_DEFS[att.defId].name} の攻撃は失敗した。`);
  att.temp = 0;
  revertHyogoro(game, att);
  game.combat = null;
}

function resolveDirect(game, att, attOwner) {
  game.combat = null;
  const dmg = power(att);
  att.temp = 0;
  revertHyogoro(game, att);
  damageLife(game, 1 - attOwner, dmg);
}

function revertHyogoro(game, att) {
  if (att.defId !== 'hyogoro2') return;
  att.defId = 'hyogoro';
  const found = findChar(game, att.id);
  if (found) {
    addLog(game, 'ヒョウ五郎が変身前に戻った。');
    if (power(att) <= 0) destroy(game, found.pi, att);
  }
}

// ブロックされなかった場合の攻撃解決（ライフ直接 or 攻撃対象キャラとのバトル）
function resolveUnblocked(game, att, attOwner) {
  const cb = game.combat;
  if (!cb) return;
  if (cb.target === 'player') {
    resolveDirect(game, att, attOwner);
    return;
  }
  const hit = findChar(game, cb.target);
  if (!hit) {
    revertHyogoro(game, att);
    game.combat = null;
    return;
  }
  defendTrigger(game, hit.pi, hit.c, 'defend', (noKill) => {
    resolveBattle(game, att, attOwner, hit.c, hit.pi, noKill);
  });
}

function afterAttackTriggers(game) {
  const cb = game.combat;
  if (!cb) return;
  const found = findChar(game, cb.attId);
  if (!found) {
    game.combat = null;
    return;
  }
  const att = found.c;
  const attOwner = found.pi;
  const defOwner = 1 - attOwner;

  // ライフ攻撃でもキャラ攻撃でも、ダウンしていないブロッカー（攻撃対象以外）でブロックできる
  const blockers = cb.unblockable
    ? []
    : game.players[defOwner].board.filter(
        (c) => isBlocker(c) && !c.rested && c.id !== cb.target && !att.untargetable
      );
  if (!blockers.length) {
    resolveUnblocked(game, att, attOwner);
    return;
  }
  const pending = {
    kind: 'block',
    owner: defOwner,
    options: blockers.map((c) => c.id),
    attId: att.id,
    deadline: Date.now() + QUIZ_MS,
  };
  game.pending = pending;
  armTimer(game, pending, () => {
    game.pending = null;
    addLog(game, 'ブロックしなかった。');
    resolveUnblocked(game, att, attOwner);
  });
}

// 防御側（攻撃された／ブロックした）のカード効果
function defendTrigger(game, owner, c, role, cont) {
  switch (c.defId) {
    case 'shGenbo':
      if (role !== 'block' || !verses(game, owner).length) break;
      ask(game, owner, ['tag'], 'ゲンボウ：ヴァース1枚につきパワー+2', (ok) => {
        if (ok) c.temp += 2 * verses(game, owner).length;
        cont(false);
      });
      return;
    case 'saul':
      if (role !== 'block') break;
      saulEffect(game, owner, c, () => cont(false));
      return;
    case 'mmaMother':
      if (role !== 'block') break;
      ask(game, owner, ['before'], 'かあちゃん：正解でパワー+2', (ok) => {
        if (ok) c.temp += 2;
        cont(false);
      });
      return;
    case 'vergo':
    case 'kuma':
    case 'namida': {
      if (role !== 'block') break;
      const tags = { vergo: 'パンクハザード', kuma: 'エッグヘッド', namida: 'ワノ国' };
      ask(game, owner, [`tag:${tags[c.defId]}`], `${CARD_DEFS[c.defId].name}：ブロック時効果`, (ok) => {
        if (!ok) {
          cont(false);
          return;
        }
        if (c.defId === 'namida') {
          pickTrash(game, owner, '場に出すコスト3以下のキャラを選んでください', (t) => t.defId !== 'namida' && CARD_DEFS[t.defId].cost <= 3, (card) => {
            if (!card) {
              cont(false);
              return;
            }
            placeFromTrash(game, owner, card);
            game.afterQueue.push(() => cont(false));
          });
        } else {
          chooseOpp(game, owner, c.defId === 'kuma' ? '手札に戻す相手キャラを選んでください' : 'パワーを-1する相手キャラを選んでください',
            (target) => c.defId !== 'kuma' || power(target) < power(c), (target) => {
              if (target) {
                if (c.defId === 'kuma') bounce(game, target);
                else applyPowerDebuff(game, owner, c.id, target.c.id, 1);
              }
              cont(false);
            });
        }
      });
      return;
    }
    case 'sbDias':
      if (role !== 'block') break;
      ask(game, owner, ['number'], 'デビル・ディアス：正解でパワー+1、不正解でパワー-1', (ok) => {
        modifyTempPower(game, owner, c, ok ? 1 : -1);
        if (!findChar(game, c.id)) {
          game.combat = null;
          return;
        }
        cont(false);
      });
      return;
    case 'sbByron':
      if (role !== 'block') break;
      ask(game, owner, ['hobby', 'hate', 'season'], 'バイロン：正解でカードを1枚引く', (ok) => {
        if (ok) {
          const n = draw(game, owner, 1);
          addLog(game, `${game.seats[owner].name} はカードを${n}枚引いた。`);
        }
        cont(false);
      });
      return;
    case 'sbLacuba':
      if (role !== 'block') break;
      ask(game, owner, ['image'], 'ラキューバ：正解でトラッシュからカードを1枚手札に戻す', (ok) => {
        if (!ok) {
          cont(false);
          return;
        }
        pickTrash(game, owner, '手札に戻すカードを選んでください', () => true, (card) => {
          if (card) trashToHand(game, owner, card);
          cont(false);
        });
      });
      return;
    case 'sbReilly':
      askSeq(game, owner, [['wazaKanji'], ['between'], ['hint']], 'レイリー：3問正解でパワー上昇＆シャクヤクを場に出す', (res) => {
        if (res.every(Boolean)) reillyBonus(game, owner, c);
        cont(false);
      });
      return;
    case 'kinoko':
      if (role !== 'block') break;
      ask(game, owner, ['ship'], 'キノコ：正解で味方1体を破壊し、カードを2枚引く', (ok) => {
        if (!ok) {
          cont(false);
          return;
        }
        destroyOwn(game, owner, '破壊する味方キャラを選んでください', () => true, (done) => {
          if (done) {
            const n = draw(game, owner, 2);
            addLog(game, `${game.seats[owner].name} はカードを${n}枚引いた。`);
          }
          cont(false);
        });
      });
      return;
    case 'doha':
      if (role !== 'block') break;
      ask(game, owner, ['hobby', 'hate', 'season'], 'ドーハ：正解で味方1体を破壊してもよい。破壊したら相手キャラ全体パワー-1', (ok) => {
        if (!ok) {
          cont(false);
          return;
        }
        destroyOwn(game, owner, '破壊する味方キャラを選んでください（スキップ可）', () => true, (done) => {
          if (done) {
            const opp = 1 - owner;
            const expires = { owner: opp, turn: game.players[opp].turns };
            for (const t of [...game.players[opp].board]) applyPowerDebuff(game, owner, c.id, t.id, 1, expires);
          }
          cont(false);
        });
      });
      return;
    case 'hack':
      ask(game, owner, ['fish'], 'ハック：正解でパワー+1、不正解でパワー-1', (ok) => {
        modifyTempPower(game, owner, c, ok ? 1 : -1);
        if (!findChar(game, c.id)) {
          game.combat = null;
          return;
        }
        cont(false);
      });
      return;
    case 'morley':
      if (role !== 'block') break;
      askSeq(game, owner, [['hint'], ['hint']], 'モーリー：両方正解でこのターン破壊されない', (res) => {
        if (res.every(Boolean)) {
          c.indestructibleThroughTurn = game.players[0].turns + game.players[1].turns;
          addLog(game, 'モーリーはこのターン破壊されない。');
        }
        cont(false);
      });
      return;
    case 'zori':
      ask(game, owner, ['subBetween'], 'ロロノア・ゾロ：正解でパワー+2', (ok) => {
        if (ok) c.temp += 2;
        cont(false);
      });
      return;
    case 'chappy':
      if (role !== 'block') break;
      ask(game, owner, ['direction'], 'トニートニー・チョッパー：正解でパワー+3（相手を破壊できない）', (ok) => {
        if (ok) c.temp += 3;
        cont(ok);
      });
      return;
    case 'riesen':
      if (role !== 'block') break;
      ask(game, owner, ['ship'], 'フランキー：正解でパワー+3', (ok) => {
        if (ok) c.temp += 3;
        cont(false);
      });
      return;
    case 'doflamingo':
      if (role !== 'block') break;
      askSeq(game, owner, [['between'], ['hint']], 'ドフラミンゴ：両方正解で相手キャラをダウン', (res) => {
        if (!res.every(Boolean)) {
          cont(false);
          return;
        }
        const options = game.players[1 - owner].board.map((x) => x.id);
        askChoose(game, owner, 'ダウンさせる相手キャラを選んでください', options, (id) => {
          const target = id && findChar(game, id);
          if (target) {
            target.c.rested = true;
            addLog(game, `${CARD_DEFS[target.c.defId].name} がダウンした。`);
          }
          cont(false);
        });
      });
      return;
    case 'creek':
      if (role !== 'block') break;
      ask(game, owner, ['hobby', 'hate', 'season'], 'クリーク：正解で相手のパワー2以下のキャラを破壊', (ok) => {
        if (!ok) {
          cont(false);
          return;
        }
        const options = game.players[1 - owner].board.filter((x) => currentPower(x) <= 2).map((x) => x.id);
        askChoose(game, owner, '破壊する相手キャラ（パワー2以下）を選んでください', options, (id) => {
          const target = id && findChar(game, id);
          if (target) destroy(game, target.pi, target.c, owner);
          cont(false);
        });
      });
      return;
    case 'neptune':
      if (role !== 'block') break;
      ask(game, owner, ['subKanji', 'subBetween'], 'ネプチューン：正解で相手のコスト3以下のキャラ1体を手札に戻す', (ok) => {
        if (!ok) {
          cont(false);
          return;
        }
        chooseOpp(game, owner, '手札に戻す相手キャラ（コスト3以下）を選んでください', (x) => CARD_DEFS[x.defId].cost <= 3, (t) => {
          if (t) bounce(game, t);
          cont(false);
        });
      });
      return;
    case 'pump':
      if (role !== 'block') break;
      ask(game, owner, ['subBetween'], 'ポンプ：正解で相手のライフ耐久力に2ダメージ', (ok) => {
        if (!ok) {
          cont(false);
          return;
        }
        damageLife(game, 1 - owner, 2, () => {
          if (game.phase === 'playing') cont(false);
        });
      });
      return;
    case 'gig':
      if (role !== 'block') break;
      askSeq(game, owner, [['yobikata'], ['direction']], 'ギグ：1問でも不正解ならこのキャラを破壊', (res) => {
        if (!res.every(Boolean)) destroy(game, owner, c);
        cont(false);
      });
      return;
    case 'dalton':
      if (role !== 'block') break;
      ask(game, owner, ['food'], 'ドルトン：正解でパワー+2', (ok) => {
        if (ok) c.temp += 2;
        cont(false);
      });
      return;
    case 'katakuri':
      if (role !== 'block') break;
      resolveKatakuriQuestions(game, owner, c, cont);
      return;
    default:
      break;
  }
  cont(false);
}

function reillyBonus(game, pi, c) {
  const n = game.players[pi].hand.length;
  c.temp += n;
  addLog(game, `レイリーのパワーが手札の枚数分（+${n}）上がった（現在 ${currentPower(c)}）。`);
  offerPlace(game, pi, 'レイリー：場に出すシャクヤクを選んでください（スキップ可）', ['sbShakuyaku']);
}

const ATTACK_EFFECT_CARDS = new Set([
  'shKalgara', 'shSeto', 'shWyper', 'shLaki', 'shWarashi', 'shYotsubane', 'shMayushika',
  'kiba', 'ripley', 'saul', 'colon', 'blade', 'mmaLoki', 'mmaJormungandr',
  'hyogoro2', 'sbJudy', 'sbMinoruba', 'sbKairiken', 'sbMarine', 'sbReilly', 'sbShakuyaku2',
  'dobby', 'francois', 'shiki', 'kid', 'killer', 'heat', 'wire', 'emma', 'bubblegum',
  'uk', 'compo', 'mosh', 'gig', 'elizabello', 'sabo', 'hack', 'lindbergh', 'karasu',
  'gambo', 'jiron', 'hanap', 'hojiro', 'zori', 'mugicha5', 'vivi', 'crocodile', 'buggy',
  'foxy', 'katakuri', 'moria', 'magellan', 'hody', 'bentham',
]);
const TRANSFORM_ABILITIES = new Set(['bellet', 'sbShakuyaku', 'hyogoro']);
const canCopyOncePerTurn = (defId) =>
  ACTIVE_CARDS.has(defId) && defId !== 'beloBetty' && !TRANSFORM_ABILITIES.has(defId);

function attackTriggers(game, attOwner, att, cont, effectId = att.defId) {
  const cb = game.combat;
  switch (effectId) {
    case 'shKalgara':
    case 'shWyper':
      if (verses(game, attOwner).length < 2) { cont(); return; }
      askSeq(game, attOwner, [['tag'], ['tag']], `${CARD_DEFS[effectId].name}：両方正解でヴァース2枚を破壊`, (results) => {
        if (!results.every(Boolean)) { cont(); return; }
        spendVerses(game, attOwner, 2, (paid) => {
          if (!paid) { cont(); return; }
          if (effectId === 'shKalgara') {
            chooseOpp(game, attOwner, '破壊する相手キャラを選んでください', () => true, (target) => {
              if (target) destroy(game, target.pi, target.c, attOwner);
              att.rested = false;
              addLog(game, `${CARD_DEFS[att.defId].name} が回復した。`);
              cont();
            });
          } else {
            loseLife(game, 1 - attOwner, 1, () => {
              if (game.phase !== 'playing') return;
              damageLife(game, attOwner, 5, () => {
                if (game.phase === 'playing') cont();
              });
            });
          }
        });
      });
      return;
    case 'shSeto':
    case 'shLaki':
    case 'shWarashi':
    case 'shYotsubane':
    case 'shMayushika':
      ask(game, attOwner, ['tag'], `${CARD_DEFS[effectId].name}：攻撃時効果`, (ok) => {
        if (!ok) { cont(); return; }
        if (effectId === 'shSeto') {
          addVersesToHand(game, attOwner, 1);
          searchDeck(game, attOwner, 'shMoose');
          cont();
        } else if (effectId === 'shLaki') {
          offerVerse(game, attOwner, cont);
        } else if (effectId === 'shWarashi') {
          const expiry = { owner: game.current, turn: game.players[game.current].turns };
          const apply = (remaining) => {
            if (!remaining) { cont(); return; }
            chooseOpp(game, attOwner, 'パワー-1にする相手キャラを選んでください', () => true, (target) => {
              if (!target) { cont(); return; }
              applyPowerDebuff(game, attOwner, att.id, target.c.id, 1, expiry);
              apply(remaining - 1);
            });
          };
          apply(verses(game, attOwner).length);
        } else {
          spendVerses(game, attOwner, 1, (paid) => {
            if (!paid) { cont(); return; }
            chooseOpp(game, attOwner, '対象の相手キャラを選んでください', () => true, (target) => {
              if (target) {
                if (effectId === 'shYotsubane') applyPowerDebuff(game, attOwner, att.id, target.c.id, 3, { owner: game.current, turn: game.players[game.current].turns });
                else target.c.rested = true;
              }
              cont();
            });
          });
        }
      });
      return;
    case 'saul':
      saulEffect(game, attOwner, att, cont);
      return;
    case 'ripley':
      if (boardCost(game, attOwner) < 12) { cont(); return; }
    // Both effects target opposing blockers.
    case 'kiba':
    case 'blade':
    case 'mmaJormungandr':
    case 'mmaLoki': {
      const genre = effectId === 'mmaLoki' ? 'food' : effectId === 'mmaJormungandr' ? 'bounty' : 'tag:エルバフ';
      ask(game, attOwner, [genre], `${CARD_DEFS[effectId].name}：攻撃時効果`, (ok) => {
        if (!ok) { cont(); return; }
        chooseOpp(game, attOwner, '対象の相手キャラを選んでください',
          (target) => effectId === 'kiba' ? power(target) <= 4 || isBlocker(target)
            : effectId === 'ripley' || effectId === 'blade' ? isBlocker(target) : true,
          (target) => {
            if (target) {
              if (effectId === 'kiba' || effectId === 'ripley') destroy(game, target.pi, target.c, attOwner);
              else if (effectId === 'mmaLoki') target.c.abilityLocked = { owner: target.pi, turn: game.players[target.pi].turns + 1 };
              else target.c.rested = true;
            }
            cont();
          });
      });
      return;
    }
    case 'colon':
      ask(game, attOwner, ['tag:エルバフ'], 'コロン：正解でブロックされない', (ok) => {
        if (ok && game.combat) game.combat.unblockable = true;
        cont();
      });
      return;
    case 'bentham':
      if (att.benthamAttackUsed) {
        addLog(game, 'ベンサムの攻撃時効果はこのターンすでに使用済み。');
        cont();
        return;
      }
      att.benthamAttackUsed = true;
      ask(game, attOwner, ['tag:インペルダウン'], 'ベンサム：正解で相手キャラの効果を発動できる', (ok) => {
        if (!ok) {
          cont();
          return;
        }
        const opponents = game.players[1 - attOwner].board.filter((target) =>
          ATTACK_EFFECT_CARDS.has(target.defId) || canCopyOncePerTurn(target.defId));
        askChoose(game, attOwner, 'コピーする効果を持つ相手キャラを選んでください', opponents.map((target) => target.id), (id) => {
          const target = id && findChar(game, id);
          if (!target) {
            cont();
            return;
          }
          const sourceId = target.c.defId;
          const choices = [];
          if (ATTACK_EFFECT_CARDS.has(sourceId)) choices.push({ id: 'attack', label: '攻撃時効果' });
          if (canCopyOncePerTurn(sourceId)) choices.push({ id: 'active', label: 'ターンに1回の効果' });
          const use = (choice) => {
            if (!choice) {
              cont();
              return;
            }
            addLog(game, `ベンサムは ${CARD_DEFS[sourceId].name} の${choice === 'attack' ? '攻撃時' : '起動'}効果を使用する。`);
            if (choice === 'attack') attackTriggers(game, attOwner, att, cont, sourceId);
            else copyActiveEffect(game, attOwner, att, sourceId, cont);
          };
          if (choices.length === 1) use(choices[0].id);
          else askEffectChoice(game, attOwner, 'コピーする効果を選んでください', choices, use);
        });
      });
      return;
    case 'hyogoro2':
      askSeq(game, attOwner, [['tag:ワノ国'], ['tag:ワノ国']], 'ヒョウ五郎：正解1問ごとにパワー+1、2問不正解で攻撃失敗', (results) => {
        const correct = results.filter(Boolean).length;
        if (correct) addTurnTemp(game, attOwner, att, correct);
        if (correct === 0) failAttack(game, att);
        else cont();
      });
      return;
    case 'sbJudy':
      ask(game, attOwner, ['number'], 'ジュディ：正解で山札のマリィを1枚手札に加える', (ok) => {
        if (ok) searchDeck(game, attOwner, 'sbMarie');
        cont();
      });
      return;
    case 'sbMinoruba':
      ask(game, attOwner, ['age', 'height', 'food'], 'ミノルバ：正解で山札のカイリケンを1枚手札に加える', (ok) => {
        if (ok) searchDeck(game, attOwner, 'sbKairiken');
        cont();
      });
      return;
    case 'sbKairiken':
      ask(game, attOwner, ['hobby', 'hate', 'season'], 'カイリケン：正解でパワー+1（ミノルバが場にいれば次の相手ターン終了まで+2）', (ok) => {
        if (!ok) {
          cont();
          return;
        }
        if (hasOnBoard(game, attOwner, 'sbMinoruba')) {
          const opp = 1 - attOwner;
          applyPowerBuff(game, attOwner, att.id, att.id, 2, { owner: opp, turn: game.players[opp].turns + 1 });
        } else {
          addTurnTemp(game, attOwner, att, 1);
        }
        cont();
      });
      return;
    case 'sbMarine':
      ask(game, attOwner, ['fish'], 'マリン：不正解で攻撃失敗', (ok) => {
        if (ok) cont();
        else failAttack(game, att);
      });
      return;
    case 'sbReilly':
      askSeq(game, attOwner, [['wazaKanji'], ['between'], ['hint']], 'レイリー：0〜1問正解で攻撃失敗、3問正解でパワー上昇＆シャクヤクを場に出す', (res) => {
        const right = res.filter(Boolean).length;
        if (right < 2) {
          failAttack(game, att);
          return;
        }
        if (right === 3) reillyBonus(game, attOwner, att);
        cont();
      });
      return;
    case 'sbShakuyaku2':
      ask(game, attOwner, ['before'], 'シャクヤク：正解で手札かトラッシュのレイリーを場に出す', (ok) => {
        if (ok) offerPlace(game, attOwner, 'シャクヤク：場に出すレイリーを選んでください（スキップ可）', ['sbReilly']);
        cont();
      });
      return;
    case 'dobby':
      ask(game, attOwner, ['wazaKanji'], 'ドビー：正解で味方1体を破壊してもよい。破壊したら相手キャラ1体のパワー-2（永続）', (ok) => {
        if (!ok) {
          cont();
          return;
        }
        destroyOwn(game, attOwner, '破壊する味方キャラを選んでください（スキップ可）', () => true, (done) => {
          if (!done) {
            cont();
            return;
          }
          chooseOpp(game, attOwner, 'パワー-2（永続）にする相手キャラを選んでください', () => true, (t) => {
            if (t) applyPowerDebuff(game, attOwner, att.id, t.c.id, 2);
            cont();
          });
        });
      });
      return;
    case 'francois':
      ask(game, attOwner, ['personality'], 'フランソワ：正解でカードを3枚引き、2枚捨てる', (ok) => {
        if (!ok) {
          cont();
          return;
        }
        const n = draw(game, attOwner, 3);
        addLog(game, `${game.seats[attOwner].name} はカードを${n}枚引いた。`);
        askDiscard(game, attOwner, '捨てる手札を選んでください（1/2）', () => {
          askDiscard(game, attOwner, '捨てる手札を選んでください（2/2）', () => cont(), 0);
        }, 0);
      });
      return;
    case 'shiki':
      askSeq(game, attOwner, [['wazaKanji'], ['before']], 'シキ：両方正解で相手のパワー5以下のキャラを破壊（1問でも不正解で攻撃失敗）', (res) => {
        if (!res.every(Boolean)) {
          failAttack(game, att);
          return;
        }
        chooseOpp(game, attOwner, '破壊する相手キャラ（パワー5以下）を選んでください', (x) => currentPower(x) <= 5, (t) => {
          if (t) destroy(game, t.pi, t.c, attOwner);
          cont();
        });
      });
      return;
    case 'kid':
      askSeq(game, attOwner, [['wazaKanji'], ['wazaKanji']], 'キッド：両方正解で相手キャラ1体を破壊（1問でも不正解で攻撃失敗）', (res) => {
        if (!res.every(Boolean)) {
          failAttack(game, att);
          return;
        }
        chooseOpp(game, attOwner, '破壊する相手キャラを選んでください', () => true, (t) => {
          if (t) destroy(game, t.pi, t.c, attOwner);
          cont();
        });
      });
      return;
    case 'killer':
      ask(game, attOwner, ['subKanji'], 'キラー：不正解で攻撃失敗', (ok) => {
        if (ok) cont();
        else failAttack(game, att);
      });
      return;
    case 'heat':
      ask(game, attOwner, ['between'], 'ヒート：正解で相手のパワー3以下のキャラを破壊（不正解で攻撃失敗）', (ok) => {
        if (!ok) {
          failAttack(game, att);
          return;
        }
        chooseOpp(game, attOwner, '破壊する相手キャラ（パワー3以下）を選んでください', (x) => currentPower(x) <= 3, (t) => {
          if (t) destroy(game, t.pi, t.c, attOwner);
          cont();
        });
      });
      return;
    case 'wire':
      ask(game, attOwner, ['hobby', 'hate', 'season'], 'ワイヤー：正解で相手キャラ1体をダウン（不正解で攻撃失敗）', (ok) => {
        if (!ok) {
          failAttack(game, att);
          return;
        }
        chooseOpp(game, attOwner, 'ダウンさせる相手キャラを選んでください', (x) => !x.rested, (t) => {
          if (t) {
            t.c.rested = true;
            addLog(game, `${CARD_DEFS[t.c.defId].name} がダウンした。`);
          }
          cont();
        });
      });
      return;
    case 'emma':
      ask(game, attOwner, ['ship'], 'エマ：正解で相手のパワー5以下のキャラを手札に戻す（不正解で攻撃失敗）', (ok) => {
        if (!ok) {
          failAttack(game, att);
          return;
        }
        chooseOpp(game, attOwner, '手札に戻す相手キャラ（パワー5以下）を選んでください', (x) => currentPower(x) <= 5, (t) => {
          if (t) bounce(game, t);
          cont();
        });
      });
      return;
    case 'bubblegum':
      ask(game, attOwner, ['image'], 'バブルガム：不正解で攻撃失敗', (ok) => {
        if (ok) cont();
        else failAttack(game, att);
      });
      return;
    case 'uk':
      ask(game, attOwner, ['age', 'height', 'food', 'blood'], 'UK：正解でパワー+2（不正解で攻撃失敗＆破壊）', (ok) => {
        if (ok) {
          att.temp += 2;
          cont();
          return;
        }
        failAttack(game, att);
        destroy(game, attOwner, att);
      });
      return;
    case 'compo':
      ask(game, attOwner, ['between'], 'コンポ：不正解でこのキャラを破壊', (ok) => {
        if (ok) {
          cont();
          return;
        }
        failAttack(game, att);
        destroy(game, attOwner, att);
      });
      return;
    case 'mosh':
      ask(game, attOwner, ['before'], 'モッシュ：不正解で攻撃失敗＆破壊', (ok) => {
        if (ok) {
          cont();
          return;
        }
        failAttack(game, att);
        destroy(game, attOwner, att);
      });
      return;
    case 'gig':
      askSeq(game, attOwner, [['yobikata'], ['direction']], 'ギグ：1問でも不正解なら攻撃失敗＆破壊', (res) => {
        if (res.every(Boolean)) {
          cont();
          return;
        }
        failAttack(game, att);
        destroy(game, attOwner, att);
      });
      return;
    case 'elizabello':
      askSeq(game, attOwner, [['wazaKanji'], ['hint']], 'エリザベローⅡ世：両方正解で相手キャラ1体を破壊', (res) => {
        if (!res.every(Boolean)) {
          cont();
          return;
        }
        chooseOpp(game, attOwner, '破壊する相手キャラを選んでください', () => true, (t) => {
          if (t) destroy(game, t.pi, t.c, attOwner);
          cont();
        });
      });
      return;
    case 'sabo':
      ask(game, attOwner, ['wazaKanji'], 'サボ：正解で相手のライフ耐久力に2ダメージ', (ok) => {
        if (!ok) {
          cont();
          return;
        }
        damageLife(game, 1 - attOwner, 2, () => {
          if (game.phase === 'playing') cont();
        });
      });
      return;
    case 'hack':
      ask(game, attOwner, ['fish'], 'ハック：正解でパワー+1、不正解でパワー-1', (ok) => {
        modifyTempPower(game, attOwner, att, ok ? 1 : -1);
        cont();
      });
      return;
    case 'lindbergh':
      askSeq(game, attOwner, [['yobikata'], ['yobikata']], 'リンドバーグ：正解数に応じて相手キャラを破壊', (res) => {
        const correct = res.filter(Boolean).length;
        const maxCost = correct >= 2 ? 4 : correct === 1 ? 2 : 0;
        if (!maxCost) {
          cont();
          return;
        }
        const options = game.players[1 - attOwner].board
          .filter((target) => CARD_DEFS[target.defId].cost <= maxCost)
          .map((target) => target.id);
        askChoose(game, attOwner, `破壊する相手キャラ（コスト${maxCost}以下）を選んでください`, options, (id) => {
          const target = id && findChar(game, id);
          if (target) destroy(game, target.pi, target.c, attOwner);
          cont();
        });
      });
      return;
    case 'karasu':
      ask(game, attOwner, ['between'], 'カラス：正解で自身のパワー以下の相手キャラを破壊', (ok) => {
        if (!ok) {
          cont();
          return;
        }
        const options = game.players[1 - attOwner].board
          .filter((target) => currentPower(target) <= currentPower(att))
          .map((target) => target.id);
        askChoose(game, attOwner, '破壊する相手キャラを選んでください', options, (id) => {
          const target = id && findChar(game, id);
          if (target) destroy(game, target.pi, target.c, attOwner);
          cont();
        });
      });
      return;
    case 'gambo':
      ask(game, attOwner, ['yobikata'], 'ギャンボ：正解でリンドバーグを1体回復', (ok) => {
        if (ok) chooseRestedAlly(game, attOwner, 'lindbergh', '回復するリンドバーグを選んでください', cont);
        else cont();
      });
      return;
    case 'jiron':
      ask(game, attOwner, ['between'], 'ジロン：正解でカラスを1体回復', (ok) => {
        if (ok) chooseRestedAlly(game, attOwner, 'karasu', '回復するカラスを選んでください', cont);
        else cont();
      });
      return;
    case 'hanap':
      ask(game, attOwner, ['season', 'hobby', 'hate'], 'ウソップ：正解でパワー+2＆ブロックされない', (ok) => {
        if (ok) {
          att.temp += 2;
          cb.unblockable = true;
        }
        cont();
      });
      return;
    case 'hojiro':
      askSeq(game, attOwner, [['fish'], ['fish']], 'ジンベエ：2問正解でパワー+4', (res) => {
        if (res.every(Boolean)) att.temp += 4;
        cont();
      });
      return;
    case 'zori':
      ask(game, attOwner, ['subBetween'], 'ロロノア・ゾロ：正解でパワー+2', (ok) => {
        if (ok) att.temp += 2;
        cont();
      });
      return;
    case 'mugicha5':
      askSeq(
        game,
        attOwner,
        [['hint'], ['between'], ['wazaKanji']],
        'ルフィ（ギア・フィフス）：正解1問ごとにパワー+1（2問以上間違えると攻撃失敗）',
        (res) => {
          const right = res.filter(Boolean).length;
          if (3 - right >= 2) {
            addLog(game, 'ルフィ（ギア・フィフス）の攻撃は失敗した。');
            att.temp = 0;
            game.combat = null;
            return;
          }
          att.temp += right;
          cont();
        }
      );
      return;
    case 'vivi':
      ask(game, attOwner, ['between'], 'ネフェルタリ・ビビ：正解で相手のパワー3以下のキャラを破壊', (ok) => {
        if (!ok) {
          cont();
          return;
        }
        const options = game.players[1 - attOwner].board.filter((x) => power(x) <= 3).map((x) => x.id);
        askChoose(game, attOwner, '破壊する相手キャラ（パワー3以下）を選んでください', options, (id) => {
          const t = id && findChar(game, id);
          if (t) destroy(game, t.pi, t.c, attOwner);
          cont();
        });
      });
      return;
    case 'crocodile':
      ask(game, attOwner, ['wazaKanji'], 'クロコダイル：正解で相手キャラ1体のパワー-2', (ok) => {
        if (!ok) {
          cont();
          return;
        }
        const options = game.players[1 - attOwner].board.map((x) => x.id);
        askChoose(game, attOwner, 'パワーを下げる相手キャラを選んでください', options, (id) => {
          if (id) applyPowerDebuff(game, attOwner, att.id, id, 2, { owner: attOwner, turn: game.players[attOwner].turns });
          cont();
        });
      });
      return;
    case 'buggy':
      ask(game, attOwner, ['image'], 'バギー：正解で相手のパワー1以下のキャラを破壊', (ok) => {
        if (!ok) {
          cont();
          return;
        }
        const options = game.players[1 - attOwner].board.filter((x) => currentPower(x) <= 1).map((x) => x.id);
        askChoose(game, attOwner, '破壊する相手キャラ（パワー1以下）を選んでください', options, (id) => {
          const target = id && findChar(game, id);
          if (target) destroy(game, target.pi, target.c, attOwner);
          cont();
        });
      });
      return;
    case 'foxy':
      ask(game, attOwner, ['subBetween'], 'フォクシー：正解で相手キャラのパワー-1（次の相手ターン終了まで）', (ok) => {
        if (!ok) {
          cont();
          return;
        }
        const options = game.players[1 - attOwner].board.map((x) => x.id);
        askChoose(game, attOwner, 'パワーを下げる相手キャラを選んでください', options, (id) => {
          if (id) {
            const targetOwner = 1 - attOwner;
            applyPowerDebuff(game, attOwner, att.id, id, 1, {
              owner: targetOwner,
              turn: game.players[targetOwner].turns + 1,
            });
          }
          cont();
        });
      });
      return;
    case 'katakuri':
      resolveKatakuriQuestions(game, attOwner, att, cont);
      return;
    case 'moria':
      askSeq(game, attOwner, [['subBetween'], ['subBetween']], 'モリア：両方正解でパワー減少量分のライフダメージ', (res) => {
        if (!res.every(Boolean)) {
          cont();
          return;
        }
        const reduced = game.players[1 - attOwner].board.reduce(
          (sum, target) => sum + target.powerMods
            .filter((mod) => mod.sourceOwner === attOwner && mod.sourceId !== att.id)
            .reduce((n, mod) => n + mod.amount, 0),
          0
        );
        if (reduced) {
          damageLife(game, 1 - attOwner, reduced, () => {
            if (game.phase === 'playing') cont();
          });
        } else cont();
      });
      return;
    case 'magellan':
      ask(game, attOwner, ['personality'], 'マゼラン：正解で攻撃続行。不正解で自分のライフに3ダメージ', (ok) => {
        if (!ok) {
          game.combat = null;
          damageLife(game, attOwner, 3);
          return;
        }
        cont();
      });
      return;
    case 'hody':
      askSeq(game, attOwner, [['wazaKanji'], ['wazaKanji'], ['wazaKanji']], 'ホーディ：正解ごとにパワー+1、不正解ごとに自分のライフに1ダメージ', (res) => {
        const correct = res.filter(Boolean).length;
        const wrong = res.length - correct;
        att.temp += correct;
        if (wrong) {
          damageLife(game, attOwner, wrong, () => {
            if (game.phase === 'playing') cont();
          });
        }
        else cont();
      });
      return;
    default:
      cont();
  }
}

function resolveKatakuriQuestions(game, owner, card, cont) {
  askSeq(game, owner, [['subKanji'], ['before']], 'カタクリ：正解1問につき相手キャラのパワー-1（永続）', (res) => {
    const targets = res.map((ok) => ok);
    const applyNext = (i) => {
      if (i >= targets.length) {
        cont(false);
        return;
      }
      if (!targets[i]) {
        applyNext(i + 1);
        return;
      }
      const options = game.players[1 - owner].board.map((x) => x.id);
      askChoose(game, owner, 'パワーを永続で下げる相手キャラを選んでください', options, (id) => {
        if (id) applyPowerDebuff(game, owner, card.id, id, 1);
        applyNext(i + 1);
      });
    };
    applyNext(0);
  });
}

// ===== 起動効果 =====
function activateAbility(game, pi, charId, genre) {
  const P = game.players[pi];
  const c = P.board.find((x) => x.id === charId);
  if (!c) fail('そのキャラクターは場にいません。');
  if (c.abilityLocked) fail('このキャラクターは起動効果を使えません。');
  if (!ACTIVE_CARDS.has(c.defId)) fail('このカードに起動効果はありません。');
  if (c.defId === 'shBraham' && !verses(game, pi).length) fail('自分の場にヴァースが必要です。');
  if (c.defId !== 'beloBetty' && c.abilityUsed) fail('この効果はこのターンすでに使用しました。');
  if (CARD_DEFS[c.defId].restCost) {
    if (c.rested) fail('ダウン中のため使用できません。');
    c.rested = true;
    c.abilityUsed = true;
  }
  if (COPY_ABILITY.has(c.defId)) {
    c.abilityUsed = true;
    const options = P.board
      .filter((x) => x.id !== c.id && ACTIVE_CARDS.has(x.defId) && !NOT_COPYABLE.has(x.defId))
      .map((x) => x.id);
    if (!options.length) {
      addLog(game, `${CARD_DEFS[c.defId].name}：使用できる効果を持つ味方キャラがいなかった。`);
      return;
    }
    askChoose(game, pi, `${CARD_DEFS[c.defId].name}：使用する味方キャラの効果を選んでください`, options, (id) => {
      const src = id && P.board.find((x) => x.id === id);
      if (!src) return;
      addLog(game, `${CARD_DEFS[c.defId].name} は ${CARD_DEFS[src.defId].name} の効果を使用した。`);
      // 効果の使用者はこのキャラ。カード種別だけ対象のものに差し替える
      const proxy = Object.create(c, { defId: { value: src.defId, writable: true } });
      runAbility(game, pi, proxy, genre);
    });
    return;
  }
  runAbility(game, pi, c, genre);
}

const COPY_ABILITY = new Set(['rikudold', 'bandodecine']);
const NOT_COPYABLE = new Set(['rikudold', 'bandodecine', 'beloBetty', 'mugicha', 'hyogoro']);

function copyActiveEffect(game, pi, c, effectId, cont) {
  if (COPY_ABILITY.has(effectId)) {
    const options = game.players[pi].board.filter((target) =>
      target.id !== c.id && ACTIVE_CARDS.has(target.defId) && !NOT_COPYABLE.has(target.defId) &&
      !TRANSFORM_ABILITIES.has(target.defId)).map((target) => target.id);
    askChoose(game, pi, 'コピーする味方キャラの起動効果を選んでください', options, (id) => {
      const target = id && findChar(game, id);
      if (target) copyActiveEffect(game, pi, c, target.c.defId, cont);
      else cont();
    });
    return;
  }
  if (effectId === 'mugicha') {
    const labels = { age: '年齢', height: '身長', food: '好物', blood: '血液型' };
    const choices = MUGICHA_GENRES.filter((genre) => !c.genresUsed.includes(genre))
      .map((genre) => ({ id: genre, label: labels[genre] }));
    if (!choices.length) {
      addLog(game, 'ベンサムが使えるジャンルは残っていません。');
      cont();
      return;
    }
    askEffectChoice(game, pi, '出題ジャンルを選んでください', choices, (genre) => {
      if (genre) startCopiedActive(game, pi, c, effectId, genre, cont);
      else cont();
    });
    return;
  }
  startCopiedActive(game, pi, c, effectId, '', cont);
}

function startCopiedActive(game, pi, c, effectId, genre, cont) {
  const combat = game.combat;
  game.resumeCopiedAttack = () => {
    if (game.combat !== combat) return;
    if (!findChar(game, c.id)) {
      game.combat = null;
      return;
    }
    cont();
  };
  runAbility(game, pi, c, genre, effectId, true);
}

function runAbility(game, pi, c, genre, effectId = c.defId, ignoreRestCost = false) {
  const P = game.players[pi];
  const name = CARD_DEFS[effectId].name;
  const opp = 1 - pi;
  const turnExpiry = { owner: pi, turn: P.turns };
  const nextOppExpiry = () => ({ owner: opp, turn: game.players[opp].turns + 1 });

  switch (effectId) {
    case 'shCoburn':
    case 'shBraham':
    case 'shAisa':
    case 'shChief':
    case 'shMoose':
    case 'shHerb':
      if (effectId === 'shBraham' && !verses(game, pi).length) {
        addLog(game, `${name}：自分の場にヴァースがないため発動できない。`);
        return;
      }
      c.abilityUsed = true;
      ask(game, pi, ['tag'], `${name}：起動効果`, (ok) => {
        if (!ok) return;
        if (effectId === 'shCoburn') addVersesToHand(game, pi, verses(game, pi).length);
        else if (effectId === 'shAisa') addVersesToHand(game, pi, 1);
        else if (effectId === 'shChief') placeVerse(game, pi);
        else if (effectId === 'shHerb') {
          addVersesToHand(game, pi, 1);
          searchDeck(game, pi, 'shKalgara');
        } else if (effectId === 'shMoose') P.shMooseProtection = nextOppExpiry();
        else damageLife(game, opp, 2 * verses(game, pi).length);
      });
      return;
    case 'biblo':
    case 'ange':
    case 'ilva':
    case 'scald':
    case 'orab':
    case 'karin':
    case 'mag':
    case 'ronya':
    case 'bent':
    case 'johanna':
    case 'bjorn':
    case 'aegir': {
      c.abilityUsed = true;
      const summon = { scald: 'mmaNika', orab: 'mmaDraugr', karin: 'mmaThunder', mag: 'mmaLoki', bent: 'mmaMother', aegir: 'mmaJormungandr' };
      const count = ['ronya', 'johanna', 'bjorn'].includes(effectId) ? 2 : 1;
      askSeq(game, pi, Array.from({ length: count }, () => ['tag:エルバフ']), `${name}：起動効果`, (results) => {
        const correct = results.filter(Boolean).length;
        if (!correct) return;
        if (summon[effectId]) summonMma(game, pi, [summon[effectId]]);
        else if (effectId === 'johanna') summonMma(game, pi, correct === 2 ? ['mmaGhost', 'mmaThunder'] : ['mmaGhost']);
        else if (effectId === 'bjorn') summonMma(game, pi, correct === 2 ? ['mmaFenrir', 'mmaNidhogg'] : ['mmaFenrir']);
        else if (effectId === 'ronya' && correct === 2) {
          for (const target of game.players[opp].board) target.rested = true;
        } else if (effectId === 'biblo') {
          game.players[opp].quizGate = { owner: opp, turn: game.players[opp].turns + 1 };
        } else if (effectId === 'ange' || effectId === 'ilva') {
          chooseOpp(game, pi, '対象の相手キャラを選んでください', (target) => effectId === 'ilva' || isBlocker(target), (target) => {
            if (!target) return;
            if (effectId === 'ange') applyPowerDebuff(game, pi, c.id, target.c.id, 3, turnExpiry);
            else if (!target.c.blockBuff) target.c.blockBuff = turnExpiry;
          });
        }
      });
      return;
    }
    case 'mmaGhost':
    case 'mmaNidhogg':
      c.abilityUsed = true;
      ask(game, pi, [effectId === 'mmaGhost' ? 'bounty' : 'before'], `${name}：起動効果`, (ok) => {
        if (!ok) return;
        if (effectId === 'mmaGhost') c.untargetable = nextOppExpiry();
        else damageLife(game, opp, 3);
      });
      return;
    case 'frankyGeneral':
    case 'klabautermann':
    case 'orochi':
    case 'ginny':
    case 'beakRemark':
    case 'humphrey':
    case 'coffeeMonkeys':
    case 'hyogoro': {
      c.abilityUsed = true;
      const tags = {
        frankyGeneral: '3D2Y', klabautermann: 'W7、エニエス・ロビー', orochi: 'ワノ国',
        ginny: 'エッグヘッド', beakRemark: 'シャボンディ諸島', humphrey: 'シャボンディ諸島',
        coffeeMonkeys: 'シャボンディ諸島', hyogoro: 'ワノ国',
      };
      ask(game, pi, [`tag:${tags[effectId]}`], `${name}：起動効果`, (ok) => {
        if (!ok) return;
        switch (effectId) {
          case 'frankyGeneral':
            askChoose(game, pi, '破壊するキャラを選んでください',
              game.players.flatMap((player) => player.board.filter((target) => power(target) <= power(c)).map((target) => target.id)), (id) => {
              const target = id && findChar(game, id);
              if (target) destroy(game, target.pi, target.c, pi);
            });
            break;
          case 'klabautermann':
            offerPlace(game, pi, `${name}：場に出す船を選んでください（スキップ可）`, ['kavell', 'sloop']);
            break;
          case 'orochi':
            P.debuffBoost = (P.debuffBoost || 0) + 1;
            addLog(game, 'このターン、相手キャラへのパワー減少値が1増える。');
            break;
          case 'ginny':
            pickAlly(game, pi, '出たターンに攻撃できるキャラを選んでください', () => true, (target) => {
              target.c.haste = true;
              addLog(game, `${CARD_DEFS[target.c.defId].name} はこのターン攻撃できる。`);
            });
            break;
          case 'beakRemark':
            pickAlly(game, pi, 'パワーを上げる味方キャラを選んでください', () => true, (target) => {
              target.c.bonus += 1;
              addLog(game, `${CARD_DEFS[target.c.defId].name} のパワーが永続で+1された。`);
            });
            break;
          case 'humphrey':
            P.commonLimit = 2;
            P.commonUsed = (P.commonUses || 0) >= P.commonLimit;
            addLog(game, 'このターン「コストを支払う」を2回使える。');
            break;
          case 'coffeeMonkeys':
            recoverRested(game, pi, (target) => target.id === c.id);
            break;
          case 'hyogoro':
            if (findChar(game, c.id)) {
              c.defId = 'hyogoro2';
              addLog(game, `${name} が変身した！`);
            }
            break;
        }
      });
      return;
    }
    case 'kairo':
      c.abilityUsed = true;
      ask(game, pi, ['number'], `${name}：正解で自身を破壊し、トラッシュからキャラを場に出す`, (ok) => {
        if (!ok) return;
        destroy(game, pi, c);
        pickTrash(game, pi, '場に出すキャラ（コスト4以下）を選んでください', (t) => CARD_DEFS[t.defId].cost <= 4, (a) => {
          if (a) placeFromTrash(game, pi, a);
          pickTrash(game, pi, '場に出すキャラ（コスト2以下）を選んでください', (t) => CARD_DEFS[t.defId].cost <= 2, (b) => {
            if (b) placeFromTrash(game, pi, b);
          });
        });
      });
      return;
    case 'tsunokkov':
      c.abilityUsed = true;
      ask(game, pi, ['direction'], `${name}：正解で手札1枚を捨て、トラッシュから2枚手札に加える`, (ok) => {
        if (!ok) return;
        askDiscard(game, pi, '捨てる手札を選んでください', (done) => {
          if (!done) return;
          pickTrash(game, pi, '手札に加えるカードを選んでください（1/2）', () => true, (a) => {
            if (a) trashToHand(game, pi, a);
            pickTrash(game, pi, '手札に加えるカードを選んでください（2/2）', () => true, (b) => {
              if (b) trashToHand(game, pi, b);
            });
          });
        }, 0);
      });
      return;
    case 'usakkov':
      c.abilityUsed = true;
      ask(game, pi, ['bounty'], `${name}：正解で自身を破壊し、相手キャラ全員パワー-1（永続）`, (ok) => {
        if (!ok) return;
        destroy(game, pi, c);
        for (const t of [...game.players[opp].board]) applyPowerDebuff(game, pi, c.id, t.id, 1);
      });
      return;
    case 'bellet':
      c.abilityUsed = true;
      ask(game, pi, ['yobikata'], `${name}：正解で変身する`, (ok) => {
        if (!ok || !findChar(game, c.id)) return;
        c.defId = 'bellet2';
        addLog(game, `${name} が変身した！`);
      });
      return;
    case 'bellet2':
      c.abilityUsed = true;
      ask(game, pi, ['subBetween'], `${name}：正解でトラッシュからキャラを1体場に出してもよい`, (ok) => {
        if (!ok) return;
        pickTrash(game, pi, '場に出すキャラを選んでください（スキップ可）', () => true, (a) => {
          if (a) placeFromTrash(game, pi, a);
        });
      });
      return;
    case 'shiki':
      c.abilityUsed = true;
      ask(game, pi, ['between'], `${name}：正解で味方1体を破壊し、相手のライフに5ダメージ`, (ok) => {
        if (!ok) return;
        destroyOwn(game, pi, '破壊する味方キャラを選んでください', () => true, (done) => {
          if (done) damageLife(game, opp, 5);
        });
      });
      return;
    case 'hareji':
      c.abilityUsed = true;
      ask(game, pi, ['direction'], `${name}：正解で味方1体を破壊し、トラッシュから2枚手札に戻す`, (ok) => {
        if (!ok) return;
        destroyOwn(game, pi, '破壊する味方キャラを選んでください', () => true, (done) => {
          if (!done) return;
          pickTrash(game, pi, '手札に戻すカードを選んでください（1/2）', () => true, (a) => {
            if (a) trashToHand(game, pi, a);
            pickTrash(game, pi, '手札に戻すカードを選んでください（2/2）', () => true, (b) => {
              if (b) trashToHand(game, pi, b);
            });
          });
        });
      });
      return;
    case 'sbMarie':
      c.abilityUsed = true;
      ask(game, pi, ['direction'], `${name}：正解で場のジュディ1枚のパワーをこのターン中+4`, (ok) => {
        if (!ok) return;
        pickAlly(game, pi, 'パワー+4にするジュディを選んでください', (x) => x.defId === 'sbJudy', (t) => addTurnTemp(game, pi, t.c, 4));
      });
      return;
    case 'sbAntonio':
      ask(game, pi, ['before'], `${name}：正解でカードを1枚引く`, (ok) => {
        if (!ok) return;
        const n = draw(game, pi, 1);
        addLog(game, `${game.seats[pi].name} はカードを${n}枚引いた。`);
      });
      return;
    case 'sbDisco':
      c.abilityUsed = true;
      askSeq(game, pi,       Array.from({ length: Math.min(4, P.hand.length) }, () => ALL_GENRES), `${name}：自分の手札の枚数分のクイズ（最大4問）`, (mine) => {
        const myRight = mine.filter(Boolean).length;
              askSeq(game, opp, Array.from({ length: Math.min(4, game.players[opp].hand.length) }, () => ALL_GENRES), `${name}：相手の手札の枚数分のクイズ（最大4問）`, (theirs) => {
          const diff = myRight - theirs.filter(Boolean).length;
          addLog(game, `ディスコ：正解数 ${game.seats[pi].name} ${myRight} / ${game.seats[opp].name} ${theirs.filter(Boolean).length}`);
          if (diff > 0) {
            const n = draw(game, pi, diff);
            addLog(game, `${game.seats[pi].name} はカードを${n}枚引いた。`);
          }
        });
      });
      return;
    case 'sbPasia':
      c.abilityUsed = true;
      ask(game, pi, ['personality'], `${name}：正解で手札1枚のコストを-2（永続）`, (ok) => {
        if (!ok) return;
        pickHand(game, pi, 'コストを-2にする手札を選んでください', (picked) => {
          const card = picked && P.hand.find((x) => x.id === picked.id);
          if (!card) return;
          card.costDown = (card.costDown || 0) + 2;
          addLog(game, `${game.seats[pi].name} の手札の ${CARD_DEFS[card.defId].name} のコストが-2された（現在 ${effCost(card)}）。`);
        });
      });
      return;
    case 'sbShakuyaku':
      c.abilityUsed = true;
      ask(game, pi, ['subKanji'], `${name}：正解で変身する`, (ok) => {
        if (!ok || !findChar(game, c.id)) return;
        c.defId = 'sbShakuyaku2';
        addLog(game, `${name} が変身した！`);
      });
      return;
    case 'taco':
      ask(game, pi, ['personality'], `${name}：正解でカードを1枚引く`, (ok) => {
        if (!ok) return;
        const n = draw(game, pi, hasOnBoard(game, pi, 'morolon') ? 2 : 1);
        addLog(game, `${game.seats[pi].name} はカードを${n}枚引いた。`);
      });
      return;
    case 'morolon':
      ask(game, pi, ['between'], `${name}：正解でライフ耐久力を回復`, (ok) => {
        if (!ok) return;
        healLife(game, pi, hasOnBoard(game, pi, 'fraley', 'taco') ? 4 : 2);
      });
      return;
    case 'fraley':
      ask(game, pi, ['age'], `${name}：正解で相手キャラ1体のパワーを下げる`, (ok) => {
        if (!ok) return;
        const rounds = P.hand.some((x) => x.defId === 'morolon') ? 2 : 1;
        const finish = () => {
          const jeep = P.board.find((x) => x.defId === 'jeep');
          if (jeep) destroy(game, pi, jeep);
        };
        const round = (left) => {
          if (left <= 0) {
            finish();
            return;
          }
          chooseOpp(game, pi, 'パワー-2にする相手キャラを選んでください', () => true, (t) => {
            if (t) applyPowerDebuff(game, pi, c.id, t.c.id, 2, nextOppExpiry());
            round(left - 1);
          });
        };
        round(rounds);
      });
      return;
    case 'stelly':
    case 'mari': {
      const genre = effectId === 'stelly' ? 'fish' : 'food';
      ask(game, pi, [genre], `${name}：      正解でカードを2枚引き、1枚捨てる`, (ok) => {
        if (!ok) return;
              draw(game, pi, 2);
        askDiscard(game, pi, '捨てる手札を1枚選んでください', () => {}, 0);
      });
      return;
    }
    case 'cobra':
      ask(game, pi, ['before'], `${name}：正解で相手のパワー4以下のキャラを手札に戻す`, (ok) => {
        if (!ok) return;
        chooseOpp(game, pi, '手札に戻す相手キャラ（パワー4以下）を選んでください', (x) => currentPower(x) <= 4, (t) => {
          if (t) bounce(game, t);
        });
      });
      return;
    case 'sauce':
      ask(game, pi, ['image'], `${name}：正解でダウン中の相手キャラを回復不可にする`, (ok) => {
        if (!ok) return;
        chooseOpp(game, pi, '回復できなくする相手キャラ（ダウン中）を選んでください', (x) => x.rested, (t) => {
          if (t) {
            t.c.noRecover = true;
            addLog(game, `${CARD_DEFS[t.c.defId].name} は次の相手ターン開始時に回復できない。`);
          }
          offerPlace(game, pi, 'ラーメン：場に出すラーメンを選んでください（スキップ可）', ['ramen'], ['hand']);
        });
      });
      return;
    case 'coulan':
      ask(game, pi, ['between'], `${name}：      正解でカードを2枚引き、1枚捨てる`, (ok) => {
              if (!ok) return;
              draw(game, pi, 2);
              askDiscard(game, pi, '捨てる手札を1枚選んでください', () => {}, 0);
            });
            return;
          case 'hamburger':
    case 'nashi':
    case 'tarassa': {
      c.abilityUsed = true;
      const genre = { hamburger: 'hint', nashi: 'ship', tarassa: 'before' }[effectId];
      ask(game, pi, [genre], `${name}：正解でトラッシュの世界の王達が20種類以上なら勝利`, (ok) => {
        if (ok) checkWorldWin(game, pi);
      });
      return;
    }
    case 'iwatobi':
    case 'mukkeka': {
      const genre = effectId === 'iwatobi' ? 'subKanji' : 'wazaKanji';
      ask(game, pi, [genre], `${name}：正解でお互いのキャラ1体ずつのパワー-1`, (ok) => {
        if (!ok) return;
        const partners = effectId === 'iwatobi' ? ['mukkeka', 'hamburger'] : ['iwatobi', 'beer6'];
        const again = P.board.some((x) => x.id !== c.id && partners.includes(x.defId));
        pairDebuff(game, pi, c, again ? 2 : 1);
      });
      return;
    }
    case 'beer6':
      ask(game, pi, ['subBetween'], `${name}：正解で相手キャラ1体のパワーをこのターン中-3`, (ok) => {
        if (!ok) return;
        chooseOpp(game, pi, 'パワー-3にする相手キャラを選んでください', () => true, (t) => {
          if (t) applyPowerDebuff(game, pi, c.id, t.c.id, 3, turnExpiry);
          if (hasOnBoard(game, pi, 'mukkeka')) {
            const n = draw(game, pi, 1);
            addLog(game, `${game.seats[pi].name} はカードを${n}枚引いた。`);
          }
        });
      });
      return;
    case 'ramen':
      ask(game, pi, ['hobby', 'hate', 'season'], `${name}：正解で相手のコスト5以下のキャラを手札に戻す`, (ok) => {
        if (!ok) return;
        chooseOpp(game, pi, '手札に戻す相手キャラ（コスト5以下）を選んでください', (x) => CARD_DEFS[x.defId].cost <= 5, (t) => {
          if (t) bounce(game, t);
        });
      });
      return;
    case 'tea4':
      ask(game, pi, ['before'], `${name}：正解で相手の問題の制限時間が20秒になる`, (ok) => {
        if (!ok) return;
        game.players[opp].shortUntil = game.players[opp].turns + 1;
        addLog(game, '次の相手ターン終了時まで、相手の問題の制限時間は20秒になる。');
      });
      return;
    case 'chap':
      ask(game, pi, ['ship'], `${name}：正解で相手キャラ1体のパワーをこのターン中-2`, (ok) => {
        if (!ok) return;
        chooseOpp(game, pi, 'パワー-2にする相手キャラを選んでください', () => true, (t) => {
          if (t) applyPowerDebuff(game, pi, c.id, t.c.id, 2, turnExpiry);
          offerPlace(game, pi, 'ラーメン：場に出すラーメンを選んでください（スキップ可）', ['ramen'], ['hand']);
        });
      });
      return;
    case 'jeep':
      ask(game, pi, ['bounty'], `${name}：正解でコストを2回復`, (ok) => {
        if (!ok) return;
        gainCost(game, pi, 2);
        const fraley = P.board.find((x) => x.defId === 'fraley');
        if (fraley) destroy(game, pi, fraley);
      });
      return;
    case 'negie':
      ask(game, pi, ['bounty'], `${name}：正解でカードを1枚引く`, (ok) => {
        if (!ok) return;
        const n = draw(game, pi, 1);
        addLog(game, `${game.seats[pi].name} はカードを${n}枚引いた。`);
        if (hasOnBoard(game, pi, 'sauce')) gainCost(game, pi, 2);
      });
      return;
    case 'seza':
      ask(game, pi, ['image'], `${name}：正解で相手キャラ全員のパワー-1`, (ok) => {
        if (!ok) return;
        for (const t of [...game.players[opp].board]) {
          applyPowerDebuff(game, pi, c.id, t.id, 1, nextOppExpiry());
        }
      });
      return;
    case 'lemoncheese':
      ask(game, pi, ['hint'], `${name}：正解で相手キャラ1体のパワー-1（永続）`, (ok) => {
        if (!ok) return;
        chooseOpp(game, pi, 'パワー-1にする相手キャラを選んでください', () => true, (t) => {
          if (t) applyPowerDebuff(game, pi, c.id, t.c.id, 1);
        });
      });
      return;
    case 'seki':
      ask(game, pi, ['personality'], `${name}：正解で自身以外の味方キャラを全て破壊`, (ok) => {
        if (!ok) return;
        for (const x of [...P.board]) if (x.id !== c.id) destroy(game, pi, x);
      });
      return;
    case 'stroganoff':
      ask(game, pi, ['height'], `${name}：正解で味方キャラ1体を破壊しライフ耐久力を3回復`, (ok) => {
        if (!ok) return;
        const options = P.board.map((x) => x.id);
        askChoose(game, pi, '破壊する味方キャラを選んでください', options, (id) => {
          const t = id && findChar(game, id);
          if (t && destroy(game, pi, t.c)) healLife(game, pi, 3);
        });
      });
      return;
    case 'bulldog':
      ask(game, pi, ALL_GENRES, `${name}：正解で相手キャラ1体を攻撃不可にする`, (ok) => {
        if (!ok) return;
        chooseOpp(game, pi, '攻撃不可にする相手キャラを選んでください', () => true, (t) => {
          if (t) {
            t.c.noAttack = true;
            addLog(game, `${CARD_DEFS[t.c.defId].name} は次の相手ターン中、攻撃できない。`);
          }
        });
      });
      return;
    case 'mugicha': {
      if (!MUGICHA_GENRES.includes(genre)) fail('強化するジャンルを選んでください。');
      if (c.genresUsed.includes(genre)) fail('そのジャンルでは、もうこのカードを強化できません。');
      c.abilityUsed = true;
      c.genresUsed.push(genre);
      ask(game, pi, [genre], `${name}：正解でパワー+1（永続）`, (ok) => {
        if (ok) c.bonus += 1;
      });
      return;
    }
    case 'dragon':
      c.abilityUsed = true;
      askSeq(game, pi, [['wazaKanji'], ['wazaKanji'], ['subKanji'], ['subKanji']], `${name}：4問正解でダウン中の味方全員を回復`, (res) => {
        if (res.every(Boolean)) recoverRested(game, pi);
      });
      return;
    case 'koala':
      c.abilityUsed = true;
      ask(game, pi, ['age', 'height', 'food', 'blood'], `${name}：正解で味方キャラ1体のパワー+1`, (ok) => {
        if (!ok) return;
        const options = P.board.map((ally) => ally.id);
        askChoose(game, pi, 'パワーを上げる味方キャラを選んでください', options, (id) => {
          if (id) {
            const target = findChar(game, id);
            if (target) {
              target.c.turnTemp += 1;
              addLog(game, `${CARD_DEFS[target.c.defId].name} のパワーがこのターン中+1された。`);
            }
          }
        });
      });
      return;
    case 'inazuma':
      c.abilityUsed = true;
      askSeq(game, pi, [['image'], ['image']], `${name}：両方正解で手札を1枚捨てて2枚引く`, (res) => {
        if (!res.every(Boolean)) return;
        askDiscard(game, pi, '捨てる手札を1枚選んでください', () => {});
      });
      return;
    case 'beloBetty':
      if (c.rested && !ignoreRestCost) fail('ダウン中のため使用できません。');
      c.rested = true;
      ask(game, pi, ['hobby', 'hate', 'season'], `${name}：正解で自身以外の味方キャラのパワー+1（次の相手ターン終了まで）`, (ok) => {
        if (!ok) return;
        const expiresOwner = 1 - pi;
        const expiresTurn = game.players[expiresOwner].turns + 1;
        for (const ally of P.board) {
          if (ally.id !== c.id) {
            applyPowerBuff(game, pi, c.id, ally.id, 1, { owner: expiresOwner, turn: expiresTurn });
          }
        }
      });
      return;
    case 'ahiru':
      c.abilityUsed = true;
      ask(game, pi, ['hobby', 'hate', 'season'], `${name}：正解でベロ・ベティを1体回復`, (ok) => {
        if (ok) chooseRestedAlly(game, pi, 'beloBetty', '回復するベロ・ベティを選んでください');
      });
      return;
    case 'ushiarno':
      c.abilityUsed = true;
      ask(game, pi, ['hint'], `${name}：正解でモーリーを1体回復`, (ok) => {
        if (ok) chooseRestedAlly(game, pi, 'morley', '回復するモーリーを選んでください');
      });
      return;
    case 'dorobou':
      c.abilityUsed = true;
      ask(game, pi, ['wazaKanji'], `${name}：正解で相手のライフに2ダメージ`, (ok) => {
        if (ok) damageLife(game, 1 - pi, 2);
      });
      return;
    case 'allholiday':
      c.abilityUsed = true;
      ask(game, pi, ['before'], `${name}：正解で山札を1枚引く`, (ok) => {
        if (ok) draw(game, pi, 1);
      });
      return;
    case 'corobokkle':
      c.abilityUsed = true;
      askSeq(game, pi, [['hint'], ['personality']], `${name}：両方正解で相手キャラ1体をダウン`, (res) => {
        if (!res.every(Boolean)) return;
        const options = game.players[1 - pi].board.filter((x) => !x.rested).map((x) => x.id);
        askChoose(game, pi, 'ダウンさせる相手キャラを選んでください', options, (id) => {
          const t = id && findChar(game, id);
          if (t) {
            t.c.rested = true;
            addLog(game, `${CARD_DEFS[t.c.defId].name} がダウンした。`);
          }
        });
      });
      return;
    case 'kavell':
      c.abilityUsed = true;
      ask(game, pi, ALL_GENRES, `${name}：正解で味方のダウン中キャラを1体回復`, (ok) => {
        if (!ok) return;
        const options = P.board.filter((x) => x.rested).map((x) => x.id);
        askChoose(game, pi, '回復させる味方キャラを選んでください', options, (id) => {
          const t = id && findChar(game, id);
          if (t) {
            t.c.rested = false;
            addLog(game, `${CARD_DEFS[t.c.defId].name} が回復した。`);
          }
        });
      });
      return;
    case 'karoo':
      if (c.rested && !ignoreRestCost) fail('ダウン中のため使用できません。');
      c.abilityUsed = true;
      c.rested = true;
      ask(game, pi, ['image'], `${name}：正解で味方1体が出たターンでも攻撃でき、ダウンしていない相手にも攻撃できる`, (ok) => {
        if (!ok) return;
        const options = P.board.map((x) => x.id);
        askChoose(game, pi, '効果を与える味方キャラを選んでください', options, (id) => {
          const t = id && findChar(game, id);
          if (t) {
            t.c.haste = true;
            t.c.hitActive = true;
            addLog(game, `${CARD_DEFS[t.c.defId].name} はこのターン、出たターンでも攻撃でき、ダウンしていない相手にも攻撃できる。`);
          }
        });
      });
      return;
    case 'enel':
      c.abilityUsed = true;
      ask(game, pi, ['between'], `${name}：正解で相手キャラ2体のパワー-2`, (ok) => {
        if (!ok) return;
        const applyNext = (remaining, excluded = []) => {
          const options = game.players[1 - pi].board
            .filter((x) => !excluded.includes(x.id))
            .map((x) => x.id);
          if (!options.length || remaining <= 0) return;
          askChoose(game, pi, 'パワーを下げる相手キャラを選んでください', options, (id) => {
            if (!id) return;
            applyPowerDebuff(game, pi, c.id, id, 2, { owner: pi, turn: P.turns });
            applyNext(remaining - 1, [...excluded, id]);
          });
        };
        applyNext(2);
      });
      return;
    case 'arlong':
      c.abilityUsed = true;
      ask(game, pi, ['fish'], `${name}：正解で相手のダウン中キャラのパワー-2`, (ok) => {
        if (!ok) return;
        const options = game.players[1 - pi].board.filter((x) => x.rested).map((x) => x.id);
        askChoose(game, pi, 'パワーを下げるダウン中の相手キャラを選んでください', options, (id) => {
          if (id) applyPowerDebuff(game, pi, c.id, id, 2, { owner: pi, turn: P.turns });
        });
      });
      return;
    case 'wapol':
      c.abilityUsed = true;
      ask(game, pi, ['food'], `${name}：正解で他の味方の効果による相手のパワー減少量分、自身のパワー+`, (ok) => {
        if (!ok) return;
        const reduced = game.players[1 - pi].board.reduce(
          (sum, target) => sum + target.powerMods
            .filter((mod) => mod.sourceOwner === pi && mod.sourceId !== c.id)
            .reduce((n, mod) => n + mod.amount, 0),
          0
        );
        c.turnTemp += reduced;
        if (reduced) addLog(game, `${name} のパワーが+${reduced}された。`);
        else addLog(game, `${name} のパワーは変化しなかった。`);
      });
      return;
    case 'sloop':
      c.abilityUsed = true;
      ask(game, pi, ALL_GENRES, `${name}：正解でサニー号以外の味方全員のパワー+1（永続）`, (ok) => {
        if (!ok) return;
        for (const x of P.board) if (x.id !== c.id) x.bonus += 1;
        addLog(game, 'サニー号以外の味方キャラ全員のパワーが+1された。');
      });
      return;
    case 'quincy':
      c.abilityUsed = true;
      ask(game, pi, ['direction'], `${name}：正解で味方キャラ1体のパワー+3（不正解でダウン）`, (ok) => {
        if (!ok) {
          c.rested = true;
          addLog(game, `${name} がダウンした。`);
          return;
        }
        pickAlly(game, pi, 'パワー+3にする味方キャラを選んでください', () => true, (t) => addTurnTemp(game, pi, t.c, 3));
      });
      return;
    case 'hip':
      c.abilityUsed = true;
      ask(game, pi, ['before'], `${name}：正解で味方キャラ1体を回復（不正解で破壊）`, (ok) => {
        if (!ok) {
          destroy(game, pi, c);
          return;
        }
        pickAlly(game, pi, '回復させる味方キャラを選んでください', (x) => x.rested, (t) => {
          t.c.rested = false;
          addLog(game, `${CARD_DEFS[t.c.defId].name} が回復した。`);
        });
      });
      return;
    case 'hop':
      c.abilityUsed = true;
      ask(game, pi, ['personality'], `${name}：正解で味方キャラ1体のパワー+2（不正解で破壊）`, (ok) => {
        if (!ok) {
          destroy(game, pi, c);
          return;
        }
        pickAlly(game, pi, 'パワー+2にする味方キャラを選んでください', () => true, (t) => addTurnTemp(game, pi, t.c, 2));
      });
      return;
    case 'discj':
      c.abilityUsed = true;
      ask(game, pi, ['yobikata'], `${name}：正解で相手キャラ1体のパワーをこのターン中-3（不正解で破壊）`, (ok) => {
        if (!ok) {
          destroy(game, pi, c);
          return;
        }
        chooseOpp(game, pi, 'パワー-3にする相手キャラを選んでください', () => true, (t) => {
          if (t) applyPowerDebuff(game, pi, c.id, t.c.id, 3, turnExpiry);
        });
      });
      return;
    case 'papas':
    case 'moai': {
      c.abilityUsed = true;
      const isPapas = effectId === 'papas';
      ask(game, pi, [isPapas ? 'wazaKanji' : 'subKanji'], `${name}：正解でカードを${isPapas ? 2 : 1}枚引く（不正解で破壊）`, (ok) => {
        if (!ok) {
          destroy(game, pi, c);
          return;
        }
        const n = draw(game, pi, isPapas ? 2 : 1);
        addLog(game, `${game.seats[pi].name} はカードを${n}枚引いた。`);
      });
      return;
    }
    case 'jaguar':
      c.abilityUsed = true;
      ask(game, pi, ['age', 'height', 'food', 'blood'], `${name}：正解でコストを2回復（不正解で破壊）`, (ok) => {
        if (ok) gainCost(game, pi, 2);
        else destroy(game, pi, c);
      });
      return;
    case 'rec': {
      c.abilityUsed = true;
      const discarded = P.hand.length;
      for (const h of P.hand) if (h.defId !== 'verse') P.trash.push({ id: h.id, defId: h.defId });
      P.hand = [];
      addLog(game, `${game.seats[pi].name} は手札${discarded}枚を全て捨てた。`);
      ask(game, pi, ['subBetween'], `${name}：正解でカードを3枚引く`, (ok) => {
        if (!ok) return;
        const n = draw(game, pi, 3);
        addLog(game, `${game.seats[pi].name} はカードを${n}枚引いた。`);
      });
      return;
    }
    case 'house':
      c.abilityUsed = true;
      ask(game, pi, ['between'], `${name}：正解で味方全員パワー+2、不正解で味方全員パワー-2`, (ok) => {
        for (const x of [...P.board]) addTurnTemp(game, pi, x, ok ? 2 : -2);
      });
      return;
    case 'boogie':
      c.abilityUsed = true;
      ask(game, pi, ['hobby', 'hate', 'season'], `${name}：正解でこのターン中パワー+5`, (ok) => {
        if (ok) addTurnTemp(game, pi, c, 5);
      });
      return;
    default:
      fail('未対応の効果です。');
  }
}

// ===== 共通コストアクション =====
const COMMON_ACTIONS = {
  1: { text: '味方1体のパワーをこのターン中+1', target: 'ally' },
  2: { text: 'ライフを1回復' },
  3: { text: 'カードを1枚引く' },
  4: { text: 'ライフを2回復' },
  5: { text: '味方1体を次の相手のターン終了までブロッカーにする', target: 'ally' },
  6: { text: '味方1体のパワーをこのターン中+2', target: 'ally' },
  7: { text: 'カードを2枚引く' },
  8: { text: '相手キャラ1体のパワーを永続的に-2', target: 'enemy' },
  9: { text: '味方1体のパワーを永続的に+3', target: 'ally' },
  10: { text: 'カードを3枚引く' },
};

function actCommon(game, pi, cost) {
  const P = game.players[pi];
  const action = COMMON_ACTIONS[cost];
  if (!action) fail('その共通アクションは存在しません。');
  if (P.commonUsed) fail('共通アクションはこのターンすでに使用済みです。');
  if (cost > P.cost) fail('コストが足りません。');
  if (action.target === 'ally' && !P.board.length) fail('対象にできる味方キャラがいません。');
  if (action.target === 'enemy' && !game.players[1 - pi].board.length) fail('対象にできる相手キャラがいません。');

  P.cost -= cost;
  P.commonUses = (P.commonUses || 0) + 1;
  P.commonUsed = P.commonUses >= (P.commonLimit || 1);
  const who = game.seats[pi].name;
  addLog(game, `${who} が共通アクション（コスト${cost}：${action.text}）を使用した。`);
  ask(game, pi, ALL_GENRES, `共通アクション（コスト${cost}）：正解で「${action.text}」`, (ok) => {
    if (!ok) {
      addLog(game, '共通アクションは不発に終わった。');
      return;
    }
    switch (cost) {
      case 1:
      case 6:
        pickAlly(game, pi, 'パワーを上げる味方キャラを選んでください', () => true, (t) => addTurnTemp(game, pi, t.c, cost === 1 ? 1 : 2));
        return;
      case 2:
      case 4:
        healLife(game, pi, cost === 2 ? 1 : 2);
        return;
      case 3:
      case 7:
      case 10: {
        const n = draw(game, pi, cost === 3 ? 1 : cost === 7 ? 2 : 3);
        addLog(game, `${who} はカードを${n}枚引いた。`);
        return;
      }
      case 5:
        pickAlly(game, pi, 'ブロッカーにする味方キャラを選んでください', () => true, (t) => {
          t.c.blockBuff = { owner: 1 - pi, turn: game.players[1 - pi].turns + 1 };
          addLog(game, `${CARD_DEFS[t.c.defId].name} が次の相手のターン終了までブロッカーになった。`);
        });
        return;
      case 8:
        chooseOpp(game, pi, 'パワーを-2する相手キャラを選んでください', () => true, (t) => {
          if (!t) return;
          if (game.players[t.pi].shMooseProtection) {
            addLog(game, `${CARD_DEFS[t.c.defId].name} はパワーマイナス効果を受けない。`);
            return;
          }
          const amount = 2 + (P.debuffBoost || 0);
          t.c.bonus -= amount;
          addLog(game, `${CARD_DEFS[t.c.defId].name} のパワーが永続的に-${amount}された（現在 ${currentPower(t.c)}）。`);
          if (currentPower(t.c) <= 0) destroy(game, t.pi, t.c);
        });
        return;
      case 9:
        pickAlly(game, pi, 'パワーを+3する味方キャラを選んでください', () => true, (t) => {
          t.c.bonus += 3;
          addLog(game, `${CARD_DEFS[t.c.defId].name} のパワーが永続的に+3された（現在 ${currentPower(t.c)}）。`);
        });
        return;
      default:
    }
  });
}

// ===== アクション =====
function actPlay(game, pi, cardId, slot) {
  const P = game.players[pi];
  const card = P.hand.find((c) => c.id === cardId);
  if (!card) fail('そのカードは手札にありません。');
  const def = CARD_DEFS[card.defId];
  if (def.hidden && card.defId !== 'verse') fail('このカードは手札から出せません。');
  if (!Number.isInteger(slot) || slot < 0 || slot >= BOARD_SIZE) fail('枠が正しくありません。');
  const occupant = P.board.find((c) => c.slot === slot);
  if (occupant && P.board.length < BOARD_SIZE) fail('空いている枠があるときは交換できません。');
  if (effCost(card) > P.cost) fail('コストが足りません。');

  if (occupant) {
    P.board = P.board.filter((x) => x.id !== occupant.id);
    if (occupant.defId !== 'verse') P.trash.push({ id: occupant.id, defId: baseId(occupant.defId) });
    addLog(game, `${game.seats[pi].name} は ${CARD_DEFS[occupant.defId].name} を${occupant.defId === 'verse' ? '除外した' : 'トラッシュへ送った'}。`);
  }
  P.cost -= effCost(card);
  P.hand = P.hand.filter((c) => c.id !== cardId);
  const c = newChar(card, slot, P);
  P.board.push(c);
  addLog(game, `${game.seats[pi].name} が ${def.name} を出した。`);
  runEntry(game, pi, c);
}

// 効果などで場に出す。場が埋まっていれば1体を押し出し（破壊扱いにしない）、登場時効果も発動する
function putOnBoard(game, pi, card, from, zone = 'trash') {
  const P = game.players[pi];
  const name = CARD_DEFS[card.defId].name;
  const place = (slot) => {
    const c = newChar(card, slot, P);
    P.board.push(c);
    addLog(game, `${game.seats[pi].name} は${from}の ${name} を場に出した。`);
    if (['mmaDraugr', 'mmaThunder', 'mmaLoki', 'mmaJormungandr'].includes(c.defId)) {
      for (const previous of [...P.board]) {
        if (previous.id !== c.id && previous.defId === c.defId) destroy(game, pi, previous);
      }
    }
    runEntry(game, pi, c);
  };
  const free = [0, 1, 2, 3, 4].find((s) => !P.board.some((x) => x.slot === s));
  if (free !== undefined) {
    place(free);
    return;
  }
  askChoose(game, pi, `場が埋まっています。押し出すキャラを選んでください（${name}を出す）`, P.board.map((x) => x.id), (id) => {
    const out = id && P.board.find((x) => x.id === id);
    if (!out) {
      // 押し出さない場合は出さずに元の場所へ戻す
      if (zone === 'hand') P.hand.push({ id: card.id, defId: card.defId });
      else if (zone !== 'mma' && zone !== 'verse') P.trash.push({ id: card.id, defId: card.defId });
      addLog(game, `${name} は場に出さなかった。`);
      return;
    }
    const slot = out.slot;
    if (out.defId === card.defId && ['mmaDraugr', 'mmaThunder', 'mmaLoki', 'mmaJormungandr'].includes(card.defId)) {
      if (!destroy(game, pi, out)) {
        addLog(game, `${name} を場に出せなかった。`);
        return;
      }
    } else {
      P.board = P.board.filter((x) => x.id !== out.id);
      if (out.defId !== 'verse') P.trash.push({ id: out.id, defId: baseId(out.defId) });
      addLog(game, `${CARD_DEFS[out.defId].name} が押し出されて${out.defId === 'verse' ? '除外された' : 'トラッシュへ送られた'}。`);
    }
    place(slot);
  });
}

function runEntry(game, pi, c) {
  const P = game.players[pi];
  const card = { defId: c.defId };

  if (card.defId === 'shKamakiri') {
    ask(game, pi, ['tag'], 'カマキリ：正解でヴァースの数だけパワー+1、出たターンに攻撃可能', (ok) => {
      if (!ok) return;
      c.bonus += verses(game, pi).length;
      c.haste = true;
    });
    return;
  }
  if (['wolf', 'ripley', 'blade', 'mmaNika', 'mmaFenrir', 'mmaDraugr', 'mmaThunder'].includes(card.defId)) {
    if (card.defId === 'ripley' && boardCost(game, pi) < 12) return;
    const genres = card.defId === 'mmaNika' ? ['wazaKanji']
      : card.defId === 'mmaFenrir' ? ['before']
        : card.defId === 'mmaDraugr' ? ['subKanji']
          : card.defId === 'mmaThunder' ? ['hobby', 'hate', 'season'] : ['tag:エルバフ'];
    ask(game, pi, genres, `${CARD_DEFS[card.defId].name}：登場時効果`, (ok) => {
      if (!ok) return;
      if (card.defId === 'mmaDraugr') {
        chooseOpp(game, pi, 'パワーを下げる相手キャラを選んでください', () => true, (target) => {
          if (target) applyPowerDebuff(game, pi, c.id, target.c.id, 1);
        });
      } else if (card.defId === 'mmaThunder') {
        for (let i = 0; i < 3; i++) {
          const targets = game.players[1 - pi].board;
          if (!targets.length) break;
          applyPowerDebuff(game, pi, c.id, targets[rnd(targets.length)].id, 1);
        }
      } else {
        c.haste = true;
        if (card.defId === 'wolf') {
          const n = draw(game, pi, 1);
          addLog(game, `${game.seats[pi].name} はカードを${n}枚引いた。`);
        }
      }
    });
    return;
  }
  if (card.defId === 'prince') {
    ask(game, pi, ['subKanji'], 'サンジ：正解でこのターン攻撃でき、パワー+2', (ok) => {
      if (ok) {
        c.haste = true;
        c.turnTemp += 2;
      }
    });
  }
  if (card.defId === 'sabo') {
    ask(game, pi, ['subKanji'], 'サボ：正解でパワー+1（永続）', (ok) => {
      if (ok) {
        c.bonus += 1;
        addLog(game, 'サボのパワーが永続で+1された。');
      }
    });
  }
  if (card.defId === 'ivankov') {
    askSeq(game, pi, [['direction'], ['direction']], 'イワンコフ：両方正解で山札から2枚引く', (res) => {
      if (!res.every(Boolean)) return;
      const drawn = draw(game, pi, 2);
      addLog(game, `${game.seats[pi].name} はカードを${drawn}枚引いた。`);
    });
  }
  if (card.defId === 'bunnyJoe') {
    ask(game, pi, ['subKanji'], 'バニー・ジョー：正解で山札から1枚引く', (ok) => {
      if (ok) {
        const drawn = draw(game, pi, 1);
        addLog(game, `${game.seats[pi].name} はカードを${drawn}枚引いた。`);
      }
    });
  }
  if (card.defId === 'terryGilteo') {
    ask(game, pi, ['wazaKanji'], 'テリー・ギルテオ：正解で相手キャラ1体をダウン', (ok) => {
      if (!ok) return;
      const options = game.players[1 - pi].board.filter((target) => !target.rested).map((target) => target.id);
      askChoose(game, pi, 'ダウンさせる相手キャラを選んでください', options, (id) => {
        const target = id && findChar(game, id);
        if (target) {
          target.c.rested = true;
          addLog(game, `${CARD_DEFS[target.c.defId].name} がダウンした。`);
        }
      });
    });
  }
  if (card.defId === 'killer') {
    ask(game, pi, ['bounty'], 'キラー：正解で出たターンでも攻撃できる', (ok) => {
      if (ok) {
        c.haste = true;
        addLog(game, 'キラーは出たターンでも攻撃できる。');
      }
    });
  }
  if (card.defId === 'lucci') {
    ask(game, pi, ['bounty'], 'ルッチ：正解で出たターンに攻撃可能、相手キャラのパワー-2', (ok) => {
      if (!ok) return;
      c.haste = true;
      const options = game.players[1 - pi].board.map((x) => x.id);
      askChoose(game, pi, 'パワーを下げる相手キャラを選んでください', options, (id) => {
        if (id) applyPowerDebuff(game, pi, c.id, id, 2, { owner: pi, turn: P.turns });
      });
    });
  }
  if (card.defId === 'caesar') {
    askSeq(game, pi, [['ship'], ['ship']], 'シーザー：両方正解で相手キャラ全員のパワー-1', (res) => {
      if (!res.every(Boolean)) return;
      for (const target of [...game.players[1 - pi].board]) {
        applyPowerDebuff(game, pi, c.id, target.id, 1, { owner: pi, turn: P.turns });
      }
    });
  }
  if (card.defId === 'shiryu') {
    destroyOwn(game, pi, '破壊する味方キャラを選んでください（破壊しないと効果は発動しません）', (x) => x.id !== c.id, (done) => {
      if (!done) {
        addLog(game, 'シリュウ：味方を破壊しなかったため効果は発動しなかった。');
        return;
      }
      ask(game, pi, ['hint'], 'シリュウ：正解で出たターンに攻撃できる', (ok) => {
        if (!ok) return;
        c.haste = true;
        addLog(game, 'シリュウは出たターンでも攻撃できる。');
      });
    });
  }
  if (card.defId === 'zangiri') {
    askDiscard(game, pi, '捨てる手札を選んでください', () => {
      ask(game, pi, ['bounty'], 'ザン切丸：正解でカードを2枚引く', (ok) => {
        if (!ok) return;
        const n = draw(game, pi, 2);
        addLog(game, `${game.seats[pi].name} はカードを${n}枚引いた。`);
      });
    }, 0);
  }
  if (card.defId === 'sbDias') {
    ask(game, pi, ['subBetween'], 'デビル・ディアス：不正解でこのキャラを破壊', (ok) => {
      if (!ok) destroy(game, pi, c);
    });
  }
  if (card.defId === 'sbPeter') {
    askSeq(game, pi, [['yobikata'], ['bounty']], 'ピーターマン：呼び方正解でカイリケン、懸賞金正解でミノルバをトラッシュから場に出す', (res) => {
      if (res[0]) offerPlace(game, pi, 'ピーターマン：場に出すカイリケンを選んでください（スキップ可）', ['sbKairiken'], ['trash']);
      if (res[1]) offerPlace(game, pi, 'ピーターマン：場に出すミノルバを選んでください（スキップ可）', ['sbMinoruba'], ['trash']);
    });
  }
  if (card.defId === 'kaido') {
    askSeq(game, pi, [['before'], ['subKanji'], ['wazaKanji']], 'カイドウ：3問正解で相手のパワー3以下を全て破壊。不正解で自身を破壊', (res) => {
      if (!res.every(Boolean)) {
        destroy(game, pi, c);
        return;
      }
      for (const target of [...game.players[1 - pi].board]) {
        if (currentPower(target) <= 3) destroy(game, 1 - pi, target, pi);
      }
    });
  }
}

function canAttackNow(P, c) {
  return c.defId !== 'verse' && (c.haste || P.turns - c.summonedOn >= (CARD_DEFS[c.defId].attackDelay || 1));
}

function actAttack(game, pi, attackerId, target) {
  const P = game.players[pi];
  const att = P.board.find((c) => c.id === attackerId);
  if (!att) fail('攻撃するキャラクターが場にいません。');
  if (att.rested) fail('そのキャラクターはダウン中です。');
  if (att.noAttack) fail('そのキャラクターはこのターン攻撃できません。');
  if (!canAttackNow(P, att)) fail('場に出たばかりのため攻撃できません。');

  if (target === 'player') {
    // 直接攻撃
  } else {
    const t = game.players[1 - pi].board.find((c) => c.id === target);
    if (!t) fail('攻撃対象が場にいません。');
    if (t.untargetable) fail('そのキャラクターは攻撃されません。');
    if (!t.rested && !att.hitActive) fail('ダウンしている相手キャラにしか攻撃できません。');
  }

  const attack = () => {
    att.rested = true;
    game.combat = { attId: att.id, target, unblockable: false };
    game.attackSeq = (game.attackSeq || 0) + 1;
    game.lastAttack = { seq: game.attackSeq, attackerId: att.id, attackerOwner: pi, target };
    addLog(game, `${CARD_DEFS[att.defId].name} が${target === 'player' ? 'プレイヤー' : CARD_DEFS[findChar(game, target).c.defId].name}に攻撃！`);
    attackTriggers(game, pi, att, () => afterAttackTriggers(game));
  };
  if (P.quizGate) {
    ask(game, pi, ALL_GENRES, 'ビブロ：正解しないと攻撃できない', (ok) => {
      if (ok) attack();
      else addLog(game, 'クイズ不正解のため攻撃は成立しなかった。');
    });
  } else attack();
}

function actBlock(game, pi, blockerId) {
  const p = game.pending;
  if (!p || p.kind !== 'block' || p.owner !== pi) fail('今はブロックできません。');
  const cb = game.combat;
  const found = findChar(game, cb.attId);
  if (!found) {
    game.pending = null;
    game.combat = null;
    return;
  }
  const att = found.c;
  const attOwner = found.pi;

  clearTimeout(game.timer);
  game.pending = null;

  if (!blockerId) {
    addLog(game, 'ブロックしなかった。');
    resolveUnblocked(game, att, attOwner);
    return;
  }
  if (!p.options.includes(blockerId)) fail('そのキャラクターではブロックできません。');
  const blocker = game.players[pi].board.find((c) => c.id === blockerId);
  const block = () => {
    blocker.rested = true;
    addLog(game, `${CARD_DEFS[blocker.defId].name} がブロック！`);
    defendTrigger(game, pi, blocker, 'block', (noKill) => {
      resolveBattle(game, att, attOwner, blocker, pi, noKill);
    });
  };
  if (game.players[pi].quizGate) {
    ask(game, pi, ALL_GENRES, 'ビブロ：正解しないとブロックできない', (ok) => {
      if (ok) block();
      else {
        addLog(game, 'クイズ不正解のためブロックは成立しなかった。');
        resolveUnblocked(game, att, attOwner);
      }
    });
  } else block();
}

function actEnd(game, pi) {
  const endingPlayer = game.players[pi];
  for (const c of [...endingPlayer.board]) {
    if (c.defId === 'mmaNika') destroy(game, pi, c);
  }
  if (endingPlayer.quizGate && endingPlayer.quizGate.turn <= endingPlayer.turns) endingPlayer.quizGate = null;
  if (endingPlayer.shortUntil && endingPlayer.turns >= endingPlayer.shortUntil) endingPlayer.shortUntil = 0;
  for (const c of endingPlayer.board) c.noAttack = false;
  for (const c of game.players[pi].board) {
    c.temp = 0;
    c.turnTemp = 0;
    c.haste = false;
    c.hitActive = false;
  }
  for (const player of game.players) {
    if (player.shMooseProtection && player.shMooseProtection.owner === pi && player.shMooseProtection.turn <= endingPlayer.turns) player.shMooseProtection = null;
    for (const c of player.board) {
      if (c.abilityLocked && c.abilityLocked.owner === pi && c.abilityLocked.turn <= endingPlayer.turns) c.abilityLocked = null;
      if (c.untargetable && c.untargetable.owner === pi && c.untargetable.turn <= endingPlayer.turns) c.untargetable = null;
      if (c.blockBuff && c.blockBuff.owner === pi && c.blockBuff.turn <= game.players[pi].turns) c.blockBuff = null;
      c.powerMods = (c.powerMods || []).filter(
        (mod) => mod.expiresOwner !== pi || mod.expiresTurn > game.players[pi].turns
      );
      c.powerBuffs = (c.powerBuffs || []).filter(
        (buff) => buff.expiresOwner !== pi || buff.expiresTurn > game.players[pi].turns
      );
    }
  }
  startTurn(game, 1 - pi);
  for (let owner = 0; owner < game.players.length; owner++) {
    for (const c of [...game.players[owner].board]) {
      if (currentPower(c) <= 0) destroy(game, owner, c);
    }
  }
}

// ===== 状態送信 =====
function charView(game, pi, c) {
  const def = CARD_DEFS[c.defId];
  const P = game.players[pi];
  const mine = pi === game.current && game.phase === 'playing';
  return {
    id: c.id,
    defId: c.defId,
    name: def.name,
    slot: c.slot,
    rested: c.rested,
    power: power(c),
    cost: def.cost,
    blocker: isBlocker(c),
    text: def.text,
    canAttack: mine && !c.rested && !c.noAttack && canAttackNow(P, c),
    hitActive: !!c.hitActive,
    needsRest: !!def.restCost,
    noAttack: !!c.noAttack,
    summonedOn: c.summonedOn,
    attackDelay: def.attackDelay || 1,
    turnsOnBoard: P.turns - c.summonedOn,
    hasAbility: ACTIVE_CARDS.has(c.defId),
    abilityLocked: !!c.abilityLocked,
    effectProtection: !!P.shMooseProtection,
    abilityUsed: c.abilityUsed,
    genresUsed: c.genresUsed,
  };
}

function pendingView(game, viewer) {
  const p = game.pending;
  if (!p) return null;
  const base = {
    kind: p.kind,
    mine: p.owner === viewer,
    deadline: p.deadline,
    total: p.ms || QUIZ_MS,
  };
  if (p.kind === 'quiz') {
    return {
      ...base,
      title: p.title,
      genre: p.genre,
      lines: p.lines,
      step: p.step,
      quizId: p.quizId,
      auto: !!p.auto,
      answererName: game.seats[p.owner]?.name || 'プレイヤー',
      type: p.q.type || 'text',
      options: p.q.options,
    };
  }
  if (p.kind === 'loading') return { ...base, title: p.title };
  if (p.kind === 'choose') {
    return { ...base, title: p.title, options: p.options };
  }
  if (p.kind === 'effectChoice') {
    return { ...base, title: p.title, options: p.options };
  }
  if (p.kind === 'discard') {
    return { ...base, title: p.title, options: p.owner === viewer ? p.options : undefined, skippable: !!p.skippable };
  }
  if (p.kind === 'block') {
    const att = findChar(game, p.attId);
    return {
      ...base,
      options: p.options,
      attackerName: att ? CARD_DEFS[att.c.defId].name : '',
      attackerPower: att ? power(att.c) : 0,
    };
  }
  return base;
}

function viewFor(game, viewer) {
  const base = {
    roomId: game.roomId,
    phase: game.phase,
    you: viewer,
    seats: game.seats.map((s) => (s ? { name: s.name, connected: s.connected } : null)),
    log: game.log.slice(-30),
    flash: game.flash,
    lastAttack: game.lastAttack
      ? {
          seq: game.lastAttack.seq,
          attackerId: game.lastAttack.attackerId,
          attackerMine: game.lastAttack.attackerOwner === viewer,
          target: game.lastAttack.target,
        }
      : null,
  };
  if (game.phase === 'waiting') return base;

  const make = (pi, own) => {
    const P = game.players[pi];
    return {
      name: game.seats[pi].name,
      connected: game.seats[pi].connected,
      life: P.life,
      lifeHp: P.lifeHp,
      lifeMaxHp: LIFE_HP,
      deckCount: P.deck.length,
      trash: P.trash.map((t) => ({ id: t.id, defId: t.defId, name: CARD_DEFS[t.defId].name })),
      handCount: P.hand.length,
      cost: P.cost,
      maxCost: P.maxCost,
      commonUsed: !!P.commonUsed,
      board: P.board.map((c) => charView(game, pi, c)),
      hand: own
        ? P.hand.map((c) => {
            const def = CARD_DEFS[c.defId];
            return {
              id: c.id,
              defId: c.defId,
              name: def.name,
              cost: effCost(c),
              power: def.power,
              blocker: def.blocker,
              text: def.text,
            };
          })
        : undefined,
    };
  };

  return {
    ...base,
    current: game.current,
    first: game.first,
    turnNo: game.players[0].turns + game.players[1].turns,
    me: make(viewer, true),
    opp: make(1 - viewer, false),
    pending: pendingView(game, viewer),
    winner: game.winner,
  };
}

function broadcast(game) {
  game.seats.forEach((s, i) => {
    if (s?.socketId) IO.to(s.socketId).emit('tcg:state', viewFor(game, i));
  });
  if (game.spectator?.socketId) {
    const state = viewFor(game, 0);
    state.spectator = true;
    state.me = { ...state.me };
    const other = viewFor(game, 1);
    state.opp.hand = other.me.hand;
    if (state.pending) state.pending.mine = false;
    IO.to(game.spectator.socketId).emit('tcg:state', state);
  }
}

function broadcastLobby(game) {
  for (const participant of game.lobby.members) {
    if (participant.socketId) IO.to(participant.socketId).emit('tcg:lobby', {
      expected: game.lobby.expected,
      joined: game.lobby.members.length,
      role: participant.role,
      error: game.lobby.error,
    });
  }
}

function scheduleCleanupIfEmpty(game) {
  const connected = game.lobby
    ? game.lobby.members.some((member) => member.socketId)
    : game.seats.some((seat) => seat?.connected);
  if (connected) return;
  clearTimeout(game.cleanup);
  game.cleanup = setTimeout(() => {
    clearTimeout(game.timer);
    clearTimeout(game.cpuTimer);
    if (games.get(game.roomId) === game) games.delete(game.roomId);
  }, 10 * 60 * 1000);
}

function settle(game) {
  checkWin(game);
  flushAfterQueue(game);
  if (game.phase === 'playing' && !game.pending && !game.afterQueue?.length && game.resumeCopiedAttack) {
    const resume = game.resumeCopiedAttack;
    game.resumeCopiedAttack = null;
    resume();
    flushAfterQueue(game);
  }
  checkWin(game);
  broadcast(game);
  scheduleCpu(game);
}

// ===== CPU（ソロ用） =====
const cpuVal = (c) => power(c) + CARD_DEFS[c.defId].cost * 0.5 + (CARD_DEFS[c.defId].blocker ? 1 : 0);
// 失敗すると自分が損をする効果を持つカードは、CPUは使わない
const CPU_AVOID_ABILITY = new Set(['hip', 'hop', 'discj', 'papas', 'moai', 'jaguar', 'seki']);
const CPU_AVOID_ATTACK = new Set(['magellan', 'hody', 'uk', 'compo', 'gig', 'mosh']);

function scheduleCpu(game) {
  if (game.phase !== 'playing' || game.cpuTimer) return;
  const cpu = game.seats.findIndex((s) => s?.cpu);
  if (cpu < 0) return;
  const p = game.pending;
  if (p?.kind === 'quiz' && p.auto) return;
  if (p ? p.owner !== cpu : game.current !== cpu) return;
  game.cpuTimer = setTimeout(() => {
    game.cpuTimer = null;
    if (game.phase !== 'playing') return;
    try {
      cpuStep(game, cpu);
    } catch (e) {
      if (!(e instanceof GameError)) console.error('[tcg] cpu error', e);
      try {
        cpuRecover(game, cpu);
      } catch (e2) {
        console.error('[tcg] cpu recover error', e2);
      }
    }
    settle(game);
  }, game.pending?.kind === 'order' ? 300 : game.pending ? 800 : 1200);
}

// 失敗した場合は何もしない選択に倒して、進行を止めない
function cpuRecover(game, cpu) {
  const p = game.pending;
  if (p && p.owner === cpu) {
    clearTimeout(game.timer);
    game.pending = null;
    if (p.kind === 'block') {
      addLog(game, 'ブロックしなかった。');
      const f = findChar(game, p.attId);
      if (f) resolveUnblocked(game, f.c, f.pi);
      else game.combat = null;
    } else if (p.kind === 'order') p.cb(cpu);
    else p.cb(null);
    return;
  }
  if (!p && game.current === cpu) actEnd(game, cpu);
}

function cpuStep(game, cpu) {
  const p = game.pending;
  if (p) {
    if (p.owner !== cpu) return;
    if (p.kind === 'quiz' && p.auto) return;
    cpuResolvePending(game, cpu, p);
    return;
  }
  if (game.current !== cpu) return;
  const P = game.players[cpu];
  const O = game.players[1 - cpu];
  const turnNo = game.players[0].turns + game.players[1].turns;
  if (game.cpuTurnNo !== turnNo) {
    game.cpuTurnNo = turnNo;
    game.cpuActs = 0;
    game.cpuTried = new Set();
  }
  game.cpuActs += 1;
  if (game.cpuActs > 40) {
    actEnd(game, cpu);
    return;
  }

  // 1. 起動効果（回復系は攻撃後に回すため、ここでは使わない）
  for (const c of P.board) {
    const key = `a${c.id}`;
    if (game.cpuTried.has(key) || !ACTIVE_CARDS.has(c.defId) || CPU_AVOID_ABILITY.has(c.defId) || CPU_RECOVER[c.defId] || c.defId === 'coffeeMonkeys') continue;
    const def = CARD_DEFS[c.defId];
    if (c.abilityLocked || (c.defId !== 'beloBetty' && c.abilityUsed) || (c.defId === 'shBraham' && !verses(game, cpu).length)) continue;
    if (def.restCost && c.rested) continue;
    if (c.defId === 'beloBetty' && c.rested) continue;
    let genre = '';
    if (c.defId === 'mugicha') {
      genre = MUGICHA_GENRES.find((g) => !c.genresUsed.includes(g));
      if (!genre) continue;
    }
    game.cpuTried.add(key);
    activateAbility(game, cpu, c.id, genre);
    return;
  }

  // 2. カードを出す
  const playable = P.hand.filter((c) => effCost(c) <= P.cost);
  if (playable.length) {
    const score = (c) => CARD_DEFS[c.defId].cost * 2 + CARD_DEFS[c.defId].power;
    playable.sort((a, b) => score(b) - score(a));
    const free = [0, 1, 2, 3, 4].find((s) => !P.board.some((c) => c.slot === s));
    if (free !== undefined) {
      actPlay(game, cpu, playable[0].id, free);
      return;
    }
    const weakest = [...P.board].sort((a, b) => cpuVal(a) - cpuVal(b))[0];
    const cand = playable.find((c) => {
      const d = CARD_DEFS[c.defId];
      return d.power + d.cost * 0.5 + (d.blocker ? 1 : 0) >= cpuVal(weakest) + 1.5;
    });
    if (cand && weakest) {
      actPlay(game, cpu, cand.id, weakest.slot);
      return;
    }
  }

  // 3. 攻撃
  const blockers = O.board.filter((c) => isBlocker(c) && !c.rested);
  const maxBlock = blockers.reduce((m, c) => Math.max(m, power(c)), 0);
  const attackers = P.board
    .filter((c) => !c.rested && !c.noAttack && canAttackNow(P, c) && !CPU_AVOID_ATTACK.has(c.defId) && !game.cpuTried.has(`t${c.id}`))
    .sort((a, b) => power(b) - power(a));
  const enemyMax = O.board.reduce((m, c) => Math.max(m, power(c)), 0);

  // リーサル判定：相手のブロッカーが強い順に攻撃を止める前提で、残りの攻撃でライフを削り切れるか
  const lethal = cpuLethal(O, attackers, blockers.length);
  if (lethal && attackers.length) {
    const att = attackers[attackers.length - 1];
    game.cpuTried.add(`t${att.id}`);
    actAttack(game, cpu, att.id, 'player');
    return;
  }
  const lastLife = O.life <= 1;

  for (const att of attackers) {
    const ap = power(att);
    // ブロッカーは、相手の盤面に自分より強いキャラがいるなら攻撃せず防御に回す
    if (CARD_DEFS[att.defId].blocker && enemyMax >= ap && !(lastLife && !blockers.length)) continue;
    const targets = O.board
      .filter((t) => !t.untargetable && (t.rested || att.hitActive) && (ap > power(t) || (ap === power(t) && CARD_DEFS[t.defId].cost > CARD_DEFS[att.defId].cost)))
      .sort((a, b) => cpuVal(b) - cpuVal(a));
    const lifeOpen = !blockers.length || ap > maxBlock;
    let target = null;
    if (lastLife && lifeOpen) target = 'player';
    else if (targets.length && (lifeOpen || O.life > 1)) target = targets[0].id;
    else if (lifeOpen) target = 'player';
    if (target === null) continue;
    game.cpuTried.add(`t${att.id}`);
    actAttack(game, cpu, att.id, target);
    return;
  }

  // 4. 攻撃後に、ダウンした攻撃役を回復して再攻撃できる状況なら回復系の効果を使う
  const coffee = P.board.find((c) => c.defId === 'coffeeMonkeys' && c.rested && !c.abilityUsed &&
    !game.cpuTried.has(`a${c.id}`) && !c.noAttack && canAttackNow(P, c));
  if (coffee) {
    game.cpuTried.add(`a${coffee.id}`);
    game.cpuTried.delete(`t${coffee.id}`);
    activateAbility(game, cpu, coffee.id, '');
    return;
  }
  for (const c of P.board) {
    const key = `a${c.id}`;
    const need = CPU_RECOVER[c.defId];
    if (!need || game.cpuTried.has(key) || c.abilityUsed || (CARD_DEFS[c.defId].restCost && c.rested)) continue;
    const ready = P.board.filter(
      (x) => x.rested && x.id !== c.id && !x.noAttack && canAttackNow(P, x) && !CPU_AVOID_ATTACK.has(x.defId) && need.match(x)
    );
    if (ready.length < need.min) continue;
    game.cpuTried.add(key);
    activateAbility(game, cpu, c.id, '');
    for (const k of [...game.cpuTried]) if (k.startsWith('t')) game.cpuTried.delete(k);
    return;
  }

  actEnd(game, cpu);
}

// 回復系の起動効果：回復対象の条件と、使う価値のある最低対象数
const CPU_RECOVER = {
  kavell: { match: () => true, min: 1 },
  dragon: { match: () => true, min: 2 },
  ahiru: { match: (x) => x.defId === 'beloBetty', min: 1 },
  ushiarno: { match: (x) => x.defId === 'morley', min: 1 },
};

function cpuLethal(O, attackers, blockerCount) {
  const powers = attackers.map(power).sort((a, b) => b - a).slice(blockerCount);
  if (!powers.length) return false;
  const run = (list) => {
    let life = O.life;
    let hp = O.lifeHp;
    for (const p of list) {
      hp -= p;
      if (hp <= 0) {
        life -= 1;
        hp = LIFE_HP;
        if (life <= 0) return true;
      }
    }
    return false;
  };
  return run(powers) || run([...powers].reverse());
}

function cpuResolvePending(game, cpu, p) {
  if (p.kind === 'mulligan') {
    const playable = game.players[cpu].hand.filter((card) => effCost(card) <= 3).length;
    clearTimeout(game.timer);
    game.pending = null;
    p.cb(playable === 0);
    return;
  }
  if (p.kind === 'order') {
    clearTimeout(game.timer);
    game.pending = null;
    p.cb(cpu);
    return;
  }
  if (p.kind === 'choose') {
    const id = cpuChoose(game, cpu, p);
    clearTimeout(game.timer);
    game.pending = null;
    p.cb(id);
    return;
  }
  if (p.kind === 'effectChoice') {
    clearTimeout(game.timer);
    game.pending = null;
    p.cb(p.options[0]?.id || null);
    return;
  }
  if (p.kind === 'discard') {
    const opts = p.options;
    const cost = (o) => CARD_DEFS[o.defId].cost * 2 + CARD_DEFS[o.defId].power;
    const sorted = [...opts].sort((a, b) => cost(a) - cost(b));
    const pick = p.source === 'trash' ? sorted[sorted.length - 1] : sorted[0];
    resolveDiscard(game, p, pick ? pick.id : 0);
    return;
  }
  if (p.kind === 'block') {
    const f = findChar(game, p.attId);
    const att = f?.c;
    const opts = p.options.map((id) => game.players[cpu].board.find((c) => c.id === id)).filter(Boolean);
    let pick = null;
    if (att) {
      const ap = power(att);
      const strong = opts.filter((c) => power(c) >= ap).sort((a, b) => cpuVal(a) - cpuVal(b))[0];
      const direct = game.combat?.target === 'player';
      if (strong) pick = strong;
      else if (direct && game.players[cpu].life <= 1) pick = [...opts].sort((a, b) => power(b) - power(a))[0];
    }
    actBlock(game, cpu, pick ? pick.id : null);
    return;
  }
  cpuRecover(game, cpu);
}

function cpuChoose(game, cpu, p) {
  const found = p.options.map((id) => findChar(game, id)).filter(Boolean);
  if (!found.length) return null;
  const own = found.filter((f) => f.pi === cpu);
  const enemy = found.filter((f) => f.pi !== cpu);
  const byVal = (list, desc) => [...list].sort((a, b) => (desc ? 1 : -1) * (cpuVal(b.c) - cpuVal(a.c)))[0]?.c.id ?? null;
  if (!enemy.length) {
    if (/回復/.test(p.title)) {
      const P = game.players[cpu];
      const ready = own.filter((f) => f.c.rested && canAttackNow(P, f.c) && !f.c.noAttack && !CPU_AVOID_ATTACK.has(f.c.defId));
      const best = [...(ready.length ? ready : own)].sort((a, b) => power(b.c) - power(a.c))[0];
      return best?.c.id ?? null;
    }
    if (/パワーを上げる|効果を与える|パワー\+/.test(p.title)) {
      const P = game.players[cpu];
      const ready = own.filter((f) => !f.c.rested && !f.c.noAttack && (f.c.haste || canAttackNow(P, f.c)) && !CPU_AVOID_ATTACK.has(f.c.defId));
      const pool = ready.length ? ready : own;
      return byVal(pool, true);
    }
    if (/スキップ可/.test(p.title)) return null;
    return byVal(own, false);
  }
  if (own.length) return /回復/.test(p.title) ? byVal(own, true) : byVal(enemy, true);
  return byVal(enemy, true);
}


// ===== Socket =====
export function setupTcgMode(io, { questionLoader = loadTagQuestion } = {}) {
  IO = io;

  io.on('connection', (socket) => {
    const withGame = (fn) => {
      const roomId = socket.data.tcgRoom;
      const seat = socket.data.tcgSeat;
      const game = games.get(roomId);
      if (!game || seat === undefined) return;
      try {
        if (seat < 0) fail('観戦中は操作できません。');
        if (game.seats[seat]?.socketId !== socket.id) fail('この接続は既に切り替わっています。');
        fn(game, seat);
        settle(game);
      } catch (e) {
        if (e instanceof GameError) socket.emit('tcg:error', { message: e.message });
        else {
          console.error('[tcg] error', e);
          socket.emit('tcg:error', { message: 'サーバーエラーが発生しました。' });
        }
      }
    };

    const needPlaying = (game, seat) => {
      if (game.phase !== 'playing') fail('対戦中ではありません。');
      return seat;
    };

    const needMyFreeTurn = (game, seat) => {
      needPlaying(game, seat);
      if (game.current !== seat) fail('相手のターンです。');
      if (game.pending) fail('解決中の処理があります。');
    };

    socket.on('tcg:join', (payload = {}) => {
      const roomId = String(payload.roomId || '').slice(0, 32);
      const clientId = String(payload.clientId || '').slice(0, 64);
      const name = String(payload.name || 'プレイヤー').slice(0, 20);
      if (!roomId || !clientId) return;

      let game = games.get(roomId);
      if (!game) {
        game = createGame(roomId, questionLoader);
        games.set(roomId, game);
      }
      clearTimeout(game.cleanup);

      if (game.lobby) {
        const token = String(payload.token || '');
        if (game.lobby.tokens && !game.lobby.tokens.has(token)) {
          socket.emit('tcg:error', { message: 'フリーマッチの参加者として入室してください。', fatal: true });
          return;
        }
        const invitedName = game.lobby.names?.get(token);
        let member = game.lobby.members.find((m) => game.lobby.tokens ? m.token === token : m.clientId === clientId);
        if (!member) {
          if (game.phase !== 'waiting' || game.lobby.members.length >= game.lobby.expected) {
            socket.emit('tcg:error', { message: 'この部屋はすでに満員です。', fatal: true });
            return;
          }
          member = { clientId: game.lobby.tokens ? token : clientId, token, name: invitedName || name, socketId: socket.id, role: null, deck: null };
          game.lobby.members.push(member);
        } else {
          member.socketId = socket.id;
          member.name = invitedName || name;
        }
        socket.data.tcgRoom = roomId;
        socket.data.tcgClientId = member.clientId;
        if (game.phase === 'waiting') {
          socket.data.tcgSeat = -1;
          broadcastLobby(game);
        } else {
          const seat = game.seats.findIndex((s) => s?.clientId === member.clientId);
          socket.data.tcgSeat = seat;
          if (seat >= 0) Object.assign(game.seats[seat], { socketId: socket.id, connected: true });
          else if (game.spectator?.clientId === member.clientId) game.spectator.socketId = socket.id;
          broadcast(game);
        }
        return;
      }

      let seat = game.seats.findIndex((s) => s && s.clientId === clientId);
      if (seat === -1) {
        seat = game.seats.findIndex((s) => !s);
        if (seat === -1 || game.phase !== 'waiting') {
          socket.emit('tcg:error', { message: 'この部屋はすでに満員です。', fatal: true });
          return;
        }
        const deck = normalizeDeck(payload.deck);
        if (!deck) {
          socket.emit('tcg:error', { message: 'デッキが不正です（30枚・同名カードは3枚まで）。', fatal: true });
          return;
        }
        if (payload.solo && roomId.startsWith('solo-')) {
          if (payload.cpuQuizMode != null && payload.cpuQuizMode !== 'auto' && payload.cpuQuizMode !== 'manual') {
            socket.emit('tcg:error', { message: 'CPUの回答方法が不正です。', fatal: true });
            return;
          }
          if (payload.cpuQuizMode === 'auto') {
            if (typeof payload.cpuAccuracy !== 'string' || !/^(100|[1-9]?\d)$/.test(payload.cpuAccuracy)) {
              socket.emit('tcg:error', { message: 'CPUの正答率は0〜100の整数で指定してください。', fatal: true });
              return;
            }
            game.cpuQuizAccuracy = Number(payload.cpuAccuracy);
          }
        }
        game.seats[seat] = { clientId, name, socketId: socket.id, connected: true, deck };
        if (payload.solo && roomId.startsWith('solo-') && !game.seats[1 - seat]) {
          const presets = [
            ['standard', 'スタンダード', STANDARD_DECK],
            ['villains', 'ヴィランズ', VILLAINS_DECK],
            ['revolution', '革命軍', REVOLUTIONARY_DECK],
            ['world', '世界会議', WORLD_DECK],
            ['kid', 'キッド海賊団', KID_DECK],
            ['prisoner', '囚人', PRISONER_DECK],
            ['shabondy', 'シャボン舞う諸島', SHABONDY_DECK],
            ['walrus', 'セイウチの学校', WALRUS_DECK],
            ['shandia', 'シャンディア', SHANDIA_DECK],
          ].filter(([, , d]) => normalizeDeck(d));
          const wanted = presets.find(([k]) => k === payload.cpuDeck);
          const mineDeck = normalizeDeck(payload.cpuCards);
          const [, label, cpuDeck] = mineDeck
            ? ['my', `マイデッキ：${String(payload.cpuName || '').slice(0, 12)}`, mineDeck]
            : wanted || presets[rnd(presets.length)];
          game.seats[1 - seat] = {
            clientId: 'cpu',
            name: `CPU（${label}）`,
            socketId: null,
            connected: true,
            deck: normalizeDeck(cpuDeck),
            cpu: true,
          };
          game.solo = true;
        }
      } else {
        Object.assign(game.seats[seat], { socketId: socket.id, connected: true, name });
      }

      socket.data.tcgRoom = roomId;
      socket.data.tcgSeat = seat;

      if (game.phase === 'waiting' && game.seats[0] && game.seats[1]) startGame(game);
      settle(game);
    });

    socket.on('tcg:select-role', ({ role, deck } = {}) => {
      const game = games.get(socket.data.tcgRoom);
      if (!game?.lobby || game.phase !== 'waiting') {
        socket.emit('tcg:error', { message: '今は役割を選択できません。' });
        return;
      }
      const member = game.lobby.members.find((m) => m.clientId === socket.data.tcgClientId && m.socketId === socket.id);
      if (!member) return;
      if (role !== 'player' && !(role === 'spectator' && game.lobby.expected === 3)) {
        socket.emit('tcg:error', { message: '役割が正しくありません。' });
        return;
      }
      const normalized = role === 'player' ? normalizeDeck(deck) : null;
      if (role === 'player' && !normalized) {
        socket.emit('tcg:error', { message: 'デッキが不正です（30枚・同名カードは3枚まで）。' });
        return;
      }
      member.role = role;
      member.deck = normalized;
      game.lobby.error = '';
      const members = game.lobby.members;
      if (members.length === game.lobby.expected && members.every((m) => m.role)) {
        const players = members.filter((m) => m.role === 'player');
        if (players.length !== 2) {
          for (const m of members) { m.role = null; m.deck = null; }
          game.lobby.error = 'プレイ人数が合いません。デッキを選び直してください。';
        } else {
          game.seats = players.map((m) => ({ ...m, connected: true }));
          game.spectator = members.find((m) => m.role === 'spectator') || null;
          for (const [index, player] of game.seats.entries()) {
            const playerSocket = io.sockets.sockets.get(player.socketId);
            if (playerSocket) playerSocket.data.tcgSeat = index;
          }
          startGame(game);
          settle(game);
          return;
        }
      }
      broadcastLobby(game);
    });

    socket.on('tcg:play', ({ cardId, slot } = {}) =>
      withGame((game, seat) => {
        needMyFreeTurn(game, seat);
        actPlay(game, seat, Number(cardId), Number(slot));
      })
    );

    socket.on('tcg:discard', ({ cardId } = {}) =>
      withGame((game, seat) => {
        needPlaying(game, seat);
        const pending = game.pending;
        if (!pending || pending.kind !== 'discard' || pending.owner !== seat) fail('今はカードを捨てられません。');
        resolveDiscard(game, pending, Number(cardId));
      })
    );

    socket.on('tcg:common', ({ cost } = {}) =>
      withGame((game, seat) => {
        needMyFreeTurn(game, seat);
        actCommon(game, seat, Number(cost));
      })
    );

    socket.on('tcg:attack', ({ attackerId, target } = {}) =>
      withGame((game, seat) => {
        needMyFreeTurn(game, seat);
        actAttack(game, seat, Number(attackerId), target === 'player' ? 'player' : Number(target));
      })
    );

    socket.on('tcg:ability', ({ charId, genre } = {}) =>
      withGame((game, seat) => {
        needMyFreeTurn(game, seat);
        activateAbility(game, seat, Number(charId), String(genre || ''));
      })
    );

    socket.on('tcg:answer', ({ text } = {}) =>
      withGame((game, seat) => {
        needPlaying(game, seat);
        const p = game.pending;
        if (!p || p.kind !== 'quiz' || p.owner !== seat) fail('今は回答できません。');
        const answer = Array.isArray(text)
          ? text.map((value) => String(value))
          : p.strictDeadline ? String(text ?? '') : String(text ?? '').slice(0, 200);
        resolveQuiz(game, p, answer, p.strictDeadline && Date.now() >= p.deadline);
      })
    );

    socket.on('tcg:block', ({ blockerId } = {}) =>
      withGame((game, seat) => {
        needPlaying(game, seat);
        actBlock(game, seat, blockerId ? Number(blockerId) : null);
      })
    );

    socket.on('tcg:choose', ({ targetId } = {}) =>
      withGame((game, seat) => {
        needPlaying(game, seat);
        const p = game.pending;
        if (!p || p.kind !== 'choose' || p.owner !== seat) fail('今は選択できません。');
        const id = targetId ? Number(targetId) : null;
        if (id !== null && !p.options.includes(id)) fail('その対象は選べません。');
        clearTimeout(game.timer);
        game.pending = null;
        p.cb(id);
      })
    );

    socket.on('tcg:effect-choice', ({ choice } = {}) =>
      withGame((game, seat) => {
        needPlaying(game, seat);
        const p = game.pending;
        if (!p || p.kind !== 'effectChoice' || p.owner !== seat) fail('今は効果を選択できません。');
        if (choice !== null && !p.options.some((option) => option.id === choice)) fail('その効果は選べません。');
        clearTimeout(game.timer);
        game.pending = null;
        p.cb(choice);
      })
    );

    socket.on('tcg:mulligan', ({ redraw } = {}) =>
      withGame((game, seat) => {
        needPlaying(game, seat);
        const p = game.pending;
        if (!p || p.kind !== 'mulligan' || p.owner !== seat) fail('今は初手を選択できません。');
        if (typeof redraw !== 'boolean') fail('初手の選択が正しくありません。');
        clearTimeout(game.timer);
        game.pending = null;
        p.cb(redraw);
      })
    );

    socket.on('tcg:order', ({ first } = {}) =>
      withGame((game, seat) => {
        needPlaying(game, seat);
        const p = game.pending;
        if (!p || p.kind !== 'order' || p.owner !== seat) fail('今は先攻・後攻を選べません。');
        clearTimeout(game.timer);
        game.pending = null;
        p.cb(first ? seat : 1 - seat);
      })
    );

    socket.on('tcg:end', () =>
      withGame((game, seat) => {
        needMyFreeTurn(game, seat);
        actEnd(game, seat);
      })
    );

    socket.on('tcg:surrender', () =>
      withGame((game, seat) => {
        needPlaying(game, seat);
        finishGame(game, 1 - seat, `${game.seats[seat].name} が降参した`);
      })
    );

    socket.on('disconnect', () => {
      const game = games.get(socket.data.tcgRoom);
      const seat = socket.data.tcgSeat;
      if (!game || seat === undefined) return;
      if (game.lobby) {
        const member = game.lobby.members.find((m) => m.clientId === socket.data.tcgClientId);
        if (!member || member.socketId !== socket.id) return;
        member.socketId = null;
        if (seat < 0 && game.spectator) game.spectator.socketId = null;
        if (seat < 0) {
          if (game.phase === 'waiting') broadcastLobby(game);
          scheduleCleanupIfEmpty(game);
          return;
        }
      }
      const s = game.seats[seat];
      if (!s || s.socketId !== socket.id) return;
      s.connected = false;
      s.socketId = null;
      broadcast(game);
      scheduleCleanupIfEmpty(game);
    });
  });

  return {
    prepareFreeRoom(roomId, expected, participants = null) {
      const previous = games.get(String(roomId));
      if (previous && previous.phase !== 'finished') return false;
      if (previous) {
        clearTimeout(previous.cleanup);
        clearTimeout(previous.timer);
        clearTimeout(previous.cpuTimer);
      }
      const game = createGame(String(roomId), questionLoader);
      const tokens = participants?.map((participant) =>
        typeof participant === 'string' ? participant : String(participant?.token || '')
      ).filter(Boolean);
      const names = new Map(
        (participants || [])
          .filter((participant) => typeof participant !== 'string' && participant?.token && participant?.name)
          .map((participant) => [String(participant.token), String(participant.name).slice(0, 20)])
      );
      game.lobby = {
        expected,
        members: [],
        error: '',
        tokens: participants ? new Set(tokens || []) : null,
        names,
      };
      games.set(game.roomId, game);
      return true;
    },
  };
}
