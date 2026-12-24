'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

const panel = 'space-y-4 rounded-2xl border bg-white p-4 shadow-sm';
const field = 'w-full rounded-lg border border-slate-300 p-2';
const button = 'rounded-full bg-sky-700 px-5 py-2 font-bold text-white disabled:opacity-50';
const questionTypes = [
  ['single', '単一選択'], ['order', '並び替え'], ['multi', '複数選択'], ['text', '記述'],
];

export default function WorldTriggerSubmitPage() {
  const [contentType, setContentType] = useState('');
  const [type, setType] = useState('');
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [correct, setCorrect] = useState('');
  const [imageFile, setImageFile] = useState(null);
  const [imageUrl, setImageUrl] = useState('');
  const [imagePreview, setImagePreview] = useState('');
  const [id, setId] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const editId = new URLSearchParams(window.location.search).get('id');
    if (!editId) return;
    setId(editId);
    setLoading(true);
    fetch(`/api/world-trigger?kind=question&id=${encodeURIComponent(editId)}&mode=edit`, { cache: 'no-store' })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || '問題を取得できませんでした。');
        const item = data.item;
        setContentType(item.content_type);
        setType(item.question_type);
        setQuestion(item.question);
        setOptions(item.options || []);
        setCorrect(item.correct_answer);
        setImageUrl(item.image_url || '');
      })
      .catch((cause) => setError(cause.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => () => {
    if (imagePreview) URL.revokeObjectURL(imagePreview);
  }, [imagePreview]);

  function chooseContent(value) {
    setContentType(value);
    setType('');
  }

  function addOption() {
    setOptions((current) => [...current, '']);
  }

  function changeOption(index, value) {
    const previousOption = options[index];
    setOptions((current) => current.map((option, i) => i === index ? value : option));
    setCorrect((current) => {
      if (Array.isArray(current)) return current.map((item) => item === previousOption ? value : item);
      return current === previousOption ? value : current;
    });
  }

  function toggleCorrect(option) {
    setCorrect((current) => {
      const selected = Array.isArray(current) ? current : [];
      return selected.includes(option) ? selected.filter((item) => item !== option) : [...selected, option];
    });
  }

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const form = new FormData();
      form.append('kind', 'question');
      form.append('payload', JSON.stringify({
        contentType, type, question, options: options.filter((option) => option.trim()),
        correct: type === 'order' ? options.filter((option) => option.trim()) : correct, imageUrl,
      }));
      if (imageFile) form.append('image', imageFile);
      const res = await fetch(id ? `/api/world-trigger?id=${encodeURIComponent(id)}` : '/api/world-trigger', {
        method: id ? 'PUT' : 'POST',
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '問題を保存できませんでした。');
      window.location.href = '/world-trigger/problems';
    } catch (cause) {
      setError(cause.message || '問題を保存できませんでした。');
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="min-h-screen bg-sky-50 p-4 text-slate-900">
      <div className="mx-auto max-w-2xl space-y-4">
        <header className="flex items-center justify-between"><h1 className="text-2xl font-bold">{id ? '問題を編集' : 'ワ－トリ問題を投稿'}</h1><Link href="/world-trigger" className="underline">戻る</Link></header>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        {loading && <p>問題を読み込み中...</p>}
        {!id && !contentType && <section className={panel}>
          <h2 className="font-bold">問題の種類を選択</h2>
          <button type="button" className={button} onClick={() => chooseContent('image')}>画像問題</button>
          <button type="button" className={`${button} ml-2`} onClick={() => chooseContent('text')}>文章問題</button>
        </section>}
        {!id && contentType && !type && <section className={panel}>
          <h2 className="font-bold">{contentType === 'image' ? '画像問題' : '文章問題'}：回答形式を選択</h2>
          <div className="grid grid-cols-2 gap-2">{questionTypes.map(([value, label]) => (
            <button type="button" key={value} onClick={() => setType(value)} className="rounded-lg border p-3 font-bold hover:bg-sky-50">{label}</button>
          ))}</div>
          <button type="button" onClick={() => setContentType('')} className="underline">問題の種類に戻る</button>
        </section>}
        {type && <form onSubmit={submit} className={panel}>
          <p className="text-sm text-slate-600">{contentType === 'image' ? '画像問題' : '文章問題'} ／ {questionTypes.find(([value]) => value === type)?.[1]}</p>
          {contentType === 'image' && <>
            <label className="block font-bold">問題画像
              <input className="mt-1 block w-full" type="file" accept="image/jpeg,image/png,image/gif,image/webp"
                required={!imageUrl} onChange={(event) => {
                  const file = event.target.files?.[0] || null;
                  setImageFile(file);
                  if (imagePreview) URL.revokeObjectURL(imagePreview);
                  setImagePreview(file ? URL.createObjectURL(file) : '');
                }} />
            </label>
            {(imagePreview || imageUrl) && <img src={imagePreview || imageUrl} alt="問題画像プレビュー" className="max-h-72 max-w-full rounded object-contain" />}
          </>}
          <label className="block font-bold">問題文
            <textarea required value={question} onChange={(event) => setQuestion(event.target.value)} className={`${field} mt-1`} rows={3} />
          </label>
          {type === 'text' ? <label className="block font-bold">正解
            <input required value={typeof correct === 'string' ? correct : ''} onChange={(event) => setCorrect(event.target.value)} className={`${field} mt-1`} />
          </label> : <div className="space-y-2">
            <h2 className="font-bold">{type === 'order' ? '選択肢を正解の順番に入力' : '選択肢と正解を入力'}</h2>
            {options.map((option, index) => <div key={index} className="flex items-center gap-2">
              {type === 'single' && <input type="radio" name="correct" required checked={correct === option && !!option} disabled={!option} onChange={() => setCorrect(option)} aria-label={`${index + 1}を正解にする`} />}
              {type === 'multi' && <input type="checkbox" checked={Array.isArray(correct) && correct.includes(option) && !!option} disabled={!option} onChange={() => toggleCorrect(option)} aria-label={`${index + 1}を正解にする`} />}
              {type === 'order' && <span className="w-6 text-center">{index + 1}.</span>}
              <input value={option} required onChange={(event) => changeOption(index, event.target.value)} className={field} placeholder={`選択肢 ${index + 1}`} />
              {options.length > 2 && <button type="button" aria-label="選択肢を削除" onClick={() => {
                const removedOption = options[index];
                setOptions((current) => current.filter((_, i) => i !== index));
                setCorrect((current) => Array.isArray(current)
                  ? current.filter((item) => item !== removedOption)
                  : current === removedOption ? '' : current);
              }} className="rounded border px-3 py-2">−</button>}
            </div>)}
            <button type="button" onClick={addOption} className="rounded border px-3 py-2">＋ 選択肢を追加</button>
            {type === 'order' && <p className="text-sm text-slate-600">並び替えの正解になる順番で選択肢を入力してください。</p>}
            {type === 'multi' && <p className="text-sm text-slate-600">正解の選択肢にチェックしてください。</p>}
          </div>}
          <button disabled={saving} className={button}>{saving ? '保存中...' : id ? '変更を保存' : '投稿する'}</button>
          <Link href="/world-trigger" className="ml-3 underline">キャンセル</Link>
        </form>}
      </div>
    </main>
  );
}
