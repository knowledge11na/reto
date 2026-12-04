// file: app/ranking/page.js
'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

const pageStyle = {
  minHeight: '100vh',
  backgroundColor: '#f3f4f6',
  display: 'flex',
  justifyContent: 'center',
  alignItems: 'flex-start',
  padding: '24px',
};

const cardStyle = {
  width: '100%',
  maxWidth: '800px',
  backgroundColor: '#ffffff',
  borderRadius: '12px',
  boxShadow: '0 4px 10px rgba(0,0,0,0.08)',
  padding: '16px 20px 24px',
  color: '#111827',
};

/* ▼ border と borderColor の Warning 対策 */
const tabContainerStyle = {
  display: 'flex',
  gap: '8px',
  marginTop: '8px',
  marginBottom: '16px',
};

const baseTab = {
  flex: 1,
  padding: '8px 0',
  borderRadius: '9999px',
  borderWidth: '1px',
  borderStyle: 'solid',
  cursor: 'pointer',
  fontSize: '14px',
  fontWeight: 600,
};

const tabStyle = {
  ...baseTab,
  backgroundColor: '#e5e7eb',
  color: '#111827',
  borderColor: '#d1d5db',
};

const activeTabStyle = {
  ...baseTab,
  backgroundColor: '#111827',
  color: '#ffffff',
  borderColor: '#111827',
};

const tableStyle = {
  width: '100%',
  borderCollapse: 'collapse',
  marginTop: '8px',
  fontSize: '14px',
};

const thStyle = {
  textAlign: 'left',
  padding: '6px 4px',
  borderBottom: '1px solid #e5e7eb',
  fontSize: '12px',
  color: '#6b7280',
};

const tdStyle = {
  padding: '6px 4px',
  borderBottom: '1px solid #f3f4f6',
};

const tdRight = {
  ...tdStyle,
  textAlign: 'right',
};

const homeButtonStyle = {
  display: 'inline-block',
  marginTop: '20px',
  padding: '8px 16px',
  borderRadius: '9999px',
  backgroundColor: '#111827',
  color: '#ffffff',
  fontSize: '14px',
  textDecoration: 'none',
};

export default function RankingPage() {
  const [data, setData] = useState(null);
  const [monthlyData, setMonthlyData] = useState(null);
  const [monthlyError, setMonthlyError] = useState('');
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('rate');

  useEffect(() => {
    // URLパラメータから初期タブを決定
    const params = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
    const tabParam = params.get('tab');
    if (tabParam && ['rate', 'challenge', 'monthly'].includes(tabParam)) {
      setActiveTab(tabParam);
    }

    async function load() {
      try {
        const res = await fetch('/api/ranking', { cache: 'no-store' });
        const json = await res.json();
        setData(json);

        // Load monthly challenge ranking
        const monthlyRes = await fetch(
          '/api/monthly-challenge/ranking',
          { cache: 'no-store' }
        );
        const monthlyJson = await monthlyRes.json();
        if (!monthlyRes.ok) {
          setMonthlyError(monthlyJson.error || 'マンスリーランキングを取得できませんでした。');
          return;
        }
        setMonthlyData(monthlyJson);
      } catch (e) {
        console.error('ranking fetch error', e);
        setMonthlyError('マンスリーランキングを取得できませんでした。');
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  if (loading) {
    return (
      <div style={pageStyle}>
        <div style={cardStyle}>ランキングを読み込み中です...</div>
      </div>
    );
  }

  if (!data) {
    return (
      <div style={pageStyle}>
        <div style={cardStyle}>
          <p>ランキング情報を取得できませんでした。</p>
          <Link href="/" style={homeButtonStyle}>
            ホームに戻る
          </Link>
        </div>
      </div>
    );
  }

  const rateRanking = data.rateRanking ?? [];
  const challengeRanking = data.challengeRanking ?? [];
  const monthlyRanking = monthlyData?.ranking ?? [];

  return (
    <div style={pageStyle}>
      <div style={cardStyle}>
        <h1 style={{ fontSize: '20px', fontWeight: 700, marginBottom: '4px' }}>
          ランキング
        </h1>

        <p style={{ fontSize: '12px', color: '#6b7280' }}>
          現在のシーズン: {activeTab === 'monthly' ? monthlyData?.season_label ?? '取得できませんでした' : data.seasonLabel}
        </p>

        <div style={tabContainerStyle}>
          <button
            type="button"
            style={activeTab === 'rate' ? activeTabStyle : tabStyle}
            onClick={() => setActiveTab('rate')}
          >
            レート戦
          </button>

          <button
            type="button"
            style={activeTab === 'challenge' ? activeTabStyle : tabStyle}
            onClick={() => setActiveTab('challenge')}
          >
            チャレンジモード
          </button>

          <button
            type="button"
            style={activeTab === 'monthly' ? activeTabStyle : tabStyle}
            onClick={() => setActiveTab('monthly')}
          >
            マンスリー
          </button>
        </div>

        {/* ▼ レート戦タブ */}
        {activeTab === 'rate' && (
          <div>
            <h2
              style={{
                fontSize: '16px',
                fontWeight: 600,
                marginBottom: '4px',
              }}
            >
              レート戦 TOP10
            </h2>

            <table style={tableStyle}>
              <thead>
                <tr>
                  <th style={thStyle}>順位</th>
                  <th style={thStyle}>名前</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>レート</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>勝ち</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>負け</th>
                </tr>
              </thead>

              <tbody>
                {rateRanking.length === 0 && (
                  <tr>
                    <td style={tdStyle} colSpan={5}>
                      データなし
                    </td>
                  </tr>
                )}

                {rateRanking.map((u) => {
                  const name =
                    (u.display_name && u.display_name.trim().length > 0
                      ? u.display_name
                      : u.username) || '名無し';

                  return (
                    <tr key={u.user_id}>
                      <td style={tdStyle}>{u.rank}</td>
                      <td style={tdStyle}>{name}</td>
                      <td style={tdRight}>{u.rating}</td>
                      <td style={tdRight}>{u.wins}</td>
                      <td style={tdRight}>{u.losses}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* ▼ チャレンジモード */}
        {activeTab === 'challenge' && (
          <div>
            <h2
              style={{
                fontSize: '16px',
                fontWeight: 600,
                marginBottom: '4px',
              }}
            >
              チャレンジモード TOP10
            </h2>

            <table style={tableStyle}>
              <thead>
                <tr>
                  <th style={thStyle}>順位</th>
                  <th style={thStyle}>名前</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>正解数</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>ミス</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>レート</th>
                </tr>
              </thead>

              <tbody>
                {challengeRanking.length === 0 && (
                  <tr>
                    <td style={tdStyle} colSpan={5}>
                      データなし
                    </td>
                  </tr>
                )}

                {challengeRanking.map((u) => {
                  const name =
                    (u.display_name && u.display_name.trim().length > 0
                      ? u.display_name
                      : u.username) || '名無し';
                  return (
                    <tr key={u.user_id}>
                      <td style={tdStyle}>{u.rank}</td>
                      <td style={tdStyle}>{name}</td>
                      <td style={tdRight}>{u.best_correct}</td>
                      <td style={tdRight}>{u.best_miss}</td>
                      <td style={tdRight}>{u.rating ?? '-'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* ▼ マンスリーチャレンジ */}
        {activeTab === 'monthly' && (
          <div>
            <h2
              style={{
                fontSize: '16px',
                fontWeight: 600,
                marginBottom: '4px',
              }}
            >
              マンスリーチャレンジ TOP10
            </h2>

            {monthlyData?.season_label && (
              <p style={{ fontSize: '12px', color: '#6b7280', marginBottom: '12px' }}>
                シーズン: {monthlyData.season_label}
              </p>
            )}

            <table style={tableStyle}>
              <thead>
                <tr>
                  <th style={thStyle}>順位</th>
                  <th style={thStyle}>名前</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>正解数</th>
                </tr>
              </thead>

              <tbody>
                {monthlyError && (
                  <tr><td style={tdStyle} colSpan={3}>{monthlyError}</td></tr>
                )}
                {!monthlyError && monthlyRanking.length === 0 && (
                  <tr>
                    <td style={tdStyle} colSpan={3}>
                      このシーズンの挑戦者がまだいません
                    </td>
                  </tr>
                )}

                {monthlyRanking.map((u) => {
                  const name =
                    (u.display_name && u.display_name.trim().length > 0
                      ? u.display_name
                      : u.username) || '名無し';
                  return (
                    <tr key={u.user_id}>
                      <td style={tdStyle}>{u.rank}</td>
                      <td style={tdStyle}>{name}</td>
                      <td style={tdRight}>{u.best_correct} / 100</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Link to view past seasons */}
            <Link
              href="/ranking/history"
              style={{
                display: 'inline-block',
                marginTop: '12px',
                padding: '8px 16px',
                borderRadius: '9999px',
                backgroundColor: '#a855f7',
                color: '#ffffff',
                fontSize: '14px',
                textDecoration: 'none',
              }}
            >
              過去シーズンを見る
            </Link>
          </div>
        )}

        {/* 過去シーズンボタン */}
        {activeTab !== 'monthly' && <Link
          href="/ranking/history"
          style={{
            display: 'inline-block',
            marginTop: '12px',
            padding: '8px 16px',
            borderRadius: '9999px',
            backgroundColor: '#2563eb',
            color: '#ffffff',
            fontSize: '14px',
            textDecoration: 'none',
          }}
        >
          過去シーズンを見る
        </Link>}

        <br />

        <Link href="/" style={homeButtonStyle}>
          ホームに戻る
        </Link>
      </div>
    </div>
  );
}
