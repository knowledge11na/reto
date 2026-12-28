'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';

function answerMatches(actual, expected) {
  return String(actual || '').normalize('NFKC').trim().toLocaleLowerCase() ===
    String(expected || '').normalize('NFKC').trim().toLocaleLowerCase();
}

export default function WorldTriggerTrionSoldiersPage() {
  const [items, setItems] = useState([]);
  const [mode, setMode] = useState('register');
  const [unitName, setUnitName] = useState('');
  const [creatorName, setCreatorName] = useState('');
  const [imageFile, setImageFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [quizItem, setQuizItem] = useState(null);
  const [unitAnswer, setUnitAnswer] = useState('');
  const [creatorAnswer, setCreatorAnswer] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const fileInput = useRef(null);

  async function load() {
    try {
      const res = await fetch('/api/world-trigger?kind=trion-soldier', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'トリオン兵を読み込めませんでした。');
      setItems(data.items || []);
      setError('');
    } catch (cause) {
      setError(cause.message || 'トリオン兵を読み込めませんでした。');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  function startQuiz() {
    if (!items.length) {
      setError('クイズに使えるトリオン兵がありません。先に画像を登録してください。');
      return;
    }
    setQuizItem(items[Math.floor(Math.random() * items.length)]);
    setUnitAnswer('');
    setCreatorAnswer('');
    setResult(null);
    setError('');
  }

  async function submitTrionSoldier(event) {
    event.preventDefault();
    if (!imageFile) {
      setError('トリオン兵の画像を選択してください。');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const body = new FormData();
      body.append('kind', 'trion-soldier');
      body.append('payload', JSON.stringify({ unitName, creatorName }));
      body.append('image', imageFile);
      const res = await fetch('/api/world-trigger', { method: 'POST', body });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'トリオン兵を登録できませんでした。');
      setUnitName('');
      setCreatorName('');
      setImageFile(null);
      setPreviewUrl('');
      if (fileInput.current) fileInput.current.value = '';
      await load();
    } catch (cause) {
      setError(cause.message || 'トリオン兵を登録できませんでした。');
    } finally {
      setSaving(false);
    }
  }

  async function deleteTrionSoldier(item) {
    if (!window.confirm(`「${item.unit_name}」の画像を削除しますか？`)) return;
    try {
      const res = await fetch(`/api/world-trigger?kind=trion-soldier&id=${item.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'トリオン兵を削除できませんでした。');
      setItems((current) => current.filter((entry) => entry.id !== item.id));
    } catch (cause) {
      setError(cause.message || 'トリオン兵を削除できませんでした。');
    }
  }

  function submitAnswer(event) {
    event.preventDefault();
    setResult(
      answerMatches(unitAnswer, quizItem.unit_name) &&
      answerMatches(creatorAnswer, quizItem.creator_name)
    );
  }

  return (
    <main className="min-h-screen bg-sky-50 p-4 text-slate-900">
      <div className="mx-auto max-w-3xl space-y-4">
        <header className="flex items-center justify-between">
          <h1 className="text-2xl font-extrabold">閉鎖環境試験：トリオン兵製作</h1>
          <Link href="/world-trigger/closed-environment" className="underline">戻る</Link>
        </header>
        <nav className="flex flex-wrap gap-2">
          <button type="button" onClick={() => { setMode('register'); setQuizItem(null); }} className="rounded-full border bg-white px-4 py-2 font-bold">トリオン兵を登録</button>
          <button type="button" onClick={() => { setMode('quiz'); setQuizItem(null); setResult(null); }} className="rounded-full border bg-white px-4 py-2 font-bold">クイズモード</button>
        </nav>
        {error && <p role="alert" className="rounded bg-red-50 p-3 text-red-700">{error}</p>}
        {mode === 'register' && <>
          <form onSubmit={submitTrionSoldier} className="space-y-3 rounded-xl border bg-white p-4">
            <h2 className="font-bold">トリオン兵を登録</h2>
            <label className="block font-bold">画像
              <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/gif,image/webp" required
                className="mt-1 block w-full" onChange={(event) => {
                  const file = event.target.files?.[0] || null;
                  setImageFile(file);
                  setPreviewUrl(file ? URL.createObjectURL(file) : '');
                }} />
            </label>
            {previewUrl && <img src={previewUrl} alt="トリオン兵画像プレビュー" className="max-h-80 max-w-full rounded object-contain" />}
            <label className="block font-bold">ユニット名
              <input required value={unitName} onChange={(event) => setUnitName(event.target.value)} className="mt-1 w-full rounded border p-2" />
            </label>
            <label className="block font-bold">製作者の名前
              <input required value={creatorName} onChange={(event) => setCreatorName(event.target.value)} className="mt-1 w-full rounded border p-2" />
            </label>
            <button disabled={saving} className="rounded-full bg-sky-700 px-5 py-2 font-bold text-white disabled:opacity-50">
              {saving ? '登録中...' : '登録する'}
            </button>
          </form>
          <section className="space-y-3">
            <h2 className="font-bold">登録済みのトリオン兵</h2>
            {loading ? <p>読み込み中...</p> : items.length === 0 ? <p>まだトリオン兵が登録されていません。</p> : <div className="grid gap-3 sm:grid-cols-2">
              {items.map((item) => <article key={item.id} className="rounded-xl border bg-white p-3">
                <img src={item.image_url} alt={`${item.unit_name}の画像`} className="max-h-64 w-full rounded object-contain" />
                <p className="mt-2 font-bold">{item.unit_name}</p>
                <p>製作者：{item.creator_name}</p>
                <button type="button" onClick={() => deleteTrionSoldier(item)} className="mt-2 text-sm text-red-700 underline">削除</button>
              </article>)}
            </div>}
          </section>
        </>}
        {mode === 'quiz' && <section className="space-y-3 rounded-xl border bg-white p-4">
          <h2 className="text-lg font-bold">画像からユニット名と製作者を答える</h2>
          {!quizItem ? <button type="button" onClick={startQuiz} className="rounded-full bg-sky-700 px-5 py-2 font-bold text-white">クイズ開始</button> : <form onSubmit={submitAnswer} className="space-y-3">
            <img src={quizItem.image_url} alt="トリオン兵クイズ画像" className="mx-auto max-h-[60vh] max-w-full rounded object-contain" />
            <label className="block font-bold">ユニット名
              <input required disabled={result !== null} value={unitAnswer} onChange={(event) => setUnitAnswer(event.target.value)} className="mt-1 w-full rounded border p-2" />
            </label>
            <label className="block font-bold">製作者の名前
              <input required disabled={result !== null} value={creatorAnswer} onChange={(event) => setCreatorAnswer(event.target.value)} className="mt-1 w-full rounded border p-2" />
            </label>
            {result === null ? <button className="rounded-full bg-sky-700 px-5 py-2 font-bold text-white">答え合わせ</button> : <>
              <p role="status" className={`font-bold ${result ? 'text-emerald-700' : 'text-red-700'}`}>
                {result ? '正解！' : `不正解。ユニット名は「${quizItem.unit_name}」、製作者は「${quizItem.creator_name}」です。`}
              </p>
              <button type="button" onClick={startQuiz} className="rounded-full bg-sky-700 px-5 py-2 font-bold text-white">次の問題</button>
            </>}
          </form>}
        </section>}
      </div>
    </main>
  );
}
