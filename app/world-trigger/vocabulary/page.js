'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';

const emptyForm = { term: '', reading: '', meaning: '' };

export default function WorldTriggerVocabularyPage() {
  const [items, setItems] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (keyword) => {
    try {
      const res = await fetch(`/api/world-trigger?kind=vocabulary&search=${encodeURIComponent(keyword)}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '単語帳を読み込めませんでした。');
      setItems(data.items || []);
      setError('');
    } catch (cause) {
      setError(cause.message || '単語帳を読み込めませんでした。');
    }
  }, []);

  useEffect(() => { load(''); }, [load]);

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const body = new FormData();
      body.append('kind', 'vocabulary');
      body.append('payload', JSON.stringify(form));
      const res = await fetch(editingId ? `/api/world-trigger?id=${editingId}` : '/api/world-trigger', {
        method: editingId ? 'PUT' : 'POST',
        body,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '単語を保存できませんでした。');
      setForm(emptyForm);
      setEditingId('');
      await load(search);
    } catch (cause) {
      setError(cause.message || '単語を保存できませんでした。');
    } finally {
      setBusy(false);
    }
  }

  async function remove(id) {
    if (!window.confirm('この単語を削除しますか？')) return;
    try {
      const res = await fetch(`/api/world-trigger?kind=vocabulary&id=${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '単語を削除できませんでした。');
      await load(search);
    } catch (cause) {
      setError(cause.message || '単語を削除できませんでした。');
    }
  }

  return (
    <main className="min-h-screen bg-sky-50 p-4 text-slate-900">
      <div className="mx-auto max-w-2xl space-y-4">
        <header className="flex justify-between"><h1 className="text-2xl font-bold">ワートリ単語帳</h1><Link href="/world-trigger" className="underline">戻る</Link></header>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <form onSubmit={save} className="space-y-3 rounded-xl border bg-white p-4">
          <h2 className="font-bold">{editingId ? '単語を編集' : '単語を登録'}</h2>
          <input required value={form.term} onChange={(event) => setForm({ ...form, term: event.target.value })} className="w-full rounded border p-2" placeholder="用語" />
          <input value={form.reading} onChange={(event) => setForm({ ...form, reading: event.target.value })} className="w-full rounded border p-2" placeholder="読み方（任意）" />
          <textarea required value={form.meaning} onChange={(event) => setForm({ ...form, meaning: event.target.value })} className="w-full rounded border p-2" rows={3} placeholder="意味・説明" />
          <button disabled={busy} className="rounded-full bg-sky-700 px-5 py-2 font-bold text-white disabled:opacity-50">{busy ? '保存中...' : '保存'}</button>
          {editingId && <button type="button" onClick={() => { setEditingId(''); setForm(emptyForm); }} className="ml-3 underline">キャンセル</button>}
        </form>
        <form onSubmit={(event) => { event.preventDefault(); load(); }} className="flex gap-2">
          <input value={search} onChange={(event) => setSearch(event.target.value)} className="min-w-0 flex-1 rounded border p-2" placeholder="単語を検索" />
          <button className="rounded bg-sky-700 px-4 font-bold text-white">検索</button>
        </form>
        {items.length === 0 ? <p>登録された単語はありません。</p> : items.map((item) => (
          <article key={item.id} className="space-y-1 rounded-xl border bg-white p-4">
            <h2 className="text-lg font-bold">{item.term} {item.reading && <span className="text-sm font-normal text-slate-600">（{item.reading}）</span>}</h2>
            <p className="whitespace-pre-wrap">{item.meaning}</p>
            <button type="button" onClick={() => { setEditingId(String(item.id)); setForm({ term: item.term, reading: item.reading || '', meaning: item.meaning }); }} className="mr-4 underline">編集</button>
            <button type="button" onClick={() => remove(item.id)} className="text-red-700 underline">削除</button>
          </article>
        ))}
      </div>
    </main>
  );
}
