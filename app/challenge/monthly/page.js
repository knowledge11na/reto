'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

export default function MonthlyChallengeStartPage() {
  const router = useRouter();

  const [me, setMe] = useState(null);
  const [loadingMe, setLoadingMe] = useState(true);
  const [loadingStart, setLoadingStart] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [statusError, setStatusError] = useState(false);
  const [alreadyPlayed, setAlreadyPlayed] = useState(false);
  const [inProgress, setInProgress] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/me', { cache: 'no-store' });
        const data = await res.json();
        setMe(data.user || null);

        if (!data.user) {
          setAlreadyPlayed(false);
          return;
        }

        const checkRes = await fetch('/api/monthly-challenge/state', { cache: 'no-store' });
        const checkData = await checkRes.json();
        if (!checkRes.ok) throw new Error(checkData.error || '挑戦状況を取得できませんでした。');
        setAlreadyPlayed(checkData.status === 'finished');
        setInProgress(checkData.status === 'playing');
        if (checkData.status !== 'not_started') {
          sessionStorage.setItem('monthly_challenge_season', String(checkData.monthSeed));
        }
      } catch (error) {
        console.error('monthly challenge status error', error);
        setErrorMessage(error.message || '挑戦状況を取得できませんでした。');
        setStatusError(true);
      } finally {
        setLoadingMe(false);
      }
    })();
  }, []);

  const handleStart = async () => {
    if (!me || loadingStart) return;
    setErrorMessage('');
    setLoadingStart(true);

    try {
      const res = await fetch('/api/monthly-challenge/start', {
        method: 'POST',
        body: JSON.stringify({ user_id: me.id }),
      });

      const data = await res.json();

      if (!res.ok) {
        setErrorMessage(data.error || '開始できませんでした');
        return;
      }

      sessionStorage.setItem('monthly_challenge_season', String(data.monthSeed));
      router.push(data.status === 'finished' ? '/challenge/monthly/result' : '/challenge/monthly/play');
    } catch {
      setErrorMessage('サーバーエラーが発生しました。');
    } finally {
      setLoadingStart(false);
    }
  };

  const disabled = loadingMe || loadingStart || !me || statusError;

  return (
    <div className="min-h-screen bg-purple-50 flex flex-col items-center text-purple-900">
      <header className="w-full max-w-md px-4 pt-6 flex items-center justify-between">
        <h1 className="text-xl md:text-2xl font-extrabold tracking-widest">
          マンスリーチャレンジ
        </h1>
        <Link
          href="/challenge"
          className="border-2 border-purple-600 px-3 py-1 rounded-full text-sm font-bold text-purple-700 bg-white shadow-sm"
        >
          戻る
        </Link>
      </header>

      <main className="w-full max-w-md px-4 pb-10 mt-6 space-y-6">
        {/* ルール */}
        <section className="bg-white border border-purple-100 rounded-3xl p-4 shadow-sm">
          <h2 className="text-lg font-extrabold mb-2 text-purple-800">
            マンスリーチャレンジとは
          </h2>
          <ul className="list-disc list-inside text-sm space-y-1 text-slate-800">
            <li>月に1回だけ、全員共通の100問に挑戦できます。</li>
            <li>制限時間は45分です。</li>
            <li>前の問題に戻ることはできません。</li>
            <li>1問ずつの正誤判定は行われません。</li>
            <li>完了後に全100問の正誤判定が表示されます。</li>
            <li>正解数がランキングに反映されます。</li>
            <li>正解ごとに 50 ベリー獲得します。</li>
          </ul>
        </section>

        {/* ステータス */}
        <section className="bg-purple-100 border-2 border-purple-500 rounded-3xl p-4 shadow-sm">
          {alreadyPlayed ? (
            <p className="text-sm text-rose-700 font-bold">
              ● このシーズンのマンスリーチャレンジは既に挑戦済みです。
            </p>
          ) : inProgress ? (
            <p className="text-sm text-emerald-700 font-bold">● 挑戦を再開できます</p>
          ) : (
            <p className="text-sm text-emerald-700 font-bold">
              ● マンスリーチャレンジに挑戦できます
            </p>
          )}

          {errorMessage && (
            <p className="mt-2 text-xs text-red-600">{errorMessage}</p>
          )}

          <div className="mt-4">
            <button
              type="button"
              disabled={disabled}
              onClick={handleStart}
              className={`w-full py-3 rounded-full text-sm font-bold shadow ${
                disabled
                  ? 'bg-slate-300 text-slate-500'
                  : 'bg-purple-500 hover:bg-purple-600 text-white'
              }`}
            >
              {disabled
                ? '準備中...'
                : alreadyPlayed ? '結果を見る'
                  : inProgress ? '挑戦を再開する'
                    : 'マンスリーチャレンジを始める'}
            </button>
          </div>
        </section>

        {/* ランキング確認 */}
        <section className="bg-white border border-purple-100 rounded-3xl p-4 shadow-sm">
          <p className="text-sm text-slate-700 font-semibold mb-3">
            ランキングを確認
          </p>
          <Link
            href="/ranking?tab=monthly"
            className="inline-block w-full text-center py-2 px-4 rounded-full text-sm font-bold bg-purple-200 hover:bg-purple-300 text-purple-900 shadow"
          >
            マンスリーチャレンジランキング
          </Link>
        </section>
      </main>
    </div>
  );
}
