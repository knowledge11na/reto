'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import io from 'socket.io-client';
import FreeRematchButtons from '../../../components/FreeRematchButtons.js';
import {
  derbyOdds, derbyBetNet, DERBY_QUIZ_MS, DERBY_BET_MS, DERBY_REVEAL_MS, DERBY_RACE_MS, DERBY_RESULT_MS, DERBY_TRACK_DISTANCE,
} from '../../../lib/quizDerby.js';

const card = 'rounded-2xl border border-slate-300 bg-white p-4 shadow-sm';
const button = 'rounded-lg bg-blue-700 px-4 py-2 font-bold text-white disabled:cursor-not-allowed disabled:opacity-40';
const field = 'rounded border border-slate-400 bg-white px-2 py-2 text-slate-900';
const grades = ['', 'D', 'C', 'B', 'A', 'S'];
const betNames = { win: '単勝', place: '複勝', trio: '3連単' };
const horseColors = [
  'bg-blue-700', 'bg-red-700', 'bg-emerald-700', 'bg-purple-700',
  'bg-orange-700', 'bg-cyan-700', 'bg-pink-700', 'bg-slate-700',
];
const coins = (value) => BigInt(value).toLocaleString('ja-JP');
const oddsLabel = (value) => `${(value / 10).toFixed(1)}倍`;
const phaseDurations = {
  quiz: DERBY_QUIZ_MS, betting: DERBY_BET_MS, 'bet-reveal': DERBY_REVEAL_MS,
  race: DERBY_RACE_MS, result: DERBY_RESULT_MS,
};
const remainingSeconds = (game, now) => game?.deadline
  ? Math.max(0, Math.ceil(Math.min(game.deadline - now, phaseDurations[game.phase] ?? Infinity) / 1000))
  : 0;

function HorseName({ horse }) {
  return <span className="inline-flex items-center gap-1">
    <span className={`${horseColors[horse.id]} inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white`}>
      {horse.id + 1}
    </span>
    <span>{horse.name}</span>
  </span>;
}

function Question({ question, horse, send }) {
  const [answer, setAnswer] = useState('');
  const [selected, setSelected] = useState([]);
  const [submitted, setSubmitted] = useState(false);
  const multiple = question.type === 'multi' || question.type === 'order';
  const valid = multiple
    ? selected.length > 0 && (question.type !== 'order' || selected.length === question.options.length)
    : !!answer.trim();
  const toggle = (option) => setSelected((current) =>
    current.includes(option) ? current.filter((value) => value !== option) : [...current, option]
  );
  return (
    <form className={`${card} space-y-3`} onSubmit={(event) => {
      event.preventDefault();
      if (!valid || submitted) return;
      setSubmitted(true);
      send('answer', { questionId: question.id, answer: multiple ? selected : answer }, () => setSubmitted(false));
    }}>
      <h2 className="font-bold">{question.horse === null ? '資金獲得クイズ' : `${horse.name}の応援クイズ`}</h2>
      <p className="whitespace-pre-wrap">{question.text}</p>
      {question.type === 'text' && <input className={`${field} w-full`} aria-label="回答" value={answer} onChange={(event) => setAnswer(event.target.value)} />}
      {question.type === 'single' && question.options.map((option, index) => (
        <label key={index} className="block rounded border p-2">
          <input type="radio" name={`question-${question.id}`} checked={answer === option} onChange={() => setAnswer(option)} /> {option}
        </label>
      ))}
      {question.type === 'multi' && question.options.map((option, index) => (
        <label key={index} className="block rounded border p-2">
          <input type="checkbox" checked={selected.includes(option)} onChange={() => toggle(option)} /> {option}
        </label>
      ))}
      {question.type === 'order' && <>
        <p>正しい順番に選んでください。もう一度押すと取り消せます。</p>
        <p>選択順：{selected.join(' → ') || '未選択'}</p>
        <div className="flex flex-wrap gap-2">{question.options.map((option, index) => (
          <button type="button" className={field} key={index} onClick={() => toggle(option)}>
            {selected.includes(option) ? `${selected.indexOf(option) + 1}. ` : ''}{option}
          </button>
        ))}</div>
      </>}
      <button className={button} disabled={!valid || submitted}>回答する</button>
    </form>
  );
}

function HorseStats({ horse }) {
  return <span>スピード {grades[horse.speed]} ／ スタミナ {grades[horse.stamina]} ／ クイズ {grades[horse.quiz]} ／ ペース配分 {grades[horse.pace]} ／ 脚質 {horse.style}</span>;
}

function Betting({ game, send }) {
  const [type, setType] = useState('win');
  const [picks, setPicks] = useState(['', '', '']);
  const [amount, setAmount] = useState('100');
  const count = type === 'trio' ? 3 : 1;
  const chosen = picks.slice(0, count);
  const validPicks = chosen.every((value) => value !== '') && new Set(chosen).size === count;
  const validAmount = /^[1-9]\d{0,59}$/.test(amount) && BigInt(amount) % 100n === 0n && BigInt(amount) <= BigInt(game.players[game.you].coins);
  const odds = validPicks ? derbyOdds(game.horses, type, chosen.map(Number)) : null;
  return <>
    <section className={`${card} space-y-3`}>
      <h2 className="text-lg font-bold">オッズ・出走馬</h2>
      <div className="grid gap-2 sm:grid-cols-2">{game.horses.map((horse) => (
        <div key={horse.id} className="rounded border bg-slate-50 p-2 text-sm">
          <b><HorseName horse={horse} /></b><br />
          <HorseStats horse={horse} /><br />
          応援タグ：{horse.tag}<br />
          単勝 {oddsLabel(horse.winOdds)} ／ 複勝 {oddsLabel(horse.placeOdds)}
        </div>
      ))}</div>
    </section>
    <section className={`${card} space-y-3`}>
      <h2 className="text-lg font-bold">賭ける</h2>
      <label className="block">賭け方{' '}
        <select className={field} value={type} onChange={(event) => { setType(event.target.value); setPicks(['', '', '']); }}>
          <option value="win">単勝（1着）</option>
          <option value="place">複勝（3着以内）</option>
          <option value="trio">3連単（1〜3着を順番どおり）</option>
        </select>
      </label>
      <div className="flex flex-wrap gap-2">{Array.from({ length: count }, (_, index) => (
        <label key={index}>{type === 'trio' ? `${index + 1}着` : '馬'}{' '}
          <select className={field} value={picks[index]} onChange={(event) => {
            const next = [...picks];
            next[index] = event.target.value;
            setPicks(next);
          }}>
            <option value="">選択</option>
            {game.horses.map((horse) => <option key={horse.id} value={horse.id}>{horse.id + 1}. {horse.name}</option>)}
          </select>
        </label>
      ))}</div>
      <label className="block">賭け金（100コイン単位）{' '}
        <input className={field} inputMode="numeric" value={amount} onChange={(event) => setAmount(event.target.value)} />
      </label>
      <p>オッズ：{odds === null ? '馬を選択してください' : oddsLabel(odds)}</p>
      <button type="button" className={button} disabled={!validPicks || !validAmount}
        onClick={() => send('bet', { betType: type, picks: chosen.map(Number), amount })}>賭けを追加</button>
      <p className="text-sm">所持金の範囲で何回でも追加できます。賭け金は追加時に差し引かれます。</p>
    </section>
    <section className={`${card} space-y-2`}>
      <h2 className="font-bold">自分の賭け</h2>
      {!game.bets.length && <p>まだ賭けていません。</p>}
      {game.bets.map((bet) => (
        <div key={bet.id} className="flex flex-wrap items-center gap-2 text-sm">
          <span>{betNames[bet.type]}：{bet.picks.map((id) => game.horses[id].name).join(' → ')} ／ {coins(bet.amount)}コイン ／ {oddsLabel(bet.odds)}</span>
          <button type="button" className={field} onClick={() => send('cancel-bet', { betId: bet.id })}>取消</button>
        </div>
      ))}
    </section>
  </>;
}

function Race({ game, now, send }) {
  const questionRef = useRef(null);
  const questionId = game.question?.id;
  useEffect(() => {
    if (questionId != null) questionRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [questionId]);

  const seconds = game.phase === 'race-finish' ? 0 : remainingSeconds(game, now);
  const ranked = [...game.horses].sort((a, b) => {
    if (a.finishTime != null && b.finishTime != null) return a.finishTime - b.finishTime || a.id - b.id;
    if (a.finishTime != null) return -1;
    if (b.finishTime != null) return 1;
    return b.distance - a.distance || a.id - b.id;
  });
  return <div className="grid items-start gap-3 md:grid-cols-2">
    <section className="top-0 z-10 rounded-2xl border-2 border-emerald-800 bg-emerald-900 p-2 text-white shadow-lg [@media(min-height:650px)]:sticky">
      <div className="mb-1 flex items-center justify-between gap-2 px-1">
        <h2 className="font-extrabold">🏁 第{game.round}レース</h2>
        <span className="text-sm font-bold">残り {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>
      </div>
      <div className="space-y-0.5 rounded-lg bg-emerald-800 p-1">
        {game.horses.map((horse) => {
          const progress = Math.max(0, Math.min(100, horse.distance / DERBY_TRACK_DISTANCE * 100));
          const rank = ranked.findIndex((entry) => entry.id === horse.id) + 1;
          return <div key={horse.id} className="grid grid-cols-[5.75rem_1fr] items-center gap-1 text-xs sm:grid-cols-[7rem_1fr]">
            <div className="flex min-w-0 items-center gap-1">
              <span className={`${horseColors[horse.id]} flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-bold text-white`}>{horse.id + 1}</span>
              <span className="truncate">{horse.name}</span>
            </div>
            <div className="relative h-6 overflow-hidden rounded-sm border-y border-white/40 bg-emerald-100">
              <div className="absolute inset-y-0 left-1 right-12 border-l border-r border-dashed border-emerald-400">
                <span className={`absolute top-0 flex h-6 items-center ${
                  horse.fallen || horse.finishTime != null || game.phase !== 'race' ? '' : 'transition-[left] duration-[250ms] ease-linear'
                }`} style={{ left: `${progress}%` }}>
                  <span className={`${horseColors[horse.id]} rounded px-1 text-[10px] font-bold text-white`}>{horse.id + 1}</span>
                  {horse.fallen ? <span className="rounded bg-red-700 px-1 text-[10px] font-bold text-white">転倒</span>
                    : <span aria-hidden="true" className="text-base">🏇</span>}
                </span>
              </div>
              {horse.finishTime != null
                ? <span className="absolute right-0 top-0 rounded bg-amber-300 px-1 text-xs font-bold text-slate-900">{rank}位</span>
                : <span className="absolute right-0 top-0 text-base" aria-hidden="true">🏁</span>}
              <span className="sr-only">{horse.fallen ? '転倒中、' : ''}{horse.finishTime != null ? `${rank}着でゴール` : `現在${rank}位`}</span>
            </div>
          </div>
        })}
      </div>
      <p className="mt-1 px-1 text-xs text-emerald-100">3着の馬が120秒でゴールするとレース終了です。</p>
    </section>
    <div className="space-y-3">
      {game.feedback && <div role="status" className={`${card} ${game.feedback.correct ? 'text-emerald-700' : 'text-red-700'}`}>
        {game.feedback.message || <>{game.feedback.correct ? '正解！' : '不正解'}　答え：{game.feedback.reveal}</>}
      </div>}
      {game.question && <div ref={questionRef} className="scroll-mt-[18rem] md:scroll-mt-4">
        <Question key={game.question.id} question={game.question} horse={game.horses[game.question.horse]} send={send} />
      </div>}
      <section className={`${card} space-y-2`}>
        <h2 className="text-lg font-bold">応援する馬を選ぶ</h2>
        <p className="text-sm">表示される能力は基本値です。正解で馬を強化。同じ馬への回答が増えるほど、正誤を問わず次の正解の効果は小さくなります。</p>
        <div className="grid grid-cols-2 gap-2">{game.horses.map((horse) => (
          <button type="button" key={horse.id} disabled={game.phase !== 'race' || !!game.question || horse.finishTime != null}
            className="rounded-lg border border-slate-400 bg-slate-50 p-2 text-left hover:bg-blue-50 disabled:opacity-40"
            onClick={() => send('support', { horse: horse.id })}>
            <b className="text-sm"><HorseName horse={horse} /></b><br />
            <span className="block text-xs">基本能力：<HorseStats horse={horse} /></span>
            <span className="text-xs">タグ：{horse.tag} ／ 正解 {horse.correct}回（回答 {horse.attempts}回）{horse.finishTime != null && ' ／ ゴール済み'}</span>
          </button>
        ))}</div>
      </section>
    </div>
  </div>;
}

export default function QuizDerbyPage() {
  const socket = useRef(null);
  const [game, setGame] = useState(null);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [room, setRoom] = useState('');

  useEffect(() => {
    const roomId = new URLSearchParams(window.location.search).get('room') || '';
    const token = sessionStorage.getItem(`derby_token_${roomId}`);
    if (!roomId || !token) {
      const timer = setTimeout(() => setError('フリーマッチから入室してください。'), 0);
      return () => clearTimeout(timer);
    }
    const url = process.env.NEXT_PUBLIC_SOCKET_URL || `${window.location.protocol}//${window.location.hostname}:4000`;
    const s = io(url, { transports: ['websocket', 'polling'] });
    socket.current = s;
    s.on('connect', () => { setConnected(true); setError(''); setRoom(roomId); s.emit('derby:join', { roomId, token }); });
    s.on('disconnect', () => setConnected(false));
    s.on('connect_error', () => setError('サーバーに接続できません。'));
    s.on('derby:state', (state) => setGame(state));
    s.on('derby:error', (event) => setError(event.message));
    return () => { s.disconnect(); socket.current = null; };
  }, []);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);

  const send = (type, payload = {}, onFailure) => {
    if (!socket.current?.connected) {
      setError('接続されていません。再接続を待ってください。');
      onFailure?.();
      return;
    }
    setError('');
    if (!onFailure) {
      socket.current.emit('derby:action', { type, ...payload });
      return;
    }
    socket.current.timeout(5000).emit('derby:action', { type, ...payload }, (error, response) => {
      if (error) setError('回答の送信を確認できませんでした。接続を確認してください。');
      if (error || !response?.ok) onFailure();
    });
  };
  const left = remainingSeconds(game, now);
  const names = { waiting: '参加者を待っています', loading: '問題を読み込み中', quiz: '資金獲得クイズ',
    betting: 'オッズ・投票タイム', 'bet-reveal': '全員の賭けを確認', race: 'レース', 'race-finish': '3着ゴール',
    result: 'レース結果', finished: '最終結果', error: '開始できませんでした' };
  const standings = game ? game.players.map((player, index) => ({ ...player, index }))
    .sort((a, b) => BigInt(a.coins) === BigInt(b.coins) ? a.index - b.index : BigInt(a.coins) > BigInt(b.coins) ? -1 : 1) : [];
  const betNet = game?.result ? derbyBetNet(game.result.payouts[game.you], game.bets) : null;

  return <main className="min-h-screen bg-emerald-50 p-4 text-slate-900">
    <div className="mx-auto max-w-4xl space-y-4">
      <h1 className="text-2xl font-extrabold">クイズダービー</h1>
      {error && <p role="alert" className="rounded bg-red-100 p-3 text-red-800">{error}</p>}
      {!connected && !error && <p>サーバーに接続中…</p>}
      {!game ? error
        ? <Link className="inline-block text-blue-700 underline" href="/rate-match">フリーマッチに戻る</Link>
        : <p>対戦の準備中…</p> : <>
        <section className={`${card} space-y-2`}>
          <h2 className="text-lg font-bold">{game.round ? `第${game.round} / 5レース：` : ''}{names[game.phase]}</h2>
          {game.deadline && game.phase !== 'race-finish' && <p>残り {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</p>}
          <p>あなたの所持金：<strong>{coins(game.players[game.you].coins)}コイン</strong></p>
          {['bet-reveal', 'race', 'race-finish'].includes(game.phase) ? <>
            {game.phase === 'bet-reveal' && <p>全員の賭けを公開中。30秒後にレースを開始します。</p>}
            <div className="grid gap-2 sm:grid-cols-2">
              {game.players.map((player, index) => <div key={index} className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-sm">
                <p><strong>{player.name}{index === game.you && '（あなた）'}</strong>：{coins(player.coins)}コイン{!player.connected && '（切断中）'}</p>
                <div className="mt-1 max-h-28 space-y-1 overflow-y-auto">
                  {!Array.isArray(player.bets) ? <p className="text-red-700">賭け情報を取得できません。サーバーを再起動してください。</p>
                    : player.bets.length === 0 ? <p>賭けなし</p>
                      : player.bets.map((bet) => <p key={bet.id}>
                        {betNames[bet.type]}：{bet.picks.map((id) => `${id + 1}番`).join(' → ')} ／ {coins(bet.amount)}コイン
                      </p>)}
                </div>
              </div>)}
            </div>
          </> : <div className="flex flex-wrap gap-x-4 text-sm">
            {game.players.map((player, index) => <span key={index}>{player.name}：{coins(player.coins)}{!player.connected && '（切断中）'}</span>)}
          </div>}
          {game.error && <p role="alert" className="text-red-700">{game.error}</p>}
        </section>
        {game.phase === 'quiz' && <>
          <p>正解 {game.quizCorrect}問（1問300コイン）／ 不正解 {game.quizWrong} / 3</p>
          {game.quizDone && <div className={card}>3問不正解のため終了しました。他のプレイヤーを待っています。</div>}
        </>}
        {game.phase === 'betting' && <Betting game={game} send={send} />}
        {['race', 'race-finish'].includes(game.phase) && <Race game={game} now={now} send={send} />}
        {!['race', 'race-finish'].includes(game.phase) && game.feedback && <div role="status" className={`${card} ${game.feedback.correct ? 'text-emerald-700' : 'text-red-700'}`}>
          {game.feedback.correct ? '正解！' : '不正解'}　答え：{game.feedback.reveal}
        </div>}
        {!['race', 'race-finish'].includes(game.phase) && game.question && <Question key={game.question.id} question={game.question} send={send} />}
        {game.result && ['result', 'finished'].includes(game.phase) && <>
          <section className={`${card} space-y-2`}>
            <h2 className="text-lg font-bold">第{game.round}レース結果</h2>
            {game.result.ranking.map((id, index) => <p key={id}>{index + 1}着：<HorseName horse={game.horses[id]} />（{game.horses[id].finishTime.toFixed(2)}秒）</p>)}
            <p>あなたの賭けの収支：<strong className={betNet > 0n ? 'text-emerald-700' : betNet < 0n ? 'text-red-700' : ''}>
              {betNet > 0n ? '+' : ''}{coins(betNet)}コイン
            </strong></p>
          </section>
          <section className={`${card} space-y-2`}>
            <h2 className="text-lg font-bold">所持金ランキング</h2>
            {standings.map((player) => <p key={player.index}>
              {standings.findIndex((other) => other.coins === player.coins) + 1}位：{player.name} ／ {coins(player.coins)}コイン
            </p>)}
          </section>
          {game.phase === 'result' ? <button className={button} disabled={game.ready} onClick={() => send('ready')}>
            {game.ready ? '他のプレイヤーを待っています' : '次のレースへ'}
          </button> : <section className={`${card} space-y-2`}>
            <h2 className="text-xl font-bold">優勝：{game.winners.map((index) => game.players[index].name).join('・')}</h2>
            <FreeRematchButtons roomId={room} />
          </section>}
        </>}
        {game.phase === 'error' && <FreeRematchButtons roomId={room} />}
      </>}
    </div>
  </main>;
}
