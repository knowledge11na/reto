'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

const DECKS_KEY = 'tcg_custom_decks';

const CPU_DECKS = [
  ['random', 'ランダム'],
  ['standard', 'スタンダード'],
  ['villains', 'ヴィランズ'],
  ['revolution', '革命軍'],
  ['world', '世界会議'],
  ['kid', 'キッド海賊団'],
  ['prisoner', '囚人'],
  ['shabondy', 'シャボン舞う諸島'],
  ['walrus', 'セイウチの学校'],
  ['shandia', 'シャンディア'],
];

export default function SoloTcgMenu() {
  const [cpu, setCpu] = useState('random');
  const [mine, setMine] = useState([]);
  const [quizMode, setQuizMode] = useState('manual');
  const [accuracy, setAccuracy] = useState('50');
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const list = JSON.parse(localStorage.getItem(DECKS_KEY) || '[]');
        setMine(list.map((d) => ({ id: String(d.id), name: String(d.name || 'マイデッキ') })));
      } catch {
        setMine([]);
      }
    }, 0);
    return () => clearTimeout(t);
  }, []);
  const validAccuracy = /^(100|[1-9]?\d)$/.test(accuracy);
  const params = new URLSearchParams({ solo: '1' });
  if (cpu !== 'random') params.set('cpu', cpu);
  if (quizMode === 'auto') {
    params.set('cpuQuiz', 'auto');
    params.set('cpuAccuracy', accuracy);
  }
  const battleHref = `/free/tcg?${params}`;

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="mx-auto max-w-md space-y-4">
        <h1 className="text-center text-xl font-extrabold text-slate-900">KNOWLEDGE TCG（ソロ用）</h1>
        <p className="text-center text-[12px] leading-relaxed text-slate-700">
          CPUの問題を自分で解くか、設定した正答率でCPUが自動回答するかを選べます。
        </p>

        <div className="rounded-2xl border border-slate-300 bg-white px-4 py-3">
          <label className="block text-[12px] font-bold text-slate-800">
            CPUのデッキ
            <select
              value={cpu}
              onChange={(e) => setCpu(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-2 text-sm"
            >
              {CPU_DECKS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
              {mine.map((d) => (
                <option key={d.id} value={`my:${d.id}`}>
                  マイデッキ：{d.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="rounded-2xl border border-slate-300 bg-white px-4 py-3">
          <label className="block text-[12px] font-bold text-slate-800">
            CPUの問題
            <select
              value={quizMode}
              onChange={(e) => setQuizMode(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-2 text-sm"
            >
              <option value="manual">自分で解く</option>
              <option value="auto">CPUが自動で解く</option>
            </select>
          </label>
          {quizMode === 'manual' ? (
            <p className="mt-2 text-xs text-slate-700">あなたが不正解だとCPUの効果が成功し、正解すると失敗します。</p>
          ) : (
            <>
              <label className="mt-3 block text-[12px] font-bold text-slate-800">
                CPUの正答率（0〜100%）
                <input
                  type="number" min="0" max="100" step="1" value={accuracy}
                  onChange={(e) => setAccuracy(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-2 text-sm"
                />
              </label>
              <p className="mt-2 text-xs text-slate-700">問題を10秒表示した後、1問ごとに設定した確率で正誤を判定します。</p>
              {!validAccuracy && <p role="alert" className="mt-2 text-xs text-red-700">正答率は0〜100の整数で入力してください。</p>}
            </>
          )}
        </div>

        {quizMode === 'auto' && !validAccuracy ? (
          <div aria-disabled="true" className="block rounded-2xl border border-slate-300 bg-slate-100 px-4 py-5 text-slate-500">
            CPUと対戦
          </div>
        ) : <Link
          href={battleHref}
          className="block rounded-2xl border border-rose-400 bg-rose-50 px-4 py-5 shadow-sm transition hover:bg-rose-100"
        >
          <p className="text-base font-extrabold text-rose-900">CPUと対戦</p>
          <p className="mt-2 text-[12px] leading-relaxed text-rose-950">
            デッキを選んで、CPUと対戦します。
          </p>
        </Link>}

        <Link
          href="/free/tcg?solo=1&edit=1"
          className="block rounded-2xl border border-sky-400 bg-sky-50 px-4 py-5 shadow-sm transition hover:bg-sky-100"
        >
          <p className="text-base font-extrabold text-sky-900">デッキ編集</p>
          <p className="mt-2 text-[12px] leading-relaxed text-sky-950">
            デッキの作成・編集・保存ができます（フリー対戦と共通）。
          </p>
        </Link>

        <div className="pt-2 text-center">
          <Link href="/solo" className="text-sm text-slate-600 underline">
            ソロモード一覧に戻る
          </Link>
        </div>
      </div>
    </main>
  );
}
