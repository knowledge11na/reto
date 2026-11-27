'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  DndContext, PointerSensor, closestCenter, useDraggable, useDroppable, useSensor, useSensors,
} from '@dnd-kit/core';
import { gradeSorting, isCorrectAnswer, selectQuestions } from '@/lib/beforeStudy';

function SortCard({ card, selected, result, onSelect }) {
  const { attributes, listeners, setNodeRef, transform } = useDraggable({
    id: `card-${card.id}`,
    disabled: result !== null,
  });
  const style = transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`, zIndex: 10 } : undefined;
  const color = result === true ? 'bg-blue-600' : result === false ? 'bg-red-600' : selected ? 'bg-amber-600' : 'bg-emerald-600';

  return (
    <button
      ref={setNodeRef}
      style={style}
      type="button"
      {...listeners}
      {...attributes}
      onClick={() => onSelect(card.id)}
      className={`${color} relative rounded-lg px-3 py-2 text-left text-sm font-bold text-white touch-none`}
    >
      {card.event}
      {result === false && <span className="block text-xs mt-1">正解：{card.yearsAgo}年前</span>}
    </button>
  );
}

function SortSlot({ value, children, onPlace, canPlace }) {
  const { setNodeRef, isOver } = useDroppable({ id: `year-${value}` });
  return (
    <div className="flex gap-2 items-stretch">
      <button
        type="button"
        onClick={() => onPlace(value)}
        disabled={!canPlace}
        className="w-24 shrink-0 rounded-xl bg-emerald-700 px-2 py-3 text-white font-bold disabled:opacity-70"
      >
        {value}年前
      </button>
      <div ref={setNodeRef} className={`min-h-20 flex-1 rounded-xl border-2 border-dashed p-2 flex flex-wrap content-start gap-2 ${isOver ? 'border-emerald-500 bg-emerald-100' : 'border-gray-300 bg-gray-50'}`}>
        {children}
      </div>
    </div>
  );
}

export default function BeforeStudyPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const [count, setCount] = useState('');
  const [random, setRandom] = useState(true);
  const [screen, setScreen] = useState('settings');
  const [questions, setQuestions] = useState([]);
  const [index, setIndex] = useState(0);
  const [input, setInput] = useState('');
  const [answer, setAnswer] = useState(null);
  const [answers, setAnswers] = useState([]);
  const [placements, setPlacements] = useState({});
  const [selectedCard, setSelectedCard] = useState(null);
  const [sortResult, setSortResult] = useState(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/solo/before', { signal: controller.signal, cache: 'no-store' });
        const data = await response.json();
        if (!response.ok || !data.ok) throw new Error(data.message || 'データの読み込みに失敗しました。');
        if (!Array.isArray(data.list) || data.list.length === 0) throw new Error('有効な出来事がありません。');
        setItems(data.list);
        setMin(String(Math.min(...data.list.map((item) => item.yearsAgo))));
        setMax(String(Math.max(...data.list.map((item) => item.yearsAgo))));
      } catch (e) {
        if (e.name !== 'AbortError') setError(e.message || 'データの読み込みに失敗しました。');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    load();
    return () => controller.abort();
  }, []);

  const validRange = min.trim() !== '' && max.trim() !== '' &&
    Number.isFinite(Number(min)) && Number.isFinite(Number(max)) && Number(min) <= Number(max);
  const available = validRange
    ? items.filter((item) => item.yearsAgo >= Number(min) && item.yearsAgo <= Number(max)).length
    : 0;
  const validCount = count === '' || (Number.isSafeInteger(Number(count)) && Number(count) > 0);

  function start(mode) {
    if (!validRange) {
      setError('学習範囲の数値を入力し、開始を終了以下にしてください。');
      return;
    }
    if (!validCount) {
      setError('問題数は1以上の整数を入力するか、空欄で全てを選んでください。');
      return;
    }
    if (!available) {
      setError('この範囲に問題がありません。');
      return;
    }
    const selected = selectQuestions(items, Number(min), Number(max), count === '' ? available : Number(count), random);
    setQuestions(selected);
    setIndex(0);
    setInput('');
    setAnswer(null);
    setAnswers([]);
    setPlacements({});
    setSelectedCard(null);
    setSortResult(null);
    setError('');
    setScreen(mode);
  }

  function submitAnswer(event) {
    event.preventDefault();
    if (answer !== null) return;
    if (input.trim() === '' || !Number.isFinite(Number(input))) {
      setError('何年前か数字で入力してください。');
      return;
    }
    const correct = isCorrectAnswer(input, questions[index].yearsAgo);
    setAnswer(correct);
    setAnswers((previous) => [...previous, { ...questions[index], input: input.trim(), correct }]);
    setError('');
  }

  function nextQuestion() {
    if (index + 1 === questions.length) {
      setScreen('result');
    } else {
      setIndex(index + 1);
      setInput('');
      setAnswer(null);
    }
  }

  function reviewWrong() {
    setQuestions(answers.filter((item) => !item.correct));
    setAnswers([]);
    setIndex(0);
    setInput('');
    setAnswer(null);
    setError('');
    setScreen('quiz');
  }

  function placeCard(cardId, value) {
    if (sortResult !== null || !questions.some((card) => card.id === cardId)) return;
    setPlacements((previous) => ({ ...previous, [cardId]: String(value) }));
    setSelectedCard(null);
  }

  function handleDragEnd({ active, over }) {
    if (!over || !String(over.id).startsWith('year-')) return;
    const cardId = Number(String(active.id).replace('card-', ''));
    placeCard(cardId, String(over.id).slice(5));
  }

  const current = questions[index];
  const wrong = answers.filter((item) => !item.correct);
  const values = [...new Set(questions.map((item) => item.yearsAgo))].sort((a, b) => a - b);

  return (
    <main className="min-h-screen bg-emerald-50 text-emerald-950">
      <div className={`${screen === 'sort' ? 'max-w-5xl' : 'max-w-xl'} mx-auto px-4 py-6`}>
        <header className="flex justify-between items-center gap-3 mb-6">
          <h1 className="text-2xl font-extrabold">📘 何年前</h1>
          {screen === 'settings' ? (
            <Link href="/study" className="text-sm underline">学習メニューへ</Link>
          ) : (
            <button type="button" onClick={() => { setError(''); setScreen('settings'); }} className="text-sm underline">設定に戻る</button>
          )}
        </header>

        {loading && <p>読み込み中...</p>}
        {error && <p role="alert" className="mb-4 rounded-xl bg-red-100 p-3 text-red-800 whitespace-pre-wrap">{error}</p>}

        {!loading && items.length === 0 && <p>データを確認してページを再読み込みしてください。</p>}

        {!loading && items.length > 0 && screen === 'settings' && (
          <div className="space-y-4">
            <section className="rounded-2xl bg-white p-5 shadow">
              <h2 className="font-bold mb-3">学習範囲</h2>
              <div className="flex items-center gap-2">
                <label className="flex-1 text-sm">開始（年前）
                  <input type="number" step="any" value={min} onChange={(e) => setMin(e.target.value)} className="block w-full border rounded-lg p-2" />
                </label>
                <span className="mt-5">～</span>
                <label className="flex-1 text-sm">終了（年前）
                  <input type="number" step="any" value={max} onChange={(e) => setMax(e.target.value)} className="block w-full border rounded-lg p-2" />
                </label>
              </div>
              <button type="button" onClick={() => {
                setMin(String(Math.min(...items.map((item) => item.yearsAgo))));
                setMax(String(Math.max(...items.map((item) => item.yearsAgo))));
              }} className="mt-3 rounded-lg bg-purple-100 px-3 py-2 text-sm">全て</button>
              <p className="mt-3 text-sm text-gray-600">対象：{available}問</p>
            </section>
            <section className="rounded-2xl bg-white p-5 shadow">
              <label className="block font-bold" htmlFor="question-count">問題数</label>
              <input id="question-count" type="number" min="1" step="1" value={count} onChange={(e) => setCount(e.target.value)} placeholder="空欄なら全て" className="mt-2 w-full border rounded-lg p-2" />
              <p className="mt-2 text-sm text-gray-600">対象数を超えた場合は対象の全問を出題します。</p>
            </section>
            <fieldset className="rounded-2xl bg-white p-5 shadow">
              <legend className="font-bold px-1">出題順</legend>
              <label className="block mb-2"><input type="radio" name="order" checked={random} onChange={() => setRandom(true)} /> ランダム</label>
              <label><input type="radio" name="order" checked={!random} onChange={() => setRandom(false)} /> Excelの順番</label>
            </fieldset>
            <button type="button" onClick={() => start('quiz')} className="w-full rounded-2xl bg-emerald-600 py-4 text-white font-bold text-lg">学習開始</button>
            <button type="button" onClick={() => start('sort')} className="w-full rounded-2xl bg-teal-700 py-4 text-white font-bold text-lg">仕分けゲーム</button>
          </div>
        )}

        {screen === 'quiz' && current && (
          <>
            <p className="mb-3">{index + 1} / {questions.length}問</p>
            <div className="rounded-3xl bg-white p-6 shadow">
              <p className="text-sm text-gray-600">この出来事は何年前？</p>
              <h2 className="text-2xl font-extrabold my-6">{current.event}</h2>
              <form onSubmit={submitAnswer}>
                <label htmlFor="answer" className="font-bold">回答（数字）</label>
                <div className="flex items-center gap-2 mt-2">
                  <input id="answer" type="number" step="any" value={input} onChange={(e) => setInput(e.target.value)} disabled={answer !== null} className="w-full border rounded-xl p-3" />
                  <span className="shrink-0">年前</span>
                </div>
                {answer === null && <button type="submit" className="mt-6 w-full rounded-xl bg-emerald-600 p-3 text-white font-bold">回答</button>}
              </form>
              {answer !== null && (
                <div aria-live="polite" className="mt-6 border-t pt-5">
                  <p className="text-xl font-bold">{answer ? '🟢 正解！' : '🔴 不正解'}</p>
                  <p className="mt-2">正解：{current.yearsAgo}年前</p>
                  <button type="button" onClick={nextQuestion} className="mt-5 w-full rounded-xl bg-sky-600 p-3 text-white font-bold">{index + 1 === questions.length ? '結果を見る' : '次へ'}</button>
                </div>
              )}
            </div>
          </>
        )}

        {screen === 'result' && (
          <section className="rounded-3xl bg-white p-6 shadow">
            <h2 className="text-2xl font-bold">学習結果</h2>
            <p className="text-xl mt-4">正解 {answers.length - wrong.length} / {answers.length}問</p>
            {wrong.length > 0 && (
              <>
                <h3 className="font-bold mt-5">間違えた問題</h3>
                <ul className="mt-2 space-y-2">
                  {wrong.map((item) => <li key={item.id} className="border-b pb-2">{item.event}<br /><span className="text-sm">回答：{item.input}年前 / 正解：{item.yearsAgo}年前</span></li>)}
                </ul>
                <button type="button" onClick={reviewWrong} className="mt-5 w-full rounded-xl bg-amber-600 p-3 text-white font-bold">間違えた問題だけ復習（{wrong.length}問）</button>
              </>
            )}
            <button type="button" onClick={() => setScreen('settings')} className="mt-4 w-full rounded-xl bg-emerald-600 p-3 text-white font-bold">設定に戻る</button>
          </section>
        )}

        {screen === 'sort' && (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <section className="rounded-3xl bg-white p-4 sm:p-6 shadow">
              <h2 className="text-2xl font-bold">仕分けゲーム</h2>
              <p className="mt-2 mb-4 text-sm text-gray-600">カードを年数の枠にドラッグ、またはカードを選んで年数を押してください。</p>
              <div className="space-y-2">
                {values.map((value) => (
                  <SortSlot key={value} value={value} canPlace={selectedCard !== null && sortResult === null} onPlace={(year) => placeCard(selectedCard, year)}>
                    {questions.filter((card) => placements[card.id] === String(value)).map((card) => (
                      <SortCard key={card.id} card={card} selected={selectedCard === card.id} result={sortResult === null ? null : sortResult.find((item) => item.id === card.id).correct} onSelect={setSelectedCard} />
                    ))}
                  </SortSlot>
                ))}
              </div>
              <h3 className="font-bold mt-6">カード一覧（残り{questions.length - Object.keys(placements).length}問）</h3>
              <div className="flex flex-wrap gap-2 mt-3">
                {questions.filter((card) => placements[card.id] === undefined).map((card) => (
                  <SortCard key={card.id} card={card} selected={selectedCard === card.id} result={null} onSelect={setSelectedCard} />
                ))}
              </div>
              {sortResult === null ? (
                <button type="button" disabled={Object.keys(placements).length !== questions.length} onClick={() => setSortResult(gradeSorting(questions, placements))} className="mt-6 w-full rounded-xl bg-emerald-600 p-3 text-white font-bold disabled:opacity-50">全て仕分けて採点</button>
              ) : (
                <div aria-live="polite" className="mt-6">
                  <p className="text-xl font-bold">結果：{sortResult.filter((item) => item.correct).length} / {sortResult.length}問</p>
                  <p className="text-sm mt-2">青：正解　赤：不正解（正解を表示）</p>
                  <button type="button" onClick={() => { setPlacements({}); setSelectedCard(null); setSortResult(null); }} className="mt-4 w-full rounded-xl bg-teal-700 p-3 text-white font-bold">同じ問題でもう一度</button>
                </div>
              )}
            </section>
          </DndContext>
        )}
      </div>
    </main>
  );
}
