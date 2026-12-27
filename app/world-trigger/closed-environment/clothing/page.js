'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';

function answerMatches(actual, expected) {
  return String(actual || '').normalize('NFKC').trim().toLocaleLowerCase() ===
    String(expected || '').normalize('NFKC').trim().toLocaleLowerCase();
}

export default function WorldTriggerClothingPage() {
  const [items, setItems] = useState([]);
  const [mode, setMode] = useState('register');
  const [characterName, setCharacterName] = useState('');
  const [imageFile, setImageFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [quizItem, setQuizItem] = useState(null);
  const [answer, setAnswer] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const fileInput = useRef(null);

  async function load() {
    try {
      const res = await fetch('/api/world-trigger?kind=clothing', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '服装を読み込めませんでした。');
      setItems(data.items || []);
    } catch (cause) {
      setError(cause.message || '服装を読み込めませんでした。');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  function startQuiz() {
    if (!items.length) {
      setError('クイズに使える服装がありません。先に画像を登録してください。');
      return;
    }
    setQuizItem(items[Math.floor(Math.random() * items.length)]);
    setAnswer('');
    setResult(null);
    setError('');
  }

  async function submitClothing(event) {
    event.preventDefault();
    if (!imageFile) {
      setError('服装画像を選択してください。');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const body = new FormData();
      body.append('kind', 'clothing');
      body.append('payload', JSON.stringify({ characterName }));
      body.append('image', imageFile);
      const res = await fetch('/api/world-trigger', { method: 'POST', body });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '服装を登録できませんでした。');
      setCharacterName('');
      setImageFile(null);
      setPreviewUrl('');
      if (fileInput.current) fileInput.current.value = '';
      await load();
    } catch (cause) {
      setError(cause.message || '服装を登録できませんでした。');
    } finally {
      setSaving(false);
    }
  }

  async function deleteClothing(item) {
    if (!window.confirm(`${item.character_name}の服装画像を削除しますか？`)) return;
    try {
      const res = await fetch(`/api/world-trigger?kind=clothing&id=${item.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '服装を削除できませんでした。');
      setItems((current) => current.filter((entry) => entry.id !== item.id));
    } catch (cause) {
      setError(cause.message || '服装を削除できませんでした。');
    }
  }

  function submitAnswer(event) {
    event.preventDefault();
    setResult(answerMatches(answer, quizItem.character_name));
  }

  return (
    <main className="min-h-screen bg-sky-50 p-4 text-slate-900">
      <div className="mx-auto max-w-3xl space-y-4">
        <header className="flex items-center justify-between">
          <h1 className="text-2xl font-extrabold">閉鎖環境試験：服装</h1>
          <Link href="/world-trigger/closed-environment" className="underline">戻る</Link>
        </header>
        <nav className="flex flex-wrap gap-2">
          <button type="button" onClick={() => { setMode('register'); setQuizItem(null); }} className="rounded-full border bg-white px-4 py-2 font-bold">服装を登録</button>
          <button type="button" onClick={() => { setMode('quiz'); setQuizItem(null); setResult(null); }} className="rounded-full border bg-white px-4 py-2 font-bold">クイズモード</button>
        </nav>
        {error && <p role="alert" className="rounded bg-red-50 p-3 text-red-700">{error}</p>}
        {mode === 'register' && <>
          <form onSubmit={submitClothing} className="space-y-3 rounded-xl border bg-white p-4">
            <h2 className="font-bold">服装画像を登録</h2>
            <label className="block font-bold">画像
              <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/gif,image/webp" required
                className="mt-1 block w-full" onChange={(event) => {
                  const file = event.target.files?.[0] || null;
                  setImageFile(file);
                  if (previewUrl) URL.revokeObjectURL(previewUrl);
                  setPreviewUrl(file ? URL.createObjectURL(file) : '');
                }} />
            </label>
            {previewUrl && <img src={previewUrl} alt="服装画像プレビュー" className="max-h-80 max-w-full rounded object-contain" />}
            <label className="block font-bold">キャラクター名
              <input required value={characterName} onChange={(event) => setCharacterName(event.target.value)} className="mt-1 w-full rounded border p-2" />
            </label>
            <button disabled={saving} className="rounded-full bg-sky-700 px-5 py-2 font-bold text-white disabled:opacity-50">
              {saving ? '登録中...' : '登録する'}
            </button>
          </form>
          <section className="space-y-3">
            <h2 className="font-bold">登録済みの服装</h2>
            {loading ? <p>読み込み中...</p> : items.length === 0 ? <p>まだ服装が登録されていません。</p> : <div className="grid gap-3 sm:grid-cols-2">
              {items.map((item) => <article key={item.id} className="rounded-xl border bg-white p-3">
                <img src={item.image_url} alt={`${item.character_name}の服装`} className="max-h-64 w-full rounded object-contain" />
                <p className="mt-2 font-bold">{item.character_name}</p>
                <button type="button" onClick={() => deleteClothing(item)} className="mt-2 text-sm text-red-700 underline">削除</button>
              </article>)}
            </div>}
          </section>
        </>}
        {mode === 'quiz' && <section className="space-y-3 rounded-xl border bg-white p-4">
          <h2 className="text-lg font-bold">この服を着ているキャラクターは誰？</h2>
          {!quizItem ? <button type="button" onClick={startQuiz} className="rounded-full bg-sky-700 px-5 py-2 font-bold text-white">クイズ開始</button> : <form onSubmit={submitAnswer} className="space-y-3">
            <img src={quizItem.image_url} alt="服装クイズ画像" className="mx-auto max-h-[60vh] max-w-full rounded object-contain" />
            <label className="block font-bold">キャラクター名
              <input required disabled={result !== null} value={answer} onChange={(event) => setAnswer(event.target.value)} className="mt-1 w-full rounded border p-2" />
            </label>
            {result === null ? <button className="rounded-full bg-sky-700 px-5 py-2 font-bold text-white">回答する</button> : <>
              <p role="status" className={`font-bold ${result ? 'text-emerald-700' : 'text-red-700'}`}>
                {result ? '正解！' : `不正解。正解は「${quizItem.character_name}」です。`}
              </p>
              <button type="button" onClick={startQuiz} className="rounded-full bg-sky-700 px-5 py-2 font-bold text-white">次の問題</button>
            </>}
          </form>}
        </section>}
      </div>
    </main>
  );
}
