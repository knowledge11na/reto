import Link from 'next/link';

const sections = [
  ['/world-trigger/closed-environment/units', '部隊編成', '11番隊の編成を確認し、指名情報の穴埋めクイズに挑戦'],
  ['/world-trigger/closed-environment/clothing', '服装', '服装画像を登録し、誰の服かを答えるクイズに挑戦'],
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
