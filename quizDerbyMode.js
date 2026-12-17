import { makeTagQuestion } from './lib/tcgTagQuestions.js';
import {
  DERBY_TAGS, DERBY_RACES, DERBY_QUIZ_MS, DERBY_BET_MS, DERBY_REVEAL_MS, DERBY_RACE_MS,
  DERBY_TICK_MS, DERBY_FINISH_PLACES, DERBY_FINISH_DISPLAY_MS, DERBY_RESULT_MS,
  shuffleDerby, createDerbyHorses, derbyOdds, derbyBetWins, advanceDerbyRace, answerDerbyHorse,
} from './lib/quizDerby.js';

async function loadApprovedQuestions() {
  const { default: db } = await import('./lib/db.js');
  return db.query(`SELECT id, type, question, question_text, correct_answer, options_json, alt_answers_json, tags_json
    FROM question_submissions WHERE status = 'approved' AND type IN ('single','multi','order','text')`);
}

function parseTags(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.error('[quiz-derby] 問題のタグが不正です:', error.message);
    return [];
  }
}

function makeBank(rows) {
  const empty = () => ({ choice: [], text: [], order: [] });
  const all = empty();
  const tags = new Map(DERBY_TAGS.map((tag) => [tag, empty()]));
  for (const row of rows) {
    const category = row.type === 'single' || row.type === 'multi' ? 'choice' : row.type;
    if (!Object.hasOwn(all, category)) continue;
    const question = makeTagQuestion({ ...row, question: row.question || row.question_text }, '');
    if (!question) continue;
    const entry = { id: String(row.id), question };
    all[category].push(entry);
    for (const tag of new Set(parseTags(row.tags_json))) tags.get(tag)?.[category].push(entry);
  }
  const complete = (pool) => pool.choice.length && pool.text.length && pool.order.length;
  if (!complete(all)) throw new Error('承認済み問題の選択・記述・並び替えが不足しています。');
  for (const [tag, pool] of tags) if (!complete(pool)) tags.delete(tag);
  if (!tags.size) throw new Error('応援クイズに必要な形式が揃った物語タグがありません。');
  return { all, tags };
}

export function setupQuizDerbyMode(io, { questionLoader = loadApprovedQuestions } = {}) {
  const games = new Map();

  function clearTimers(game) {
    clearTimeout(game.timer);
    clearTimeout(game.tick);
    clearTimeout(game.cleanup);
  }

  function snapshot(game, seat) {
    const player = game.players[seat];
    const question = player.question;
    const publicBets = ['bet-reveal', 'race', 'race-finish'].includes(game.phase);
    const serializeBets = (bets) => bets.map((bet) => ({ ...bet, amount: bet.amount.toString() }));
    return {
      phase: game.phase, roomId: game.roomId, you: seat, round: game.round,
      deadline: game.deadline, error: game.error,
      players: game.players.map((p) => ({
        name: p.name, coins: p.coins.toString(), connected: !!p.socketId,
        ...(publicBets ? { bets: serializeBets(p.bets) } : {}),
      })),
      horses: game.horses?.map((horse) => ({
        id: horse.id, name: horse.name, tag: horse.tag, speed: horse.speed,
        stamina: horse.stamina, quiz: horse.quiz, pace: horse.pace, style: horse.style,
        distance: horse.distance || 0, finishTime: horse.finishTime ?? null,
        fallen: !!horse.fallenUntil && horse.fallenUntil > game.raceSecond,
        correct: horse.correct || 0, attempts: horse.attempts || 0,
        winOdds: horse.winOdds,
        placeOdds: horse.placeOdds,
      })),
      question: question ? {
        id: question.seq, type: question.entry.question.type,
        text: question.entry.question.lines.join('\n'), options: question.entry.question.options,
        horse: question.horse,
      } : null,
      quizCorrect: player.quizCorrect, quizWrong: player.quizWrong, quizDone: player.quizDone,
      feedback: player.feedback,
      bets: serializeBets(player.bets),
      result: game.result,
      ready: player.ready,
      winners: game.winners,
    };
  }

  function broadcast(game) {
    game.players.forEach((player, seat) => {
      if (player.socketId) io.to(player.socketId).emit('derby:state', snapshot(game, seat));
    });
  }

  function schedule(game, duration, callback) {
    clearTimeout(game.timer);
    game.deadline = Date.now() + duration;
    game.timer = setTimeout(() => {
      try {
        callback(game);
        broadcast(game);
      } catch (error) {
        failGame(game, error);
      }
    }, duration);
  }

  function failGame(game, error) {
    console.error('[quiz-derby]', error);
    clearTimeout(game.timer);
    clearTimeout(game.tick);
    game.phase = 'error';
    game.deadline = null;
    game.error = error.message || 'ゲームの処理に失敗しました。';
    broadcast(game);
  }

  function nextQuestion(game, player, horse = null) {
    if (!player.bag.length) player.bag = shuffleDerby([
      'choice', 'choice', 'choice', 'choice', 'choice', 'choice', 'choice', 'choice', 'text', 'order',
    ]);
    const category = player.bag.pop();
    const tag = horse === null ? null : game.horses[horse].tag;
    const pool = (tag === null ? game.bank.all : game.bank.tags.get(tag))[category];
    const key = `${tag ?? 'all'}:${category}`;
    let used = player.used.get(key);
    if (!used) player.used.set(key, used = new Set());
    let available = pool.filter((entry) => !used.has(entry.id));
    if (!available.length) {
      used.clear();
      available = pool;
    }
    const entry = available[Math.floor(Math.random() * available.length)];
    used.add(entry.id);
    player.question = { entry, horse, seq: ++game.questionSeq };
  }

  function startRound(game) {
    game.round++;
    game.phase = 'quiz';
    game.result = null;
    game.horses = createDerbyHorses([...game.bank.tags.keys()]);
    for (const horse of game.horses) {
      horse.winOdds = derbyOdds(game.horses, 'win', [horse.id]);
      horse.placeOdds = derbyOdds(game.horses, 'place', [horse.id]);
    }
    for (const player of game.players) {
      player.quizCorrect = 0;
      player.quizWrong = 0;
      player.quizDone = false;
      player.bets = [];
      player.feedback = null;
      player.ready = false;
      player.bag = [];
      nextQuestion(game, player);
    }
    schedule(game, DERBY_QUIZ_MS, startBetting);
  }

  function startBetting(game) {
    if (game.phase !== 'quiz') return;
    game.phase = 'betting';
    for (const player of game.players) {
      player.question = null;
      player.quizDone = true;
      player.feedback = null;
    }
    schedule(game, DERBY_BET_MS, revealBets);
  }

  function revealBets(game) {
    if (game.phase !== 'betting') return;
    game.phase = 'bet-reveal';
    schedule(game, DERBY_REVEAL_MS, startRace);
  }

  function startRace(game) {
    if (game.phase !== 'bet-reveal') return;
    game.phase = 'race';
    game.raceStart = Date.now();
    game.raceSecond = 0;
    game.raceTick = 0;
    for (const horse of game.horses) {
      horse.distance = 0;
      horse.speedBoost = 0;
      horse.staminaBoost = 0;
      horse.correct = 0;
      horse.attempts = 0;
      horse.finishTime = null;
      horse.fallenUntil = 0;
      horse.hasFallen = false;
      horse.form = 0.75 + Math.random() * 0.5;
      horse.variation = Array.from({ length: 12 }, () => 0.85 + Math.random() * 0.3);
    }
    for (const player of game.players) player.feedback = null;
    schedule(game, DERBY_RACE_MS, finishRace);
    scheduleTick(game);
  }

  function advanceRace(game) {
    const elapsedTicks = Math.min(DERBY_RACE_MS / DERBY_TICK_MS, Math.floor((Date.now() - game.raceStart) / DERBY_TICK_MS));
    while (game.raceTick < elapsedTicks) {
      game.raceTick++;
      game.raceSecond = game.raceTick * DERBY_TICK_MS / 1000;
      const finished = advanceDerbyRace(game.horses, game.raceSecond, Math.random, DERBY_TICK_MS / 1000);
      for (const horse of finished) {
        for (const player of game.players) {
          if (player.question?.horse === horse.id) {
            player.question = null;
            player.feedback = { message: `${horse.name}がゴールしたため、応援クイズは終了しました。` };
          }
        }
      }
    }
  }

  function scheduleTick(game) {
    clearTimeout(game.tick);
    const delay = Math.max(1, game.raceStart + (game.raceTick + 1) * DERBY_TICK_MS - Date.now());
    game.tick = setTimeout(() => {
      if (game.phase !== 'race') return;
      try {
        advanceRace(game);
        broadcast(game);
        scheduleTick(game);
      } catch (error) {
        failGame(game, error);
      }
    }, delay);
  }

  function finishRace(game) {
    if (game.phase !== 'race') return;
    advanceRace(game);
    clearTimeout(game.tick);
    if (game.horses.filter((horse) => horse.finishTime !== null).length !== DERBY_FINISH_PLACES) throw new Error('3着までのゴールを確認できませんでした。');
    for (const player of game.players) {
      if (player.question) {
        player.question = null;
        player.feedback = { message: '3着がゴールしたため、応援クイズは終了しました。' };
      }
    }
    game.phase = 'race-finish';
    schedule(game, DERBY_FINISH_DISPLAY_MS, settleRace);
  }

  function settleRace(game) {
    if (game.phase !== 'race-finish') return;
    const ranking = game.horses.filter((horse) => horse.finishTime !== null)
      .sort((a, b) => a.finishTime - b.finishTime || a.id - b.id).map((horse) => horse.id);
    const payouts = game.players.map((player) => {
      let total = 0n;
      for (const bet of player.bets) {
        if (derbyBetWins(bet, ranking)) total += bet.amount * BigInt(bet.odds) / 10n;
      }
      player.coins += total;
      player.question = null;
      player.feedback = null;
      return total.toString();
    });
    game.result = { ranking, payouts };
    if (game.round === DERBY_RACES) {
      game.phase = 'finished';
      game.deadline = null;
      const max = game.players.reduce((best, player) => player.coins > best ? player.coins : best, 0n);
      game.winners = game.players.map((player, index) => player.coins === max ? index : null).filter((index) => index !== null);
    } else {
      game.phase = 'result';
      schedule(game, DERBY_RESULT_MS, startRound);
    }
  }

  function checkDeadline(game) {
    if (!game.deadline || Date.now() < game.deadline) return;
    if (game.phase === 'quiz') startBetting(game);
    else if (game.phase === 'betting') revealBets(game);
    else if (game.phase === 'bet-reveal') startRace(game);
    else if (game.phase === 'race') finishRace(game);
    else if (game.phase === 'race-finish') settleRace(game);
    else if (game.phase === 'result') startRound(game);
  }

  async function begin(game) {
    if (game.phase !== 'waiting' || game.players.some((player) => !player.socketId)) return;
    game.phase = 'loading';
    broadcast(game);
    try {
      game.bank = makeBank(await questionLoader());
      if (games.get(game.roomId) !== game || game.phase !== 'loading') return;
      startRound(game);
      broadcast(game);
    } catch (error) {
      if (games.get(game.roomId) === game && game.phase === 'loading') failGame(game, error);
    }
  }

  io.on('connection', (socket) => {
    socket.on('derby:join', ({ roomId, token } = {}) => {
      const game = games.get(String(roomId));
      const seat = game?.players.findIndex((player) => player.token === token) ?? -1;
      if (!game || seat < 0) {
        socket.emit('derby:error', { message: 'フリーマッチの参加者として入室してください。', fatal: true });
        return;
      }
      clearTimeout(game.cleanup);
      game.players[seat].socketId = socket.id;
      socket.data.derbyRoom = game.roomId;
      socket.data.derbySeat = seat;
      checkDeadline(game);
      broadcast(game);
      void begin(game);
    });

    socket.on('derby:action', (payload = {}, acknowledge) => {
      const game = games.get(socket.data.derbyRoom);
      const seat = socket.data.derbySeat;
      try {
        if (!game || !Number.isInteger(seat) || game.players[seat].socketId !== socket.id) throw new Error('接続を確認してください。');
        checkDeadline(game);
        if (game.phase === 'race') advanceRace(game);
        const player = game.players[seat];
        if (payload.type === 'answer') {
          if (!['quiz', 'race'].includes(game.phase) || !player.question ||
              payload.questionId !== player.question.seq) throw new Error('この問題には回答できません。');
          const question = player.question;
          const answer = Array.isArray(payload.answer)
            ? payload.answer.map((value) => String(value).slice(0, 200))
            : String(payload.answer ?? '').slice(0, 200);
          const correct = question.entry.question.check(answer);
          player.feedback = { correct, reveal: question.entry.question.reveal };
          player.question = null;
          if (game.phase === 'quiz') {
            if (correct) {
              player.coins += 300n;
              player.quizCorrect++;
            } else player.quizWrong++;
            if (player.quizWrong >= 3) player.quizDone = true;
            else nextQuestion(game, player);
            if (game.players.every((p) => p.quizDone)) startBetting(game);
          } else {
            answerDerbyHorse(game.horses[question.horse], correct);
          }
        } else if (payload.type === 'bet') {
          if (game.phase !== 'betting') throw new Error('今は賭けられません。');
          const picks = payload.picks;
          const type = payload.betType;
          if (!['win', 'place', 'trio'].includes(type) || !Array.isArray(picks) ||
              picks.length !== (type === 'trio' ? 3 : 1) ||
              picks.some((id) => !Number.isInteger(id) || id < 0 || id >= 8) ||
              new Set(picks).size !== picks.length) throw new Error('馬の選択が正しくありません。');
          if (typeof payload.amount !== 'string' || !/^[1-9]\d{0,59}$/.test(payload.amount)) throw new Error('賭け金を入力してください。');
          const amount = BigInt(payload.amount);
          if (amount % 100n !== 0n || amount > player.coins) throw new Error('賭け金は所持金以内の100コイン単位で入力してください。');
          player.coins -= amount;
          player.bets.push({ id: ++game.betSeq, type, picks: [...picks], amount, odds: derbyOdds(game.horses, type, picks) });
        } else if (payload.type === 'cancel-bet') {
          if (game.phase !== 'betting') throw new Error('今は賭けを取り消せません。');
          const index = player.bets.findIndex((bet) => bet.id === payload.betId);
          if (index < 0) throw new Error('賭けが見つかりません。');
          player.coins += player.bets[index].amount;
          player.bets.splice(index, 1);
        } else if (payload.type === 'support') {
          if (game.phase !== 'race' || !Number.isInteger(payload.horse) || payload.horse < 0 || payload.horse >= 8) throw new Error('今は応援できません。');
          if (player.question) throw new Error('先に応援クイズに回答してください。');
          if (game.horses[payload.horse].finishTime !== null) throw new Error('ゴール済みの馬は応援できません。');
          player.feedback = null;
          nextQuestion(game, player, payload.horse);
        } else if (payload.type === 'ready') {
          if (game.phase !== 'result') throw new Error('今は次のレースを開始できません。');
          player.ready = true;
          if (game.players.every((p) => p.ready)) startRound(game);
        } else throw new Error('操作が正しくありません。');
        broadcast(game);
        if (typeof acknowledge === 'function') acknowledge({ ok: true });
      } catch (error) {
        console.error('[quiz-derby] action error:', error.message);
        socket.emit('derby:error', { message: error.message });
        if (game) broadcast(game);
        if (typeof acknowledge === 'function') acknowledge({ ok: false });
      }
    });

    socket.on('disconnect', () => {
      const game = games.get(socket.data.derbyRoom);
      const player = game?.players[socket.data.derbySeat];
      if (!player || player.socketId !== socket.id) return;
      player.socketId = null;
      broadcast(game);
      if (game.players.every((p) => !p.socketId)) {
        game.cleanup = setTimeout(() => {
          clearTimers(game);
          if (games.get(game.roomId) === game) games.delete(game.roomId);
        }, 10 * 60 * 1000);
      }
    });
  });

  return {
    prepare(roomId, participants) {
      const key = String(roomId);
      if (!Array.isArray(participants) || participants.length < 1 || participants.length > 4 ||
          participants.some((p) => !p.token) || new Set(participants.map((p) => p.token)).size !== participants.length) return false;
      const previous = games.get(key);
      if (previous && !['finished', 'error'].includes(previous.phase)) return false;
      if (previous) clearTimers(previous);
      const game = {
        roomId: key, phase: 'waiting', round: 0, deadline: null, horses: null,
        result: null, winners: null, questionSeq: 0, betSeq: 0,
        players: participants.map((participant) => ({
          ...participant, socketId: null, coins: 10000n, bets: [], used: new Map(),
          bag: [], question: null, quizCorrect: 0, quizWrong: 0, quizDone: false, feedback: null, ready: false,
        })),
      };
      game.cleanup = setTimeout(() => {
        clearTimers(game);
        if (games.get(key) === game) games.delete(key);
      }, 10 * 60 * 1000);
      games.set(key, game);
      return true;
    },
    active(roomId) {
      const game = games.get(String(roomId));
      return !!game && !['finished', 'error'].includes(game.phase);
    },
  };
}
