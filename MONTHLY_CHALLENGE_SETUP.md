# マンスリーチャレンジ

PostgreSQL に `prisma/migrations/001_add_monthly_challenge_tables.sql` と
`prisma/migrations/002_add_monthly_challenge_seasons.sql` を順番に適用する。
Prisma の SQLite スキーマへの `db:push` では PostgreSQL のテーブルは作成されない。

2026年12月を S1 とする。各シーズンの最初の挑戦時に100問を保存し、
全員がその保存済み問題を解く。過去の保存済み問題はランキングのシーズン画面で確認できる。

ログイン中のユーザーを既存の `nb_username` クッキーから取得する。
開始後の進捗、回答、45分の制限時間、採点および報酬付与はサーバー側で管理する。
中断した場合は開始ページから再開できる。制限時間を過ぎた場合は未回答を不正解として終了する。

`/api/monthly-challenge/start` は挑戦を開始または再開し、
`/api/monthly-challenge/state` は現在の問題または終了後の結果を返す。
`/api/monthly-challenge/answer` は現在の問題の回答を保存する。
正解と別解は挑戦終了後の結果にのみ含める。

この認証方式はアプリ既存のクッキーに依存している。署名付きセッションなどを
導入するまでは、本人確認を厳密に保証できない。
