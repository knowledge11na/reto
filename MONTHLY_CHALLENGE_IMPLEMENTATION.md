# マンスリーチャレンジ実装概要

> この文書は旧実装の記録です。現在の構成は [セットアップガイド](./MONTHLY_CHALLENGE_SETUP.md) を参照してください。

## 概要
マンスリーチャレンジは、月に1回全員共通の100問に挑戦できるモード。全ユーザーが同じシード値で生成された100問を45分で解く。ランキングに反映される。

## ファイル構成

### フロントエンド
- `app/challenge/page.js` - チャレンジモードトップページ（マンスリーチャレンジボタン追加）
- `app/challenge/monthly/page.js` - マンスリーチャレンジ開始ページ
- `app/challenge/monthly/play/page.js` - 問題解答ページ（45分タイマー付き）
- `app/challenge/monthly/result/page.js` - リザルトページ
- `app/ranking/page.js` - ランキングページ（マンスリータブ追加）
- `app/ranking/monthly-history/page.js` - 過去シーズンの問題確認ページ

### バックエンド API
- `app/api/monthly-challenge/start/route.js` - マンスリーチャレンジ開始（100問生成）
- `app/api/monthly-challenge/finish/route.js` - 完了・リザルト送信
- `app/api/monthly-challenge/check/route.js` - 挑戦済みかチェック
- `app/api/monthly-challenge/ranking/route.js` - ランキング取得
- `app/api/monthly-challenge/questions/route.js` - 過去シーズン問題表示

### データベーススキーマ
```sql
monthly_challenge_attempts:
  id: SERIAL PRIMARY KEY
  user_id: INT (外部キー)
  month_seed: INT (YYYYMM形式)
  correct_count: INT
  answers_json: TEXT
  duration_ms: INT
  started_at: TIMESTAMP
  finished_at: TIMESTAMP
  created_at: TIMESTAMP
  updated_at: TIMESTAMP
  UNIQUE(user_id, month_seed)
```

## 主要な機能仕様

### 1. 100問の選定
- `generateSeededQuestions()` 関数を使用
- `month_seed` を乱数シードとして使用（同じ月は同じ100問が選ばれる）
- すべてのユーザーが同じ月は同じ100問を解く

### 2. チャレンジの流れ
1. ユーザーが「マンスリーチャレンジを開始」をクリック
2. `/api/monthly-challenge/start` で100問を生成
3. `sessionStorage` に保存
4. 問題解答ページで前に戻れない、1問ずつ正誤判定が出ない
5. 完了時に `/api/monthly-challenge/finish` にデータ送信
6. リザルトで正解数とベリー獲得を表示

### 3. ランキング
- マンスリーチャレンジタブから現在のシーズンのランキングを表示
- 「過去シーズンを見る」で過去シーズンの問題を確認可能
- 現在のシーズンの問題は挑戦完了後に確認可能

### 4. ベリー獲得
- 正解数 × 50 ベリーを獲得

## 技術仕様

### Seeded Random
Fisher-Yates シャッフルアルゴリズムでシード値を使用
```javascript
function generateSeededQuestions(allQuestions, monthSeed) {
  let seed = monthSeed;
  const random = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  // シャッフル処理...
}
```

### タイマー
- 制限時間：45分（2700000ミリ秒）
- `useRef` と `setInterval` でリアルタイム更新
- 時間切れで自動完了

### SessionStorage
```javascript
{
  questions: Array,
  attemptId: Number,
  monthSeed: Number,
  startedAt: Number,
  timeLimit: Number
}
```

## ドキュメント表示

チャレンジモードのルール説明に以下が追加されます：
- マンスリーチャレンジは月に1回だけ全員共通の100問を解く。
- マンスリーチャレンジはランキングにも反映される。
- マンスリーチャレンジは100問を45分で解き、1問ごとの正誤判定は行われず、最後に100問正誤判定が見れる。

## 注意事項

1. `month_seed` のフォーマット：YYYYMM（例：202412）
2. 現在のシーズンの問題は、挑戦完了後にのみ表示可能
3. 前のシーズンの問題は、ランキング履歴ページから表示可能
4. ユーザーが同じシーズンで2回挑戦することはできない（UNIQUE制約）
