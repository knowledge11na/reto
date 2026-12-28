import Link from 'next/link';

const sections = [
  ['/world-trigger/closed-environment/units', '部隊編成', '11番隊の編成を確認し、指名情報の穴埋めクイズに挑戦'],
  ['/world-trigger/closed-environment/clothing', '服装', '服装画像を登録し、誰の服かを答えるクイズに挑戦'],
  ['/world-trigger/closed-environment/rankings', '順位表', '各日の暫定順位・最終順位を確認し、穴埋めクイズに挑戦'],
  ['/world-trigger/closed-environment/battle-simulation', '戦闘シミュレーション演習', '各演習の順位・勝敗数・ポイントを確認し、穴埋めクイズに挑戦'],
  ['/world-trigger/closed-environment/trion-soldiers', 'トリオン兵製作', '画像とユニット名・製作者を登録し、画像クイズに挑戦'],
];

export default function ClosedEnvironmentPage() {
  return (
    <main className="min-h-screen bg-sky-50 p-4 text-slate-900">
      <div className="mx-auto max-w-xl space-y-4">
        <header className="flex items-center justify-between">
          <h1 className="text-2xl font-extrabold">閉鎖環境試験</h1>
          <Link href="/world-trigger" className="underline">戻る</Link>
        </header>
        {sections.map(([href, title, description]) => (
          <Link key={href} href={href} className="block rounded-2xl border-2 border-sky-300 bg-white p-4 shadow-sm hover:bg-sky-50">
            <h2 className="text-lg font-bold text-sky-900">{title}</h2>
            <p className="mt-1 text-sm text-slate-700">{description}</p>
          </Link>
        ))}
      </div>
    </main>
  );
}
