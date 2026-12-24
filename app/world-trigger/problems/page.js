'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';

const typeNames = { single: '単一選択', order: '並び替え', multi: '複数選択', text: '記述' };

export default function WorldTriggerProblemsPage() {
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (keyword) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/world-trigger?kind=question&search=${encodeURIComponent(keyword)}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '問題を取得できませんでした。');
      setItems(data.items || []);
      setError('');
    } catch (cause) {
      setError(cause.message || '問題を取得できませんでした。');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(''); }, [load]);

  async function remove(id) {
    if (!window.confirm('この問題を削除しますか？')) return;
    try {
      const res = await fetch(`/api/world-trigger?kind=question&id=${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '問題を削除できませんでした。');
      await load(search);
    } catch (cause) {
      setError(cause.message || '問題を削除できませんでした。');
    }
  }

  return (
    <main className="min-h-screen bg-sky-50 p-4 text-slate-900">
      <div className="mx-auto max-w-3xl space-y-4">
        <header className="flex justify-between"><h1 className="text-2xl font-bold">問題一覧管理</h1><Link href="/world-trigger" className="underline">戻る</Link></header>
        <form onSubmit={(event) => { event.preventDefault(); load(); }} className="flex gap-2">
          <input value={search} onChange={(event) => setSearch(event.target.value)} className="min-w-0 flex-1 rounded border p-2" placeholder="問題文を検索" />
          <button className="rounded bg-sky-700 px-4 font-bold text-white">検索</button>
        </form>
        <Link href="/world-trigger/submit" className="inline-block rounded-full bg-sky-700 px-5 py-2 font-bold text-white">新しい問題を投稿</Link>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        {loading ? <p>読み込み中...</p> : items.length === 0 ? <p>問題が見つかりません。</p> : items.map((item) => (
          <article key={item.id} className="space-y-2 rounded-xl border bg-white p-3">
            <p className="text-sm text-slate-600">{item.content_type === 'image' ? '画像問題' : '文章問題'} ／ {typeNames[item.question_type]}</p>
            {item.image_url && <img src={item.image_url} alt="問題画像" className="max-h-48 max-w-full rounded object-contain" />}
            <h2 className="whitespace-pre-wrap font-bold">{item.question}</h2>
            <p className="text-sm">選択肢：{item.options?.join(' / ') || '記述式'}</p>
            <div className="flex gap-3">
              <Link href={`/world-trigger/submit?id=${item.id}`} className="underline">編集</Link>
              <button type="button" onClick={() => remove(item.id)} className="text-red-700 underline">削除</button>
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}
