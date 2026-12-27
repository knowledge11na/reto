'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

const quizFields = [
  ['captain', '隊長'],
  ['operator', 'オペレーター'],
  ['first_pick', '第1プール指名'],
  ['first_pick_order', '第1プール指名順'],
  ['second_pick', '第2プール指名'],
  ['second_pick_order', '第2プール指名順'],
  ['third_pick', '第3プール指名'],
  ['third_pick_order', '第3プール指名順'],
];

function answerMatches(actual, expected) {
  return String(actual || '').normalize('NFKC').trim().toLocaleLowerCase() ===
    String(expected || '').normalize('NFKC').trim().toLocaleLowerCase();
}

export default function WorldTriggerUnitsPage() {
  const [units, setUnits] = useState([]);
  const [mode, setMode] = useState('view');
  const [quiz, setQuiz] = useState(null);
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  async function load() {
    try {
      const res = await fetch('/api/world-trigger?kind=unit', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '部隊情報を読み込めませんでした。');
      setUnits(data.items || []);
    } catch (cause) {
      setError(cause.message || '部隊情報を読み込めませんでした。');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  function startQuiz() {
    if (!units.length) {
      setError('部隊情報がありません。データベースのマイグレーションを確認してください。');
      return;
    }
    const target = units[Math.floor(Math.random() * units.length)];
    setQuiz(target);
    setAnswers(Object.fromEntries(quizFields.map(([key]) => [key, ''])));
    setResult(null);
    setError('');
  }

  function submitAnswer(event) {
    event.preventDefault();
    setResult(quizFields.every(([key]) => answerMatches(answers[key], quiz[key])));
  }

  return (
    <main className="min-h-screen bg-sky-50 p-4 text-slate-900">
      <div className="mx-auto max-w-6xl space-y-4">
        <header className="flex items-center justify-between">
          <h1 className="text-2xl font-extrabold">閉鎖環境試験：部隊編成</h1>
          <Link href="/world-trigger/closed-environment" className="underline">戻る</Link>
        </header>
        <nav className="flex flex-wrap gap-2">
          <button type="button" onClick={() => { setMode('view'); setQuiz(null); }} className="rounded-full border bg-white px-4 py-2 font-bold">部隊情報確認</button>
          <button type="button" onClick={() => { setMode('quiz'); setQuiz(null); setResult(null); }} className="rounded-full border bg-white px-4 py-2 font-bold">クイズモード</button>
        </nav>
        {error && <p role="alert" className="rounded bg-red-50 p-3 text-red-700">{error}</p>}
        {loading && <p>部隊情報を読み込み中...</p>}
        {!loading && mode === 'view' && <div className="overflow-x-auto rounded-xl border bg-white">
          <table className="min-w-[1120px] border-collapse text-sm">
            <thead className="bg-sky-100">
              <tr>
                <th className="border p-2">部隊</th>
                {quizFields.map(([, label]) => <th key={label} className="border p-2">{label}</th>)}
              </tr>
            </thead>
            <tbody>{units.map((unit) => <tr key={unit.team_number}>
              <th className="whitespace-nowrap border bg-slate-50 p-2">{unit.team_name}</th>
              {quizFields.map(([key]) => <td key={key} className="whitespace-nowrap border p-2">
                {key.endsWith('_order') ? `${unit[key]}位` : unit[key]}
              </td>)}
            </tr>)}</tbody>
          </table>
        </div>}
        {!loading && mode === 'quiz' && <section className="space-y-4 rounded-xl border bg-white p-4">
          <h2 className="text-lg font-bold">部隊編成の穴埋め</h2>
          {!quiz ? <button type="button" onClick={startQuiz} className="rounded-full bg-sky-700 px-5 py-2 font-bold text-white">クイズ開始</button> : <>
            <p><b>{quiz.team_name}</b>の情報を埋めてください。</p>
            <form onSubmit={submitAnswer} className="overflow-x-auto">
              <table className="min-w-[1120px] border-collapse text-sm">
                <thead className="bg-sky-100"><tr>
                  <th className="border p-2">部隊</th>
                  {quizFields.map(([, label]) => <th key={label} className="border p-2">{label}</th>)}
                </tr></thead>
                <tbody><tr>
                  <th className="whitespace-nowrap border bg-slate-50 p-2">{quiz.team_name}</th>
                  {quizFields.map(([key, label]) => <td key={key} className="border p-2">
                    <input aria-label={label} required disabled={result !== null} value={answers[key]}
                      onChange={(event) => setAnswers((current) => ({ ...current, [key]: event.target.value }))}
                      className="w-36 rounded border p-2" />
                  </td>)}
                </tr></tbody>
              </table>
              {result === null ? <button className="mt-4 rounded-full bg-sky-700 px-5 py-2 font-bold text-white">答え合わせ</button> : <>
                <p role="status" className={`mt-4 font-bold ${result ? 'text-emerald-700' : 'text-red-700'}`}>
                  {result ? '全問正解！' : '不正解があります。正解を確認してください。'}
                </p>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                  {quizFields.map(([key, label]) => <p key={key}><b>{label}：</b>{key.endsWith('_order') ? `${quiz[key]}位` : quiz[key]}</p>)}
                </div>
                <button type="button" onClick={startQuiz} className="mt-4 rounded-full bg-sky-700 px-5 py-2 font-bold text-white">次の問題</button>
              </>}
            </form>
          </>}
        </section>}
      </div>
    </main>
  );
}
