'use client';

import { useState } from 'react';
import Link from 'next/link';

const rankingDays = [
  {
    date: '3/17',
    day: '1日目',
    status: '19時時点の暫定順位',
    rankings: [
      ['水上９番隊', 2313],
      ['古寺６番隊', 2175],
      ['村上10番隊', 2149],
      ['二宮８番隊', 1959],
      ['来馬５番隊', 1907],
      ['柿崎３番隊', 1813],
      ['北添４番隊', 1805],
      ['王子２番隊', 1790],
      ['歌川１番隊', 1703],
      ['若村11番隊', 1681],
      ['諏訪７番隊', 1642],
    ],
  },
  {
    date: '3/18',
    day: '2日目',
    status: '19時時点の暫定順位',
    rankings: [
      ['水上９番隊', 4725],
      ['古寺６番隊', 3827],
      ['村上10番隊', 3633],
      ['二宮８番隊', 3426],
      ['来馬５番隊', 3244],
      ['柿崎３番隊', 3147],
      ['王子２番隊', 3145],
      ['歌川１番隊', 3141],
      ['北添４番隊', 3138],
      ['諏訪７番隊', 3117],
      ['若村11番隊', 2920],
    ],
  },
  {
    date: '3/19',
    day: '3日目',
    status: '19時時点の暫定順位',
    rankings: [
      ['水上９番隊', 7268],
      ['古寺６番隊', 5658],
      ['村上10番隊', 5475],
      ['二宮８番隊', 5442],
      ['来馬５番隊', 4994],
      ['歌川１番隊', 4840],
      ['諏訪７番隊', 4774],
      ['王子２番隊', 4715],
      ['柿崎３番隊', 4713],
      ['北添４番隊', 4660],
      ['若村11番隊', 4332],
    ],
  },
  {
    date: '3/20',
    day: '4日目',
    status: '19時時点の暫定順位',
    rankings: [
      ['水上９番隊', 8425],
      ['古寺６番隊', 7354],
      ['諏訪７番隊', 7190],
      ['村上10番隊', 7125],
      ['二宮８番隊', 6905],
      ['来馬５番隊', 6808],
      ['北添４番隊', 6782],
      ['歌川１番隊', 6729],
      ['王子２番隊', 6627],
      ['柿崎３番隊', 6408],
      ['若村11番隊', 5811],
    ],
  },
  {
    date: '3/21',
    day: '5日目',
    status: '19時時点の暫定順位',
    rankings: [
      ['水上９番隊', 9708],
      ['諏訪７番隊', 8788],
      ['古寺６番隊', 8645],
      ['北添４番隊', 8356],
      ['村上10番隊', 8352],
      ['歌川１番隊', 8262],
      ['二宮８番隊', 8163],
      ['来馬５番隊', 7929],
      ['王子２番隊', 7793],
      ['柿崎３番隊', 7702],
      ['若村11番隊', 7267],
    ],
  },
  {
    date: '3/22',
    day: '6日目',
    status: '19時時点の暫定順位',
    rankings: [
      ['水上９番隊', 10854],
      ['諏訪７番隊', 10228],
      ['古寺６番隊', 9825],
      ['村上10番隊', 9695],
      ['北添４番隊', 9595],
      ['二宮８番隊', 9400],
      ['歌川１番隊', 9375],
      ['若村11番隊', 9187],
      ['来馬５番隊', 9075],
      ['柿崎３番隊', 8777],
      ['王子２番隊', 8749],
    ],
  },
  {
    date: '3/23',
    day: '最終日',
    status: '19時時点の最終結果',
    rankings: [
      ['水上９番隊', 13418],
      ['古寺６番隊', 13378],
      ['諏訪７番隊', 12537],
      ['村上10番隊', 11887],
      ['若村11番隊', 11678],
      ['北添４番隊', 11527],
      ['歌川１番隊', 11462],
      ['二宮８番隊', 11394],
      ['来馬５番隊', 10969],
      ['柿崎３番隊', 10689],
      ['王子２番隊', 10676],
    ],
  },
];

function normalizeTeam(value) {
  return String(value || '').normalize('NFKC').replace(/\s/g, '').toLocaleLowerCase();
}

function normalizePoints(value) {
  return String(value || '').normalize('NFKC').replace(/,/g, '').replace(/pt$/i, '').replace(/\s/g, '');
}

function formatPoints(value) {
  return `${value.toLocaleString('ja-JP')}pt`;
}

function dayLabel(day) {
  return `${day.date}（${day.day}）${day.status}`;
}

export default function WorldTriggerRankingsPage() {
  const [mode, setMode] = useState('view');
  const [selectedDayIndex, setSelectedDayIndex] = useState(0);
  const [quiz, setQuiz] = useState(null);
  const [answers, setAnswers] = useState([]);
  const [result, setResult] = useState(null);
  const selectedDay = rankingDays[selectedDayIndex];

  function startQuiz() {
    const target = rankingDays[Math.floor(Math.random() * rankingDays.length)];
    setQuiz(target);
    setAnswers(target.rankings.map(() => ({ team: '', points: '' })));
    setResult(null);
  }

  function submitAnswer(event) {
    event.preventDefault();
    setResult(quiz.rankings.every(([team, points], index) =>
      normalizeTeam(answers[index]?.team) === normalizeTeam(team) &&
      normalizePoints(answers[index]?.points) === String(points)
    ));
  }

  return (
    <main className="min-h-screen bg-sky-50 p-4 text-slate-900">
      <div className="mx-auto max-w-4xl space-y-4">
        <header className="flex items-center justify-between">
          <h1 className="text-2xl font-extrabold">閉鎖環境試験：順位表</h1>
          <Link href="/world-trigger/closed-environment" className="underline">戻る</Link>
        </header>
        <nav className="flex flex-wrap gap-2">
          <button type="button" onClick={() => { setMode('view'); setQuiz(null); setResult(null); }} className="rounded-full border bg-white px-4 py-2 font-bold">順位表確認</button>
          <button type="button" onClick={() => { setMode('quiz'); setQuiz(null); setResult(null); }} className="rounded-full border bg-white px-4 py-2 font-bold">クイズモード</button>
        </nav>
        {mode === 'view' ? (
          <section className="space-y-4 rounded-xl border bg-white p-4">
            <label className="block font-bold">
              日程
              <select value={selectedDayIndex} onChange={(event) => setSelectedDayIndex(Number(event.target.value))} className="mt-1 block w-full rounded border p-2">
                {rankingDays.map((day, index) => <option key={day.date} value={index}>{dayLabel(day)}</option>)}
              </select>
            </label>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] border-collapse text-sm">
                <thead className="bg-sky-100"><tr>
                  <th className="border p-2">順位</th>
                  <th className="border p-2">部隊</th>
                  <th className="border p-2">ポイント</th>
                </tr></thead>
                <tbody>{selectedDay.rankings.map(([team, points], index) => <tr key={team}>
                  <th className="border bg-slate-50 p-2">{index + 1}位</th>
                  <td className="border p-2">{team}</td>
                  <td className="whitespace-nowrap border p-2 text-right">{formatPoints(points)}</td>
                </tr>)}</tbody>
              </table>
            </div>
          </section>
        ) : (
          <section className="space-y-4 rounded-xl border bg-white p-4">
            <h2 className="text-lg font-bold">順位表の穴埋め</h2>
            {!quiz ? <button type="button" onClick={startQuiz} className="rounded-full bg-sky-700 px-5 py-2 font-bold text-white">クイズ開始</button> : <>
              <p><b>{dayLabel(quiz)}</b>の順位を埋めてください。</p>
              <form onSubmit={submitAnswer} className="space-y-4">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] border-collapse text-sm">
                    <thead className="bg-sky-100"><tr>
                      <th className="border p-2">順位</th>
                      <th className="border p-2">部隊</th>
                      <th className="border p-2">ポイント</th>
                    </tr></thead>
                    <tbody>{quiz.rankings.map(([,], index) => <tr key={index}>
                      <th className="border bg-slate-50 p-2">{index + 1}位</th>
                      <td className="border p-2">
                        <input aria-label={`${index + 1}位の部隊`} disabled={result !== null} value={answers[index]?.team || ''}
                          onChange={(event) => setAnswers((current) => current.map((answer, answerIndex) =>
                            answerIndex === index ? { ...answer, team: event.target.value } : answer
                          ))}
                          className="w-full rounded border p-2" />
                      </td>
                      <td className="border p-2">
                        <input aria-label={`${index + 1}位のポイント`} disabled={result !== null} value={answers[index]?.points || ''}
                          onChange={(event) => setAnswers((current) => current.map((answer, answerIndex) =>
                            answerIndex === index ? { ...answer, points: event.target.value } : answer
                          ))}
                          inputMode="numeric" className="w-full rounded border p-2" />
                      </td>
                    </tr>)}</tbody>
                  </table>
                </div>
                {result === null ? <button className="rounded-full bg-sky-700 px-5 py-2 font-bold text-white">答え合わせ</button> : <>
                  <p role="status" className={`font-bold ${result ? 'text-emerald-700' : 'text-red-700'}`}>
                    {result ? '全問正解！' : '不正解があります。正解を確認してください。'}
                  </p>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[420px] border-collapse text-sm">
                      <thead className="bg-sky-100"><tr>
                        <th className="border p-2">順位</th>
                        <th className="border p-2">部隊</th>
                        <th className="border p-2">ポイント</th>
                      </tr></thead>
                      <tbody>{quiz.rankings.map(([team, points], index) => <tr key={team}>
                        <th className="border bg-slate-50 p-2">{index + 1}位</th>
                        <td className="border p-2">{team}</td>
                        <td className="whitespace-nowrap border p-2 text-right">{formatPoints(points)}</td>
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
