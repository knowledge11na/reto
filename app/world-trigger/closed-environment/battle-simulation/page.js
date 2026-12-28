'use client';

import { useState } from 'react';
import Link from 'next/link';

const exercises = [
  {
    title: '戦闘シミュレーション演習①',
    rankings: [
      [1, '水上９番隊', 7, 0, 3, 380],
      [2, '二宮８番隊', 6, 0, 5, 340],
      [3, '歌川１番隊', 5, 1, 4, 290],
      [4, '古寺６番隊', 4, 1, 5, 250],
      [5, '北添４番隊', 3, 4, 3, 180],
      [5, '村上10番隊', 3, 4, 3, 180],
      [7, '柿崎３番隊', 3, 5, 2, 170],
      [7, '来馬５番隊', 3, 5, 2, 170],
      [9, '王子２番隊', 2, 5, 3, 130],
      [10, '諏訪７番隊', 2, 7, 1, 110],
      [11, '若村11番隊', 1, 7, 2, 70],
    ],
  },
  {
    title: '戦闘シミュレーション演習②',
    rankings: [
      [1, '二宮８番隊', 7, 0, 3, 760],
      [2, '水上９番隊', 5, 0, 5, 600],
      [3, '来馬５番隊', 4, 2, 4, 480],
      [4, '歌川１番隊', 4, 3, 3, 460],
      [5, '村上10番隊', 3, 2, 5, 400],
      [6, '古寺６番隊', 3, 4, 3, 360],
      [7, '王子２番隊', 2, 3, 5, 300],
      [8, '柿崎３番隊', 2, 4, 4, 280],
      [9, '北添４番隊', 2, 6, 2, 240],
      [9, '諏訪７番隊', 2, 6, 2, 240],
      [11, '若村11番隊', 1, 5, 4, 180],
    ],
  },
  {
    title: '戦闘シミュレーション演習③',
    rankings: [
      [1, '諏訪７番隊', 6, 3, 1, 1240],
      [2, '北添４番隊', 5, 2, 3, 1120],
      [3, '歌川１番隊', 4, 1, 5, 1000],
      [3, '古寺６番隊', 4, 1, 5, 1000],
      [5, '王子２番隊', 4, 2, 4, 960],
      [6, '来馬５番隊', 4, 5, 1, 840],
      [7, '柿崎３番隊', 3, 4, 3, 720],
      [8, '村上10番隊', 3, 5, 2, 680],
      [9, '二宮８番隊', 2, 4, 4, 560],
      [10, '水上９番隊', 2, 7, 1, 440],
      [11, '若村11番隊', 1, 4, 5, 400],
    ],
  },
  {
    title: '特殊戦闘シミュレーション演習①',
    rankings: [
      [1, '諏訪７番隊', 6, 3, 1, 620],
      [2, '歌川１番隊', 5, 1, 4, 580],
      [3, '北添４番隊', 5, 3, 2, 540],
      [4, '若村11番隊', 4, 2, 4, 480],
      [5, '水上９番隊', 4, 4, 2, 440],
      [6, '古寺６番隊', 3, 4, 3, 360],
      [6, '二宮８番隊', 3, 4, 3, 360],
      [8, '王子２番隊', 3, 5, 2, 340],
      [9, '村上10番隊', 2, 3, 5, 300],
      [10, '柿崎３番隊', 2, 4, 4, 280],
      [11, '来馬５番隊', 2, 6, 2, 240],
    ],
  },
  {
    title: '特殊戦闘シミュレーション演習②',
    rankings: [
      [1, '村上10番隊', 6, 2, 2, 960],
      [2, '二宮８番隊', 4, 3, 3, 690],
      [3, '若村11番隊', 4, 4, 2, 660],
      [4, '来馬５番隊', 4, 5, 1, 630],
      [4, '諏訪７番隊', 4, 5, 1, 630],
      [6, '古寺６番隊', 3, 2, 5, 600],
      [7, '柿崎３番隊', 3, 3, 4, 570],
      [7, '北添４番隊', 3, 3, 4, 570],
      [9, '歌川１番隊', 3, 4, 3, 540],
      [9, '水上９番隊', 3, 4, 3, 540],
      [11, '王子２番隊', 2, 4, 4, 420],
    ],
  },
];

const fields = [
  { key: 'team', label: '部隊', numeric: false },
  { key: 'wins', label: '勝利', numeric: true },
  { key: 'losses', label: '敗北', numeric: true },
  { key: 'draws', label: '引き分け', numeric: true },
  { key: 'points', label: 'ポイント', numeric: true },
];

function normalizeTeam(value) {
  return String(value || '').normalize('NFKC').replace(/\s/g, '').toLocaleLowerCase();
}

function emptyAnswers(exercise) {
  return exercise.rankings.map(() => ({ team: '', wins: '', losses: '', draws: '', points: '' }));
}

export default function WorldTriggerBattleSimulationPage() {
  const [mode, setMode] = useState('view');
  const [selectedExerciseIndex, setSelectedExerciseIndex] = useState(0);
  const [quiz, setQuiz] = useState(null);
  const [answers, setAnswers] = useState([]);
  const [result, setResult] = useState(null);
  const selectedExercise = exercises[selectedExerciseIndex];

  function startQuiz() {
    const target = exercises[Math.floor(Math.random() * exercises.length)];
    setQuiz(target);
    setAnswers(emptyAnswers(target));
    setResult(null);
  }

  function updateAnswer(rowIndex, field, value) {
    const normalizedValue = field === 'team'
      ? value
      : value.normalize('NFKC').replace(/\D/g, '');
    setAnswers((current) => current.map((answer, index) =>
      index === rowIndex ? { ...answer, [field]: normalizedValue } : answer
    ));
  }

  function submitAnswer(event) {
    event.preventDefault();
    setResult(quiz.rankings.every(([, team, wins, losses, draws, points], index) => {
      const answer = answers[index];
      return normalizeTeam(answer.team) === normalizeTeam(team) &&
        answer.wins === String(wins) &&
        answer.losses === String(losses) &&
        answer.draws === String(draws) &&
        answer.points === String(points);
    }));
  }

  return (
    <main className="min-h-screen bg-sky-50 p-4 text-slate-900">
      <div className="mx-auto max-w-6xl space-y-4">
        <header className="flex items-center justify-between">
          <h1 className="text-2xl font-extrabold">閉鎖環境試験：戦闘シミュレーション演習</h1>
          <Link href="/world-trigger/closed-environment" className="underline">戻る</Link>
        </header>
        <nav className="flex flex-wrap gap-2">
          <button type="button" onClick={() => { setMode('view'); setQuiz(null); setResult(null); }} className="rounded-full border bg-white px-4 py-2 font-bold">順位表確認</button>
          <button type="button" onClick={() => { setMode('quiz'); setQuiz(null); setResult(null); }} className="rounded-full border bg-white px-4 py-2 font-bold">クイズモード</button>
        </nav>
        {mode === 'view' ? (
          <section className="space-y-4 rounded-xl border bg-white p-4">
            <label className="block font-bold">
              演習
              <select value={selectedExerciseIndex} onChange={(event) => setSelectedExerciseIndex(Number(event.target.value))} className="mt-1 block w-full rounded border p-2">
                {exercises.map((exercise, index) => <option key={exercise.title} value={index}>{exercise.title}</option>)}
              </select>
            </label>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] border-collapse text-sm">
                <thead className="bg-sky-100"><tr>
                  <th className="border p-2">順位</th>
                  <th className="border p-2">部隊</th>
                  <th className="border p-2">勝利</th>
                  <th className="border p-2">敗北</th>
                  <th className="border p-2">引き分け</th>
                  <th className="border p-2">ポイント</th>
                </tr></thead>
                <tbody>{selectedExercise.rankings.map(([rank, team, wins, losses, draws, points], index) => <tr key={`${rank}-${index}`}>
                  <th className="border bg-slate-50 p-2">{rank}位</th>
                  <td className="whitespace-nowrap border p-2">{team}</td>
                  <td className="border p-2 text-right">{wins}</td>
                  <td className="border p-2 text-right">{losses}</td>
                  <td className="border p-2 text-right">{draws}</td>
                  <td className="border p-2 text-right">{points}</td>
                </tr>)}</tbody>
              </table>
            </div>
          </section>
        ) : (
          <section className="space-y-4 rounded-xl border bg-white p-4">
            <h2 className="text-lg font-bold">順位表の穴埋め</h2>
            {!quiz ? <button type="button" onClick={startQuiz} className="rounded-full bg-sky-700 px-5 py-2 font-bold text-white">クイズ開始</button> : <>
              <p><b>{quiz.title}</b>の順位表を埋めてください。</p>
              <form onSubmit={submitAnswer} className="space-y-4">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[900px] border-collapse text-sm">
                    <thead className="bg-sky-100"><tr>
                      <th className="border p-2">順位</th>
                      {fields.map(({ key, label }) => <th key={key} className="border p-2">{label}</th>)}
                    </tr></thead>
                    <tbody>{quiz.rankings.map(([rank], rowIndex) => <tr key={`${rank}-${rowIndex}`}>
                      <th className="border bg-slate-50 p-2">{rank}位</th>
                      {fields.map(({ key, label, numeric }) => <td key={key} className="border p-2">
                        <input aria-label={`${rowIndex + 1}行目 ${rank}位 ${label}`} disabled={result !== null} value={answers[rowIndex]?.[key] || ''}
                          onChange={(event) => updateAnswer(rowIndex, key, event.target.value)}
                          inputMode={numeric ? 'numeric' : undefined}
                          className="w-full rounded border p-2" />
                      </td>)}
                    </tr>)}</tbody>
                  </table>
                </div>
                {result === null ? <button className="rounded-full bg-sky-700 px-5 py-2 font-bold text-white">答え合わせ</button> : <>
                  <p role="status" className={`font-bold ${result ? 'text-emerald-700' : 'text-red-700'}`}>
                    {result ? '全問正解！' : '不正解があります。正解を確認してください。'}
                  </p>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[700px] border-collapse text-sm">
                      <thead className="bg-sky-100"><tr>
                        <th className="border p-2">順位</th>
                        <th className="border p-2">部隊</th>
                        <th className="border p-2">勝利</th>
                        <th className="border p-2">敗北</th>
                        <th className="border p-2">引き分け</th>
                        <th className="border p-2">ポイント</th>
                      </tr></thead>
                      <tbody>{quiz.rankings.map(([rank, team, wins, losses, draws, points], index) => <tr key={`${rank}-${index}`}>
                        <th className="border bg-slate-50 p-2">{rank}位</th>
                        <td className="whitespace-nowrap border p-2">{team}</td>
                        <td className="border p-2 text-right">{wins}</td>
                        <td className="border p-2 text-right">{losses}</td>
                        <td className="border p-2 text-right">{draws}</td>
                        <td className="border p-2 text-right">{points}</td>
                      </tr>)}</tbody>
                    </table>
                  </div>
                  <button type="button" onClick={startQuiz} className="rounded-full bg-sky-700 px-5 py-2 font-bold text-white">次の問題</button>
                </>}
              </form>
            </>}
          </section>
        )}
      </div>
    </main>
  );
}
