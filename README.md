This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## 学習：何年前

学習メニューの「何年前」では、`data/before.xlsx` の先頭シートのA列（出来事）とB列（何年前の数値）を使用します。範囲・問題数・順番を選んで数字で回答し、終了後にその回の不正解だけを復習できます。仕分けゲームでは同じ設定で出来事を年数ごとに分類できます。

## TCG

デッキ編集では、どのデッキから編集しても「拡張パック第1弾」のカードを追加できます。
「セイウチの学校」は30枚の初期デッキです。エーギルとブレイドはそのデッキの編集時に追加できます。MMAカードはデッキに入れられず、カードの効果で場に出します。カード説明内のMMA名や「変身する」をタップすると対応するカードを確認できます。
「シャンディア」は30枚の初期デッキで、ワラシ・ヨツバネ・マユシカを編集時に追加できます。ヴァースはデッキに入らず、効果で手札や場に加えられます。手札からはコスト1で出せ、破壊されるとトラッシュに置かず除外されます。
タグクイズは承認済み投稿問題から指定タグに一致する問題を出題し、記述・選択・複数選択・並び替えに対応します。各問題の制限時間は40秒です。問題がない場合や取得に失敗した場合は対戦ログに表示されます。
ベンサムの攻撃時効果はターンに1回発動し、相手の攻撃時効果またはターンに1回の起動効果を自分の効果として使用します。コピーした効果のクイズも出題され、ダウンの発動コストは不要です。変身する起動効果はコピーできません。

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
