'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

export default function MonthlyChallengeHistoryPage() {
  const [seasons, setSeasons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedSeason, setSelectedSeason] = useState(null);
  const [selectedQuestions, setSelectedQuestions] = useState(null);
  const [ranking, setRanking] = useState(null);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    async function loadSeasons() {
      try {
        const res = await fetch('/api/monthly-challenge/questions', { cache: 'no-store' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'シーズン一覧を取得できませんでした。');
        setSeasons(data.seasons);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    loadSeasons();
  }, []);

  const handleSelectSeason = async (season) => {
    setSelectedSeason(season);
    setSelectedQuestions(null);
    setRanking(null);
    setError('');
    setLoadingQuestions(true);

    try {
      const [questionsRes, rankingRes] = await Promise.all([
        fetch(`/api/monthly-challenge/questions?month_seed=${season.seed}`, { cache: 'no-store' }),
        fetch(`/api/monthly-challenge/ranking?month_seed=${season.seed}`, { cache: 'no-store' }),
      ]);
      const [questionsData, rankingData] = await Promise.all([questionsRes.json(), rankingRes.json()]);
      if (!questionsRes.ok) throw new Error(questionsData.error || '問題を取得できませんでした。');
      if (!rankingRes.ok) throw new Error(rankingData.error || 'ランキングを取得できませんでした。');
      setSelectedQuestions(questionsData.questions);
      setRanking(rankingData.ranking);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingQuestions(false);
    }
  };

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', padding: '24px', background: '#f3f4f6' }}>
        <div
          style={{
            maxWidth: '800px',
            margin: '0 auto',
            background: '#fff',
            padding: '24px',
            borderRadius: '12px',
          }}
        >
          読み込み中...
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', padding: '24px', background: '#f3f4f6' }}>
      <div
        style={{
          maxWidth: '1000px',
          margin: '0 auto',
          background: '#fff',
          padding: '24px',
          borderRadius: '12px',
          boxShadow: '0 4px 10px rgba(0,0,0,0.08)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
          <h1 style={{ fontSize: '24px', fontWeight: 700, color: '#111827' }}>
            マンスリーチャレンジ履歴
          </h1>
          <Link
            href="/ranking"
            style={{
              padding: '8px 16px',
              borderRadius: '9999px',
              background: '#111827',
              color: '#fff',
              textDecoration: 'none',
              fontSize: '14px',
              fontWeight: 600,
            }}
          >
            ランキングに戻る
          </Link>
        </div>

        {error && <p role="alert" style={{ color: '#b91c1c', marginBottom: '16px' }}>{error}</p>}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '300px 1fr',
            gap: '24px',
          }}
        >
          {/* Season List */}
          <div>
            <h2 style={{ fontSize: '16px', fontWeight: 600, marginBottom: '12px' }}>
              シーズン一覧
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {seasons.length === 0 && !error ? (
                <p style={{ color: '#6b7280', fontSize: '14px' }}>
                  過去シーズンはまだありません
                </p>
              ) : (
                seasons.map((season) => (
                  <button
                    key={season.seed}
                    onClick={() => handleSelectSeason(season)}
                    disabled={loadingQuestions}
                    style={{
                      padding: '12px 16px',
                      borderRadius: '8px',
                      border: '1px solid #e5e7eb',
                      background:
                        selectedSeason?.seed === season.seed
                          ? '#a855f7'
                          : '#f3f4f6',
                      color:
                        selectedSeason?.seed === season.seed
                          ? '#fff'
                          : '#111827',
                      cursor: 'pointer',
                      fontSize: '14px',
                      fontWeight: 600,
                      textAlign: 'left',
                      transition: 'all 0.2s',
                    }}
                  >
                    {season.label}
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Questions */}
          <div>
            {selectedSeason && loadingQuestions && (
              <p style={{ color: '#6b7280', fontSize: '14px' }}>
                問題を読み込み中...
              </p>
            )}

            {selectedSeason && selectedQuestions && (
              <div>
                <h2 style={{ fontSize: '16px', fontWeight: 600, marginBottom: '12px' }}>
                  {selectedSeason.label} ランキング
                </h2>
                {ranking?.length ? (
                  <ol style={{ marginBottom: '24px' }}>
                    {ranking.map((user) => (
                      <li key={user.user_id}>
                        {user.rank}位 {user.display_name || user.username || '名無し'}：{user.best_correct} / 100
                      </li>
                    ))}
                  </ol>
                ) : <p style={{ marginBottom: '24px' }}>ランキングデータなし</p>}
                <h2 style={{ fontSize: '16px', fontWeight: 600, marginBottom: '16px' }}>
                  {selectedSeason.label} の出題100問
                </h2>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(10, 1fr)',
                    gap: '8px',
                    marginBottom: '24px',
                  }}
                >
                  {selectedQuestions.map((q, idx) => (
                    <div
                      key={idx}
                      style={{
                        aspectRatio: '1',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: '#a855f7',
                        color: '#fff',
                        fontWeight: 600,
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    >
                      {idx + 1}
                    </div>
                  ))}
                </div>

                <div
                  style={{
                    maxHeight: '600px',
                    overflowY: 'auto',
                    border: '1px solid #e5e7eb',
                    borderRadius: '8px',
                    padding: '16px',
                  }}
                >
                  {selectedQuestions.map((q, idx) => (
                    <div
                      key={idx}
                      style={{
                        marginBottom: '20px',
                        paddingBottom: '16px',
                        borderBottom:
                          idx < selectedQuestions.length - 1
                            ? '1px solid #e5e7eb'
                            : 'none',
                      }}
                    >
                      <h3
                        style={{
                          fontSize: '14px',
                          fontWeight: 600,
                          marginBottom: '8px',
                          color: '#111827',
                        }}
                      >
                        {idx + 1}. {q.question}
                      </h3>

                      {q.options && q.options.length > 0 && (
                        <div style={{ marginBottom: '8px' }}>
                          {q.options.map((option, optIdx) => (
                            <div
                              key={optIdx}
                              style={{
                                fontSize: '13px',
                                color: '#6b7280',
                                marginLeft: '16px',
                                marginBottom: '4px',
                              }}
                            >
                              • {option}
                            </div>
                          ))}
                        </div>
                      )}

                      <div
                        style={{
                          fontSize: '13px',
                          color: '#059669',
                          fontWeight: 600,
                          marginLeft: '16px',
                        }}
                      >
                        正解: {q.correct}
                      </div>

                      {q.altAnswers && q.altAnswers.length > 0 && (
                        <div
                          style={{
                            fontSize: '12px',
                            color: '#6b7280',
                            marginLeft: '16px',
                            marginTop: '4px',
                          }}
                        >
                          別解: {q.altAnswers.join(', ')}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {!selectedSeason && seasons.length > 0 && (
              <p style={{ color: '#6b7280', fontSize: '14px' }}>
                左からシーズンを選択して、出題問題を確認してください
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
