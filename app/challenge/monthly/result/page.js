'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import QuestionReviewAndReport from '@/components/QuestionReviewAndReport';
import { monthlySeasonLabel } from '@/lib/monthlyChallengeSeasons.js';

function answerText(value) {
  if (Array.isArray(value)) return value.join(' / ');
  return value == null || value === '' ? '未回答' : String(value);
}

export default function MonthlyChallengeResultPage() {
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    async function load() {
      try {
        const season = sessionStorage.getItem('monthly_challenge_season');
        const res = await fetch(`/api/monthly-challenge/state?season=${encodeURIComponent(season || '')}`, { cache: 'no-store' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || '結果を取得できませんでした。');
        if (data.status !== 'finished') throw new Error('まだ挑戦が終了していません。');
        setResult(data);
      } catch (err) {
        setError(err.message || '結果を取得できませんでした。');
      }
    }
    load();
  }, []);

  const review = result?.questions.map((question) => ({
    question_id: question.id,
    text: question.question,
    userAnswerText: answerText(question.userAnswer),
    correctAnswerText: answerText(question.correct),
    isCorrect: question.isCorrect,
  }));
  return (
    <div className="min-h-screen bg-purple-50 p-4 text-slate-900">
      <main className="max-w-2xl mx-auto space-y-4">
        <h1 className="text-2xl font-bold">マンスリーチャレンジ結果</h1>
        {error && <p role="alert">{error}</p>}
        {!result && !error && <p>読み込み中...</p>}
        {result && (
          <>
            <p>{monthlySeasonLabel(result.monthSeed)}：{result.correctCount} / 100 問正解</p>
            <p>獲得ベリー：{result.berriesEarned}</p>
            <div className="space-y-2">
              {result.questions.map((question, index) => (
                <div key={question.id} className="bg-white rounded p-3">
                  <p>{index + 1}. {question.question}</p>
                  <p>{question.isCorrect ? '正解' : '不正解'}　回答：{answerText(question.userAnswer)}</p>
                  <p>正解：{answerText(question.correct)}</p>
                  {question.altAnswers?.length > 0 && <p>別解：{question.altAnswers.join(' / ')}</p>}
                </div>
              ))}
            </div>
            <QuestionReviewAndReport questions={review} sourceMode="challenge" />
            <Link href="/ranking?tab=monthly" className="block underline">ランキングを見る</Link>
          </>
        )}
        <Link href="/challenge" className="block underline">チャレンジに戻る</Link>
      </main>
    </div>
  );
}
