import Link from 'next/link';

const links = [
  ['/world-trigger/quiz', 'クイズを解く', '投稿された画像問題・文章問題に挑戦'],
  ['/world-trigger/submit', 'ワ－トリ問題を投稿', '問題形式と回答形式を選んで登録'],
  ['/world-trigger/problems', '問題一覧管理', 'キーワードで検索、編集、削除'],
  ['/world-trigger/closed-environment', '閉鎖環境試験', '部隊編成と服装の確認・クイズ'],
  ['/world-trigger/characters', '登場人物', 'プロフィール、能力、関係性を登録・検索'],
];

export default function WorldTriggerPage() {
  return (
    <main className="min-h-screen bg-sky-50 p-4 text-slate-900">
      <div className="mx-auto max-w-md space-y-4">
        <header className="flex items-center justify-between">
          <h1 className="text-2xl font-extrabold">ワールドトリガー</h1>
          <Link href="/" className="underline">ホームへ</Link>
        </header>
        {links.map(([href, title, description]) => (
          <Link key={href} href={href} className="block rounded-2xl border-2 border-sky-300 bg-white p-4 shadow-sm hover:bg-sky-50">
            <h2 className="font-bold text-sky-900">{title}</h2>
            <p className="mt-1 text-sm text-slate-700">{description}</p>
          </Link>
        ))}
        <section className="rounded-2xl border-2 border-cyan-400 bg-cyan-50 p-4 shadow-sm">
          <h2 className="font-bold">登場人物モード</h2>
          <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
            <Link href="/world-trigger/characters?mode=new" className="underline">キャラクターを新規登録する</Link>
            <Link href="/world-trigger/characters?mode=edit" className="underline">キャラクター情報を編集する</Link>
            <Link href="/world-trigger/characters?mode=view" className="underline">キャラクター情報を見る</Link>
            <Link href="/world-trigger/characters?mode=quiz" className="underline">キャラクター情報クイズを解く</Link>
          </div>
        </section>
      </div>
    </main>
  );
}
