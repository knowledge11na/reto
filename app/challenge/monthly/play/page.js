'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

function formatTime(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export default function MonthlyChallengePlayPage() {
  const router = useRouter();
  const [state, setState] = useState(null);
  const [answer, setAnswer] = useState('');
  const [deadline, setDeadline] = useState(null);
  const [remaining, setRemaining] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const acceptState = useCallback((data) => {
    if (data.status === 'finished') {
      router.replace('/challenge/monthly/result');
    } else if (data.status === 'playing') {
      setState(data);
      setAnswer(data.question.type === 'multi' || data.question.type === 'order' ? [] : '');
      setRemaining(data.remainingMs);
      setDeadline(Date.now() + data.remainingMs);
    } else {
      setError('挑戦が見つかりません。開始ページからお試しください。');
    }
  }, [router]);

  const reload = useCallback(async () => {
    try {
      const season = sessionStorage.getItem('monthly_challenge_season');
      const res = await fetch(`/api/monthly-challenge/state?season=${encodeURIComponent(season || '')}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '挑戦状況を取得できませんでした。');
      setError('');
      acceptState(data);
    } catch (err) {
      setError(err.message || '挑戦状況を取得できませんでした。');
    }
  }, [acceptState]);

  useEffect(() => { reload(); }, [reload]);

  useEffect(() => {
    if (deadline === null) return;
    const timer = setInterval(() => {
      const left = Math.max(0, deadline - Date.now());
      setRemaining(left);
      if (left === 0) {
        clearInterval(timer);
        reload();
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [deadline, reload]);

  async function submitAnswer() {
    if (!state || busy || remaining <= 0) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/monthly-challenge/answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ season: state.monthSeed, index: state.currentIndex, answer }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '回答を保存できませんでした。');
      acceptState(data);
    } catch (err) {
      setError(err.message || '回答を保存できませんでした。');
    } finally {
      setBusy(false);
    }
  }

  const question = state?.question;
  return (
    <div className="min-h-screen bg-purple-50 p-4 text-slate-900">
      <main className="max-w-2xl mx-auto space-y-4">
        <h1 className="text-xl font-bold">マンスリーチャレンジ</h1>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        {!state && !error && <p>読み込み中...</p>}
        {question && (
          <>
            <p>{state.currentIndex + 1} / 100　残り時間 {formatTime(remaining)}</p>
            <section className="bg-white rounded-xl p-5 space-y-3">
              <h2 className="font-bold whitespace-pre-wrap">{question.question}</h2>
              {question.type === 'text' || !question.options?.length ? (
                <input value={answer} onChange={(event) => setAnswer(event.target.value)} className="w-full border rounded p-2" placeholder="回答を入力" />
              ) : question.type === 'multi' || question.type === 'order' ? (
                <>
                  {question.options.map((option, index) => {
                    const selected = answer.includes(option);
                    return (
                      <button key={index} type="button" disabled={question.type === 'order' && selected}
                        onClick={() => setAnswer((previous) => question.type === 'multi' && selected
                          ? previous.filter((item) => item !== option) : [...previous, option])}
                        className={`block w-full text-left border rounded p-2 ${selected ? 'bg-purple-200' : ''}`}>
                        {question.type === 'order' && selected ? `${answer.indexOf(option) + 1}. ` : ''}{option}
                      </button>
                    );
                  })}
                  {question.type === 'order' && <button type="button" onClick={() => setAnswer([])}>並び順をクリア</button>}
                </>
              ) : (
                question.options.map((option, index) => (
                  <label key={index} className="block border rounded p-2">
                    <input type="radio" name="answer" checked={answer === option} onChange={() => setAnswer(option)} /> {option}
                  </label>
                ))
              )}
            </section>
            <button type="button" disabled={busy || remaining <= 0} onClick={submitAnswer}
              className="w-full bg-purple-600 text-white rounded-full p-3 disabled:opacity-50">
              {busy ? '保存中...' : state.currentIndex === 99 ? '回答して結果を見る' : '次の問題へ'}
            </button>
            <p className="text-sm">前の問題には戻れません。未回答のまま進むと不正解になります。</p>
          </>
        )}
        {error && <button type="button" onClick={reload} className="underline">挑戦状況を再取得</button>}
      </main>
    </div>
  );
}
