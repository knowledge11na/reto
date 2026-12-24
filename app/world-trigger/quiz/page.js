'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import WorldTriggerQuestion from '@/components/WorldTriggerQuestion.js';

export default function WorldTriggerQuizPage() {
  const [items, setItems] = useState([]);
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [answered, setAnswered] = useState(0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/world-trigger?kind=question&mode=quiz', { cache: 'no-store' })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || '問題を取得できませんでした。');
        setItems(data.items || []);
      })
      .catch((cause) => setError(cause.message))
      .finally(() => setLoading(false));
  }, []);

  function answerResult(correct) {
    if (correct === null) {
      setIndex((current) => current + 1);
      setAnswered((current) => current + 1);
    } else if (correct) setScore((current) => current + 1);
  }

  const current = items.length ? items[index % items.length] : null;
  return (
    <main className="min-h-screen bg-sky-50 p-4 text-slate-900">
      <div className="mx-auto max-w-2xl space-y-4">
        <header className="flex justify-between"><h1 className="text-2xl font-bold">ワールドトリガークイズ</h1><Link href="/world-trigger" className="underline">戻る</Link></header>
        {loading && <p>問題を読み込み中...</p>}
        {error && <p role="alert" className="text-red-700">{error}</p>}
        {!loading && !error && !current && <p>まだ問題がありません。問題を投稿してください。</p>}
        {current && <>
          <p>回答数：{answered} ／ 正解：{score}</p>
          <WorldTriggerQuestion key={`${current.id}-${index}`} item={current} onAnswered={answerResult} />
        </>}
      </div>
    </main>
  );
}
