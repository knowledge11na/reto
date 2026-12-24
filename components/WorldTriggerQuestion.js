'use client';

import { useMemo, useState } from 'react';
import { toggleWorldTriggerAnswer } from '@/lib/worldTrigger.js';

export default function WorldTriggerQuestion({ item, onAnswered }) {
  const [answer, setAnswer] = useState(item.question_type === 'multi' || item.question_type === 'order' ? [] : '');
  const [result, setResult] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const isList = item.question_type === 'multi' || item.question_type === 'order';
  const options = useMemo(() => [...(item.options || [])].sort((a, b) => {
    function hash(value) {
      let total = 0;
      for (const char of `${item.id}:${value}`) total = (total * 31 + char.charCodeAt(0)) | 0;
      return total;
    }
    return hash(a) - hash(b) || a.localeCompare(b);
  }), [item.id, item.options]);

  async function submit(event) {
    event.preventDefault();
    if (result !== null) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/world-trigger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'answer', id: item.id, type: item.question_type, answer }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '回答を判定できませんでした。');
      setResult(data);
      onAnswered?.(data.correct);
    } catch (cause) {
      setError(cause.message || '回答を判定できませんでした。');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-2xl border bg-white p-4 shadow-sm">
      {item.image_url && <img src={item.image_url} alt="問題画像" className="mx-auto max-h-[55vh] w-auto max-w-full rounded-lg object-contain" />}
      <h2 className="whitespace-pre-wrap text-lg font-bold">{item.question}</h2>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {item.question_type === 'text' ? (
        <input aria-label="回答" value={answer} disabled={result !== null}
          onChange={(event) => setAnswer(event.target.value)} className="w-full rounded border p-3" />
      ) : (
        <div className="space-y-2">
          {options.map((option, index) => {
            const selected = isList ? answer.includes(option) : answer === option;
            return item.question_type === 'single' ? (
              <label key={`${index}-${option}`} className={`block rounded-lg border p-3 ${selected ? 'bg-sky-100' : ''}`}>
                <input type="radio" name={`wt-question-${item.id}`} checked={selected} disabled={result !== null}
                  onChange={() => setAnswer(option)} /> {option}
              </label>
            ) : (
              <button key={`${index}-${option}`} type="button" disabled={result !== null}
                aria-pressed={selected}
                onClick={() => setAnswer((previous) => toggleWorldTriggerAnswer(previous, option, item.question_type))}
                className={`block w-full rounded-lg border p-3 text-left ${selected ? 'border-sky-500 bg-sky-100' : 'bg-white'}`}>
                {item.question_type === 'order' && selected ? `${answer.indexOf(option) + 1}. ` : ''}
                {item.question_type === 'multi' && <span>{selected ? '☑ ' : '☐ '}</span>}
                {option}
              </button>
            );
          })}
        </div>
      )}
      {item.question_type === 'order' && <p className="text-sm text-slate-600">選択した順番：{answer.join(' → ') || '未選択'}（選択肢を再度タップで解除）</p>}
      {item.question_type === 'multi' && <p className="text-sm text-slate-600">複数選択（再度タップで解除）</p>}
      {result !== null && <p role="status" className={result.correct ? 'font-bold text-emerald-700' : 'font-bold text-red-700'}>
        {result.correct ? '正解！' : `不正解。正解：${Array.isArray(result.correctAnswer) ? result.correctAnswer.join(' → ') : result.correctAnswer}`}
      </p>}
      {result === null
        ? <button className="w-full rounded-full bg-sky-600 p-3 font-bold text-white disabled:opacity-40"
          disabled={submitting || (isList ? answer.length === 0 : !String(answer).trim())}>{submitting ? '判定中...' : '回答する'}</button>
        : <button type="button" onClick={() => onAnswered?.(null)} className="w-full rounded-full bg-slate-700 p-3 font-bold text-white">次の問題へ</button>}
    </form>
  );
}
