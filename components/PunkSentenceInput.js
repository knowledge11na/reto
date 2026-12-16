'use client';

import { useRef } from 'react';

export default function PunkSentenceInput({ value, onChange, overflow }) {
  const composing = useRef(false);
  return (
    <div className="my-3">
      <label className="block font-bold">
        説明文をまとめて入力
        <textarea
          className="mt-1 block w-full rounded border border-slate-400 bg-white p-2 text-slate-900"
          rows={3}
          value={value}
          onCompositionStart={() => { composing.current = true; }}
          onCompositionEnd={(event) => {
            composing.current = false;
            onChange(event.currentTarget.value, true);
          }}
          onChange={(event) => onChange(event.target.value, !composing.current)}
          placeholder="文章を入力すると各マスに反映されます"
        />
      </label>
      <p className="mt-1 text-sm">記号は表示されていれば省略できます。各マスも個別に編集できます。</p>
      {overflow && <p role="alert" className="mt-1 text-sm text-red-700">マスに入りきらない文字があります。</p>}
    </div>
  );
}
