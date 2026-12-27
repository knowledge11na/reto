'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  sortWorldTriggerCharacters,
  WORLD_TRIGGER_ALL_PARAMETERS,
  worldTriggerConstellation,
  worldTriggerParameters,
} from '@/lib/worldTrigger.js';

const fields = [
  ['affiliation', '所属'], ['position', 'ポジション'], ['age', '年齢'], ['height', '身長'],
  ['bloodType', '血液型'], ['occupation', '職業'], ['overallRank', '個人総合順位'],
  ['positionRank', 'ポジション順位'],
];
const arrayFields = [['likes', '好きなもの'], ['family', 'ファミリー'], ['mainTriggers', 'メイントリガー'], ['subTriggers', 'サブトリガー']];
const inputClass = 'w-full rounded-lg border border-slate-300 p-2';

function parseBirthday(value) {
  const match = /^(?:\d{4}-(\d{2})-(\d{2})|(\d{1,2})\/(\d{1,2}))$/.exec(String(value || '').trim());
  if (!match) return null;
  const month = Number(match[1] || match[3]);
  const day = Number(match[2] || match[4]);
  if (month < 1 || month > 12 || day < 1 || day > new Date(2000, month, 0).getDate()) return null;
  return { month, day };
}

function normalizedBirthday(value) {
  const parts = parseBirthday(value);
  return parts ? `${parts.month}/${parts.day}` : '';
}

function displayBirthday(value) {
  const parts = parseBirthday(value);
  return parts ? `${parts.month}月${parts.day}日` : '';
}

function emptyCharacter() {
  return {
    name: '', affiliation: '', position: '', age: '', height: '', birthday: '', bloodType: '', occupation: '',
    likes: [''], family: [''], relationships: [{ name: '', description: '' }],
    customFields: [],
    parameterType: 'combatant',
    parameters: Object.fromEntries(WORLD_TRIGGER_ALL_PARAMETERS.map(([key]) => [key, ''])),
    overallRank: '', positionRank: '', mainTriggers: [''], subTriggers: [''],
  };
}

function normalizeCharacter(data) {
  const empty = emptyCharacter();
  const value = { ...empty, ...(data || {}) };
  for (const [key] of arrayFields) value[key] = Array.isArray(value[key]) && value[key].length ? value[key] : [''];
  value.relationships = Array.isArray(value.relationships) && value.relationships.length
    ? value.relationships : [{ name: '', description: '' }];
  value.birthday = normalizedBirthday(value.birthday);
  value.customFields = Array.isArray(value.customFields)
    ? value.customFields.map((field) => ({ label: String(field?.label || ''), value: String(field?.value || '') }))
    : [];
  value.parameterType = value.parameterType === 'operator' ? 'operator' : 'combatant';
  value.parameters = { ...empty.parameters, ...(value.parameters || {}) };
  return value;
}

function profileValue(character, field) {
  const data = normalizeCharacter(character.data);
  if (field.kind === 'birthday') return displayBirthday(data.birthday);
  if (field.kind === 'constellation') return worldTriggerConstellation(data.birthday);
  if (field.kind === 'parameter') return data.parameters[field.key] == null ? '' : String(data.parameters[field.key]);
  if (field.kind === 'array') return data[field.key].filter(Boolean).join('、');
  if (field.kind === 'relationships') {
    return data.relationships.filter((item) => item.name || item.description)
      .map((item) => [item.name, item.description].filter(Boolean).join('：')).join('、');
  }
  if (field.kind === 'custom') return data.customFields.find((item) => item.label.trim() === field.key)?.value || '';
  return String(data[field.key] ?? '').trim();
}

function RatingChart({ parameters, parameterType }) {
  const center = 150;
  const radius = 105;
  const chartParameters = worldTriggerParameters(parameterType);
  const angleStep = (Math.PI * 2) / chartParameters.length;
  const points = chartParameters.map(([key], index) => {
    const angle = (-Math.PI / 2) + (index * angleStep);
    const value = Number(parameters?.[key]) || 0;
    const distance = radius * Math.min(value, 10) / 10;
    return { key, value, angle, x: center + Math.cos(angle) * distance, y: center + Math.sin(angle) * distance };
  });
  const polygon = points.map(({ x, y }) => `${x},${y}`).join(' ');
  const overTen = Math.max(0, ...points.map(({ value }) => value - 10));
  const strokeWidth = Math.min(12, 2 + overTen * 0.3);
  return (
    <svg viewBox="0 0 300 300" role="img"
      aria-label={parameterType === 'operator' ? '6項目オペレーターパラメーター図' : '8項目パラメーター図'}
      className="mx-auto w-full max-w-sm">
      {[0.25, 0.5, 0.75, 1].map((scale) => (
        <polygon key={scale} points={chartParameters.map((_, index) => {
          const angle = (-Math.PI / 2) + (index * angleStep);
          return `${center + Math.cos(angle) * radius * scale},${center + Math.sin(angle) * radius * scale}`;
        }).join(' ')} fill="none" stroke="#cbd5e1" strokeWidth="1" />
      ))}
      {points.map(({ key, angle }) => <line key={key} x1={center} y1={center}
        x2={center + Math.cos(angle) * radius} y2={center + Math.sin(angle) * radius} stroke="#cbd5e1" />)}
      <polygon points={polygon} fill="rgba(14,165,233,.2)" stroke="#0284c7" strokeWidth={strokeWidth} strokeLinejoin="round" />
      {points.map(({ key, value }, index) => {
        const angle = (-Math.PI / 2) + (index * angleStep);
        const x = center + Math.cos(angle) * (radius + 25);
        const y = center + Math.sin(angle) * (radius + 25);
        return <text key={key} x={x} y={y} textAnchor="middle" dominantBaseline="middle" fontSize="10" fill="#0f172a">
          {chartParameters[index][1]} {value || 0}
        </text>;
      })}
      <text x="150" y="286" textAnchor="middle" fontSize="10" fill="#64748b">
        図形上限10（10超は線の太さで表示）
      </text>
    </svg>
  );
}

function CharacterDetails({ character }) {
  const data = normalizeCharacter(character.data);
  const pairs = [
    ...fields,
    ['birthday', '誕生日'],
    ['constellation', '星座'],
  ];
  function valueOf(key) {
    if (key === 'constellation') return worldTriggerConstellation(data.birthday);
    if (key === 'birthday') return displayBirthday(data.birthday);
    return data[key];
  }
  return (
    <article className="space-y-3 rounded-xl border bg-white p-4">
      {character.image_url && <img src={character.image_url} alt={`${character.name}の画像`} className="mx-auto max-h-72 max-w-full rounded object-contain" />}
      <h2 className="text-xl font-extrabold">{character.name}</h2>
      <RatingChart parameters={data.parameters} parameterType={data.parameterType} />
      <div className="grid grid-cols-2 gap-2 text-sm">
        {pairs.map(([key, title]) => <p key={key}><b>{title}：</b>{valueOf(key) || '—'}</p>)}
      </div>
      {arrayFields.map(([key, title]) => {
        const values = data[key].filter(Boolean);
        return values.length ? <p key={key}><b>{title}：</b>{values.join('、')}</p> : null;
      })}
      {data.customFields.filter((item) => item.label || item.value).map((item, index) =>
        <p key={`${item.label}-${index}`}><b>{item.label || 'その他'}：</b>{item.value || '—'}</p>)}
      {data.relationships.some((item) => item.name || item.description) && <section>
        <h3 className="font-bold">リレーション</h3>
        <ul className="list-inside list-disc">{data.relationships.filter((item) => item.name || item.description).map((item, index) =>
          <li key={index}>{item.name}{item.description && `：${item.description}`}</li>)}</ul>
      </section>}
    </article>
  );
}

export default function WorldTriggerCharactersPage() {
  const [characters, setCharacters] = useState([]);
  const [mode, setMode] = useState('menu');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('name');
  const [selectedId, setSelectedId] = useState('');
  const [form, setForm] = useState(emptyCharacter);
  const [imageUrl, setImageUrl] = useState('');
  const [imageFile, setImageFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [quiz, setQuiz] = useState(null);
  const [selectedQuizFields, setSelectedQuizFields] = useState([]);
  const [quizAnswers, setQuizAnswers] = useState({});
  const [quizResult, setQuizResult] = useState(null);
  const [birthdayMonth, setBirthdayMonth] = useState('');
  const [birthdayDay, setBirthdayDay] = useState('');

  async function load() {
    try {
      const res = await fetch('/api/world-trigger?kind=character', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'キャラクターを読み込めませんでした。');
      setCharacters(data.items || []);
    } catch (cause) {
      setError(cause.message || 'キャラクターを読み込めませんでした。');
    }
  }

  useEffect(() => {
    const initialMode = new URLSearchParams(window.location.search).get('mode');
    if (initialMode === 'new') setMode('newForm');
    else if (['edit', 'view', 'quiz'].includes(initialMode)) setMode(initialMode);
    load();
  }, []);

  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  const shown = useMemo(() => {
    const keyword = search.trim().toLocaleLowerCase();
    const filtered = characters.filter((character) => !keyword ||
      `${character.name} ${JSON.stringify(character.data)}`.toLocaleLowerCase().includes(keyword));
    return sortWorldTriggerCharacters(filtered, sort);
  }, [characters, search, sort]);

  const quizFields = useMemo(() => {
    const customLabels = [...new Set(characters.flatMap((character) =>
      normalizeCharacter(character.data).customFields.map((item) => item.label.trim()).filter(Boolean)))];
    return [
      ...fields.map(([key, label]) => ({ id: key, key, label, kind: 'scalar' })),
      { id: 'birthday', label: '誕生日', kind: 'birthday' },
      { id: 'constellation', label: '星座', kind: 'constellation' },
      ...arrayFields.map(([key, label]) => ({ id: key, key, label, kind: 'array' })),
      { id: 'relationships', label: 'リレーション', kind: 'relationships' },
      ...WORLD_TRIGGER_ALL_PARAMETERS.map(([key, label]) => ({ id: `parameter:${key}`, key, label: `パラメーター：${label}`, kind: 'parameter' })),
      ...customLabels.map((label) => ({ id: `custom:${label}`, key: label, label: `その他：${label}`, kind: 'custom' })),
    ];
  }, [characters]);

  function beginEdit(character) {
    setSelectedId(String(character.id));
    const characterForm = normalizeCharacter({ ...character.data, name: character.name });
    const birthday = parseBirthday(characterForm.birthday);
    setForm(characterForm);
    setBirthdayMonth(birthday ? String(birthday.month) : '');
    setBirthdayDay(birthday ? String(birthday.day) : '');
    setImageUrl(character.image_url || '');
    setImageFile(null);
    setPreviewUrl('');
    setMode('editForm');
  }

  function beginNew() {
    setSelectedId('');
    setForm(emptyCharacter());
    setBirthdayMonth('');
    setBirthdayDay('');
    setImageUrl('');
    setImageFile(null);
    setPreviewUrl('');
    setMode('newForm');
  }

  function updateArray(key, index, value) {
    setForm((current) => ({ ...current, [key]: current[key].map((item, i) => i === index ? value : item) }));
  }

  function updateBirthdayMonth(month) {
    const maxDay = month ? new Date(2000, Number(month), 0).getDate() : 0;
    const day = month && birthdayDay ? String(Math.min(Number(birthdayDay), maxDay)) : '';
    setBirthdayMonth(month);
    setBirthdayDay(day);
    setForm((current) => ({ ...current, birthday: month && day ? `${month}/${day}` : '' }));
  }

  function updateBirthdayDay(day) {
    setBirthdayDay(day);
    setForm((current) => ({ ...current, birthday: birthdayMonth && day ? `${birthdayMonth}/${day}` : '' }));
  }

  function addArray(key) {
    setForm((current) => ({ ...current, [key]: [...current[key], ''] }));
  }

  async function saveCharacter(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const body = new FormData();
      body.append('kind', 'character');
      body.append('payload', JSON.stringify({
        data: { ...form, name: form.name.trim(), constellation: worldTriggerConstellation(form.birthday) },
        imageUrl,
      }));
      if (imageFile) body.append('image', imageFile);
      const res = await fetch(selectedId ? `/api/world-trigger?id=${selectedId}` : '/api/world-trigger', {
        method: selectedId ? 'PUT' : 'POST',
        body,
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || 'キャラクターを保存できませんでした。');
      await load();
      setSelectedId(String(result.item.id));
      setMode('view');
    } catch (cause) {
      setError(cause.message || 'キャラクターを保存できませんでした。');
    } finally {
      setSaving(false);
    }
  }

  async function deleteCharacter(character) {
    if (!window.confirm(`${character.name}を削除しますか？`)) return;
    try {
      const res = await fetch(`/api/world-trigger?kind=character&id=${character.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'キャラクターを削除できませんでした。');
      setSelectedId('');
      await load();
    } catch (cause) {
      setError(cause.message || 'キャラクターを削除できませんでした。');
    }
  }

  const startQuiz = useCallback(() => {
    const selectedFields = quizFields.filter((field) => selectedQuizFields.includes(field.id));
    if (!selectedFields.length) {
      setError('クイズに出す項目を1つ以上選んでください。');
      return;
    }
    const candidates = characters.filter((character) =>
      selectedFields.every((field) => profileValue(character, field)));
    if (!candidates.length) {
      setError('選んだ項目がすべて登録されているキャラクターがいません。項目を選び直してください。');
      return;
    }
    const target = candidates[Math.floor(Math.random() * candidates.length)];
    setQuiz({ target, fields: selectedFields });
    setQuizAnswers(Object.fromEntries(selectedFields.map((field) => [field.id, ''])));
    setQuizResult(null);
    setError('');
  }, [characters, quizFields, selectedQuizFields]);

  function openQuiz() {
    setMode('quiz');
    setQuiz(null);
    setSelectedQuizFields([]);
    setQuizAnswers({});
    setQuizResult(null);
    setError('');
  }

  function submitProfileQuiz(event) {
    event.preventDefault();
    const correct = quiz.fields.every((field) =>
      quizAnswers[field.id]?.trim().toLocaleLowerCase() ===
      profileValue(quiz.target, field).trim().toLocaleLowerCase());
    setQuizResult(correct);
  }

  const selected = characters.find((character) => String(character.id) === selectedId);
  const isForm = mode === 'newForm' || mode === 'editForm';
  return (
    <main className="min-h-screen bg-sky-50 p-4 text-slate-900">
      <div className="mx-auto max-w-3xl space-y-4">
        <header className="flex justify-between"><h1 className="text-2xl font-bold">登場人物</h1><Link href="/world-trigger" className="underline">戻る</Link></header>
        {error && <p role="alert" className="rounded bg-red-50 p-3 text-red-700">{error}</p>}
        <nav className="grid grid-cols-2 gap-2">
          <button onClick={beginNew} className="rounded-lg border bg-white p-3 font-bold">キャラクターを新規登録する</button>
          <button onClick={() => { setMode('edit'); setSelectedId(''); }} className="rounded-lg border bg-white p-3 font-bold">キャラクター情報を編集する</button>
          <button onClick={() => { setMode('view'); setSelectedId(''); }} className="rounded-lg border bg-white p-3 font-bold">キャラクター情報を見る</button>
          <button onClick={openQuiz} className="rounded-lg border bg-white p-3 font-bold">キャラクター情報クイズを解く</button>
        </nav>

        {isForm && <form onSubmit={saveCharacter} className="space-y-4 rounded-xl border bg-white p-4">
          <h2 className="text-lg font-bold">{mode === 'newForm' ? 'キャラクターを新規登録' : 'キャラクター情報を編集'}</h2>
          <label className="block font-bold">画像
            <input type="file" accept="image/jpeg,image/png,image/gif,image/webp" className="mt-1 block w-full"
              onChange={(event) => {
                const file = event.target.files?.[0] || null;
                setImageFile(file);
                if (previewUrl) URL.revokeObjectURL(previewUrl);
                setPreviewUrl(file ? URL.createObjectURL(file) : '');
              }} />
          </label>
          {(previewUrl || imageUrl) && <img src={previewUrl || imageUrl} alt="キャラクター画像プレビュー" className="max-h-64 max-w-full rounded object-contain" />}
          <label className="block font-bold">名前<input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className={`${inputClass} mt-1`} /></label>
          <div className="grid grid-cols-2 gap-3">
            {fields.map(([key, label]) => <label key={key} className="font-bold">{label}
              <input value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} className={`${inputClass} mt-1`} />
            </label>)}
            <fieldset className="font-bold">
              <legend>誕生日（月日）</legend>
              <div className="mt-1 flex gap-2">
                <select aria-label="誕生日の月" value={birthdayMonth} onChange={(event) => updateBirthdayMonth(event.target.value)} className={inputClass}>
                  <option value="">月</option>
                  {Array.from({ length: 12 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}月</option>)}
                </select>
                <select aria-label="誕生日の日" value={birthdayDay} onChange={(event) => updateBirthdayDay(event.target.value)} className={inputClass} disabled={!birthdayMonth}>
                  <option value="">日</option>
                  {Array.from({ length: birthdayMonth ? new Date(2000, Number(birthdayMonth), 0).getDate() : 0 }, (_, index) =>
                    <option key={index + 1} value={index + 1}>{index + 1}日</option>)}
                </select>
              </div>
            </fieldset>
            <p className="self-end pb-2"><b>星座：</b>{worldTriggerConstellation(form.birthday) || '誕生日を入力'}</p>
          </div>
          {arrayFields.map(([key, label]) => <section key={key} className="space-y-2">
            <h3 className="font-bold">{label}</h3>
            {form[key].map((value, index) => <div key={index} className="flex gap-2">
              <input value={value} onChange={(event) => updateArray(key, index, event.target.value)} className={inputClass} />
              {form[key].length > 1 && <button type="button" onClick={() => setForm((current) => ({ ...current, [key]: current[key].filter((_, i) => i !== index) }))} className="rounded border px-3">−</button>}
            </div>)}
            <button type="button" onClick={() => addArray(key)} className="rounded border px-3 py-1">＋ 追加</button>
          </section>)}
          <section className="space-y-2">
            <h3 className="font-bold">その他（追加項目）</h3>
            <p className="text-sm text-slate-600">アタッカーポイントなど、このキャラクター固有のプロフィール項目を追加できます。</p>
            {form.customFields.map((item, index) => <div key={index} className="grid grid-cols-[1fr_1fr_auto] gap-2">
              <input aria-label={`追加項目${index + 1}の名前`} value={item.label}
                onChange={(event) => setForm((current) => ({ ...current, customFields: current.customFields.map((field, i) => i === index ? { ...field, label: event.target.value } : field) }))}
                className={inputClass} placeholder="項目名（例：アタッカーポイント）" />
              <input aria-label={`追加項目${index + 1}の値`} value={item.value}
                onChange={(event) => setForm((current) => ({ ...current, customFields: current.customFields.map((field, i) => i === index ? { ...field, value: event.target.value } : field) }))}
                className={inputClass} placeholder="値" />
              <button type="button" aria-label="追加項目を削除" onClick={() =>
                setForm((current) => ({ ...current, customFields: current.customFields.filter((_, i) => i !== index) }))}
                className="rounded border px-3">−</button>
            </div>)}
            <button type="button" onClick={() =>
              setForm((current) => ({ ...current, customFields: [...current.customFields, { label: '', value: '' }] }))}
              className="rounded border px-3 py-1">＋ 項目を追加</button>
          </section>
          <section className="space-y-2">
            <h3 className="font-bold">リレーション</h3>
            {form.relationships.map((relation, index) => <div key={index} className="grid grid-cols-[1fr_2fr_auto] gap-2">
              <input value={relation.name} onChange={(event) => setForm((current) => ({ ...current, relationships: current.relationships.map((row, i) => i === index ? { ...row, name: event.target.value } : row) }))} className={inputClass} placeholder="キャラクター名" />
              <input value={relation.description} onChange={(event) => setForm((current) => ({ ...current, relationships: current.relationships.map((row, i) => i === index ? { ...row, description: event.target.value } : row) }))} className={inputClass} placeholder="関係の説明" />
              {form.relationships.length > 1 && <button type="button" onClick={() => setForm((current) => ({ ...current, relationships: current.relationships.filter((_, i) => i !== index) }))} className="rounded border px-3">−</button>}
            </div>)}
            <button type="button" onClick={() => setForm((current) => ({ ...current, relationships: [...current.relationships, { name: '', description: '' }] }))} className="rounded border px-3 py-1">＋ リレーションを追加</button>
          </section>
          <section className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold">パラメーター（0〜10、10超も入力可）</h3>
              <button type="button" onClick={() => setForm((current) => ({
                ...current,
                parameterType: current.parameterType === 'operator' ? 'combatant' : 'operator',
              }))} className="rounded border px-3 py-1">
                {form.parameterType === 'operator' ? '通常隊員に切り替え' : 'オペレーターに切り替え'}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {worldTriggerParameters(form.parameterType).map(([key, label]) => <label key={key} className="font-bold">{label}
                <input type="number" min="0" value={form.parameters[key]} onChange={(event) => setForm((current) => ({ ...current, parameters: { ...current.parameters, [key]: event.target.value } }))} className={`${inputClass} mt-1`} />
              </label>)}
            </div>
          </section>
          <div className="flex gap-3">
            <button disabled={saving} className="rounded-full bg-sky-700 px-5 py-2 font-bold text-white disabled:opacity-50">{saving ? '保存中...' : '保存する'}</button>
            <button type="button" onClick={() => setMode(selectedId ? 'view' : 'menu')} className="underline">キャンセル</button>
          </div>
        </form>}

        {mode === 'quiz' && <section className="space-y-3 rounded-xl border bg-white p-4">
          <h2 className="font-bold">キャラクター情報・穴埋めクイズ</h2>
          {!quiz ? <>
            <p>クイズに出したいプロフィール項目を選んでください。選んだ項目が空欄になります。</p>
            <fieldset className="space-y-2">
              <legend className="font-bold">プロフィール項目</legend>
              {quizFields.filter((field) => field.kind !== 'custom').map((field) =>
                <label key={field.id} className="flex items-center gap-2">
                  <input type="checkbox" checked={selectedQuizFields.includes(field.id)}
                    onChange={() => setSelectedQuizFields((current) => current.includes(field.id)
                      ? current.filter((id) => id !== field.id) : [...current, field.id])} />
                  {field.label}
                </label>)}
            </fieldset>
            {quizFields.some((field) => field.kind === 'custom') && <fieldset className="space-y-2">
              <legend className="font-bold">その他（追加項目）</legend>
              {quizFields.filter((field) => field.kind === 'custom').map((field) =>
                <label key={field.id} className="flex items-center gap-2">
                  <input type="checkbox" checked={selectedQuizFields.includes(field.id)}
                    onChange={() => setSelectedQuizFields((current) => current.includes(field.id)
                      ? current.filter((id) => id !== field.id) : [...current, field.id])} />
                  {field.key}
                </label>)}
            </fieldset>}
            <button type="button" onClick={startQuiz} disabled={!selectedQuizFields.length}
              className="rounded-full bg-sky-700 px-5 py-2 font-bold text-white disabled:opacity-50">クイズ開始</button>
          </> : <form onSubmit={submitProfileQuiz} className="space-y-3">
            <p><b>{quiz.target.name}</b>のプロフィールを完成させてください。</p>
            {quiz.fields.map((field) => <label key={field.id} className="block font-bold">{field.label}
              <input required disabled={quizResult !== null} value={quizAnswers[field.id] || ''}
                onChange={(event) => setQuizAnswers((current) => ({ ...current, [field.id]: event.target.value }))}
                className={`${inputClass} mt-1`} />
            </label>)}
            {quizResult === null ? <button className="rounded-full bg-sky-700 px-5 py-2 font-bold text-white">回答する</button> : <>
              <p role="status" className={`font-bold ${quizResult ? 'text-emerald-700' : 'text-red-700'}`}>{quizResult ? '全問正解！' : '不正解があります。答えを確認してください。'}</p>
              {quiz.fields.map((field) => <p key={field.id}><b>{field.label}：</b>{profileValue(quiz.target, field)}</p>)}
              <button type="button" onClick={startQuiz} className="rounded-full bg-sky-700 px-5 py-2 font-bold text-white">次の問題</button>
              <button type="button" onClick={() => { setQuiz(null); setQuizResult(null); }} className="ml-3 underline">項目選択に戻る</button>
            </>}
          </form>}
        </section>}

        {(mode === 'edit' || mode === 'view' || mode === 'menu') && <>
          <section className="flex flex-col gap-2 sm:flex-row">
            <input value={search} onChange={(event) => setSearch(event.target.value)} className={`${inputClass} min-w-0 flex-1`} placeholder="名前やプロフィールを検索" />
            <select value={sort} onChange={(event) => setSort(event.target.value)} className="rounded border p-2" aria-label="並び順">
              <option value="name">名前順</option>
              <optgroup label="基本情報">
                <option value="age:asc">年齢が低い順</option><option value="age:desc">年齢が高い順</option>
                <option value="height:asc">身長が低い順</option><option value="height:desc">身長が高い順</option>
                <option value="overallRank:asc">個人総合順位が高い順</option><option value="overallRank:desc">個人総合順位が低い順</option>
                <option value="positionRank:asc">ポジション順位が高い順</option><option value="positionRank:desc">ポジション順位が低い順</option>
              </optgroup>
              <optgroup label="パラメーター">
                {WORLD_TRIGGER_ALL_PARAMETERS.map(([key, label]) => <option key={key} value={`parameter:${key}:desc`}>{label}が高い順</option>)}
                {WORLD_TRIGGER_ALL_PARAMETERS.map(([key, label]) => <option key={`${key}-asc`} value={`parameter:${key}:asc`}>{label}が低い順</option>)}
              </optgroup>
            </select>
          </section>
          {shown.length === 0 ? <p>キャラクターが登録されていません。</p> : <div className="grid gap-3 sm:grid-cols-2">
            {shown.map((character) => <button key={character.id} onClick={() => setSelectedId(String(character.id))} className={`rounded-xl border bg-white p-3 text-left ${selectedId === String(character.id) ? 'border-sky-600' : ''}`}>
              <span className="font-bold">{character.name}</span>
              <span className="block text-sm text-slate-600">{character.data?.affiliation || '所属未登録'}{character.data?.age ? ` ／ ${character.data.age}歳` : ''}</span>
            </button>)}
          </div>}
        </>}
        {selected && (mode === 'view' || mode === 'edit') && <>
          <CharacterDetails character={selected} />
          {mode === 'edit' && <div className="flex gap-4"><button onClick={() => beginEdit(selected)} className="underline">このキャラクターを編集</button><button onClick={() => deleteCharacter(selected)} className="text-red-700 underline">削除</button></div>}
        </>}
        {characters.length === 0 && mode !== 'newForm' && <p className="text-sm text-slate-600">登録されているキャラクターはありません。</p>}
      </div>
    </main>
  );
}
