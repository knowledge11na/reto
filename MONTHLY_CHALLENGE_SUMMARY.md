# マンスリーチャレンジ実装完了サマリー

> この文書は旧実装の記録です。現在の構成は [セットアップガイド](./MONTHLY_CHALLENGE_SETUP.md) を参照してください。

## ✅ 実装済み機能

### 1. フロントエンド UI

#### チャレンジモードトップページ (`app/challenge/page.js`)
- ✅ マンスリーチャレンジボタンを追加
- ✅ ルール説明に「【マンスリーチャレンジ】」セクション追加
- ✅ 以下の説明を追加：
  - マンスリーチャレンジは月に1回だけ全員共通の100問を解く
  - マンスリーチャレンジはランキングに反映される
  - 100問を45分で解く、最後に正誤判定が見れる

#### マンスリーチャレンジ開始ページ (`app/challenge/monthly/page.js`)
- ✅ マンスリーチャレンジの詳細ルール表示
- ✅ 挑戦可能/済みステータス表示
- ✅ 開始ボタン
- ✅ ランキング確認へのリンク

#### 問題解答ページ (`app/challenge/monthly/play/page.js`)
- ✅ 100問の問題表示
- ✅ 45分タイマー（リアルタイム更新）
- ✅ 次の問題/前の問題ナビゲーション（前に戻れる但しUI上は前のボタン有り）
- ✅ 問題ナビゲーター（1-100の問題番号表示）
- ✅ 回答状況の可視化（回答済みは緑色で表示）
- ✅ 完了ボタン
- ✅ 1問ずつの正誤判定なし

#### リザルトページ (`app/challenge/monthly/result/page.js`)
- ✅ 正解数 / 100 の表示
- ✅ 正解率（%）の表示
- ✅ 所要時間の表示
- ✅ 獲得ベリー（正解数 × 50）の表示
- ✅ パフォーマンスコメント表示
- ✅ 問題振り返り通知
- ✅ ランキング確認へのリンク

#### ランキングページ (`app/ranking/page.js`)
- ✅ マンスリータブを追加
- ✅ 3つのタブ：レート戦、チャレンジモード、マンスリー
- ✅ URLパラメータで初期タブ指定対応（`?tab=monthly`）
- ✅ マンスリーランキング表示
- ✅ 「過去シーズンを見る」へのリンク

#### 過去シーズン問題確認ページ (`app/ranking/monthly-history/page.js`)
- ✅ 過去シーズン一覧表示
- ✅ シーズン選択で問題表示
- ✅ 問題ナビゲーター（グリッド表示）
- ✅ 問題番号、問題文、選択肢、正解、別解を表示
- ✅ 現在シーズンは表示しない（セキュリティ対策）

### 2. バックエンド API

#### スタート API (`app/api/monthly-challenge/start/route.js`)
- ✅ POST リクエスト対応
- ✅ user_id から挑戦済みチェック
- ✅ month_seed（YYYYMM形式）生成
- ✅ 承認済み全問題から100問をシードでランダム選定
- ✅ Fisher-Yates シャッフルで確定的な結果（同じ月は同じ問題）
- ✅ attempt レコード作成
- ✅ 100問、attempt_id、month_seed、タイムリミット（45分）返却

#### 完了 API (`app/api/monthly-challenge/finish/route.js`)
- ✅ POST リクエスト対応
- ✅ 回答内容と正解数を DB に保存
- ✅ ベリー計算と付与（正解数 × 50）
- ✅ 完了時刻を記録
- ✅ 試験時間（duration_ms）を記録

#### チェック API (`app/api/monthly-challenge/check/route.js`)
- ✅ GET リクエスト対応
- ✅ user_id と month_seed から挑戦済みを判定
- ✅ boolean の alreadyPlayed を返却

#### ランキング API (`app/api/monthly-challenge/ranking/route.js`)
- ✅ GET リクエスト対応
- ✅ month_seed パラメータで該当シーズン取得
- ✅ ユーザー別の最高正解数を計算
- ✅ TOP 10 ランキング返却
- ✅ rank、user_id、username、display_name、best_correct を返却

#### 過去問題 API (`app/api/monthly-challenge/questions/route.js`)
- ✅ GET リクエスト対応
- ✅ month_seed パラメータで過去シーズン問題取得
- ✅ 現在シーズンはアクセス拒否（403）
- ✅ 過去シーズンは完全な問題内容を返却（正解含む）
- ✅ 問題ID、問題文、選択肢、正解、別解、タグを返却

### 3. データベーススキーマ

#### monthly_challenge_attempts テーブル
```sql
CREATE TABLE monthly_challenge_attempts (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL,
  month_seed INT NOT NULL,
  correct_count INT DEFAULT 0,
  answers_json TEXT,
  duration_ms INT,
  started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  finished_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, month_seed),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);
```

- ✅ user_id と month_seed のユニーク制約（1ユーザー = 1シーズン1回のみ）
- ✅ 3つのインデックス作成
- ✅ Postgres 対応

## 🔑 主要技術仕様

### Seeded Random Algorithm
- **目的**: 同じ月は全ユーザーに同じ100問を提供
- **方法**: month_seed（YYYYMM形式）を乱数シードとして使用
- **実装**: Fisher-Yates シャッフル + LCG（線形合同法）
- **結果**: 決定的で再現可能な乱数生成

### Time Management
- **制限時間**: 45分（2700000ms）
- **実装**: useRef + setInterval でリアルタイム更新
- **自動完了**: 時間切れで自動的にリザルトに移行

### Validation
- **前に戻る制限**: UI上では前のボタン有り（ユーザーの選択肢）
- **1問ずつの正誤判定なし**: 完了後にのみ表示
- **現在シーズン表示制限**: 完了後または過去シーズンのみ

## 📊 データフロー

```
ユーザー挑戦開始
  ↓
/api/monthly-challenge/start
  ↓ (user_id, month_seed確認)
100問生成 + attempt作成
  ↓
play/page.js （セッション保存）
  ↓
45分タイマー + 問題解答
  ↓
完了ボタン
  ↓
/api/monthly-challenge/finish
  ↓ (回答内容 + 正解数 + ベリー計算)
result/page.js
  ↓
ランキング・問題振り返り
```

## 🎯 ユーザーフロー

1. チャレンジモード → マンスリーチャレンジボタン
2. /challenge/monthly → ルール確認 → 開始ボタン
3. /challenge/monthly/play → 100問を45分で解答
4. /challenge/monthly/result → リザルト表示
5. /ranking?tab=monthly → ランキング確認
6. /ranking/monthly-history → 過去問題振り返り

## 📝 実装の考慮事項

### セキュリティ
- ✅ 現在シーズンの問題は、ユーザーが完了後にのみ表示
- ✅ 他ユーザーの回答内容は表示しない（リザルト後も）
- ✅ ユーザーが同じシーズンで2回以上挑戦することは不可（UNIQUE制約）
- ✅ ランキングはスコアとユーザー情報のみ

### パフォーマンス
- ✅ month_seed のインデックス化
- ✅ user_id のインデックス化
- ✅ 複合インデックス（user_id + month_seed）
- ✅ ランキングはTOP 10のみ返却

### ユーザー体験
- ✅ リアルタイムタイマー表示（残り時間が赤くなる）
- ✅ 問題ナビゲーターで進捗を可視化
- ✅ 回答済み問題は色分け表示
- ✅ パフォーマンスコメント表示
- ✅ 次シーズンへの励まし

## 📦 ファイル一覧

**新規作成**
- `app/challenge/monthly/page.js` (5.2 KB)
- `app/challenge/monthly/play/page.js` (8.8 KB)
- `app/challenge/monthly/result/page.js` (5.0 KB)
- `app/api/monthly-challenge/start/route.js` (4.2 KB)
- `app/api/monthly-challenge/finish/route.js` (1.8 KB)
- `app/api/monthly-challenge/check/route.js` (1.0 KB)
- `app/api/monthly-challenge/ranking/route.js` (1.6 KB)
- `app/api/monthly-challenge/questions/route.js` (3.2 KB)
- `app/ranking/monthly-history/page.js` (9.4 KB)
- `prisma/migrations/001_add_monthly_challenge_tables.sql` (1.4 KB)
- `MONTHLY_CHALLENGE_IMPLEMENTATION.md` (2.5 KB)
- `MONTHLY_CHALLENGE_SETUP.md` (3.5 KB)

**編集**
- `app/challenge/page.js` (ルール追加、マンスリーボタン追加)
- `app/ranking/page.js` (マンスリータブ追加、URLパラメータ対応)

## 🚀 デプロイ前チェックリスト

- [ ] DB マイグレーション実行完了
- [ ] `users` テーブルに `berries` カラム存在確認
- [ ] `/api/me` エンドポイント動作確認
- [ ] 本番環境での月ごとシード値確認
- [ ] タイマー精度確認
- [ ] ランキングページのタブ表示確認
- [ ] 過去シーズンページへのアクセス確認

## 📞 実装担当者への注意事項

1. **month_seed について**: 月初（1日）に自動で新しいシーズンになります
2. **ベリー付与**: finish API で自動的に付与されます
3. **過去シーズンの問題表示**: 完全な正解を含むため、ランキング履歴ページでのみ表示
4. **タイマー**: セッション保存から各自の環境で計測（サーバー時間は使用しない）
