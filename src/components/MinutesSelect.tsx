import { useState } from 'react';
import { fmtMinutes } from '../date';
import { NumberInput } from './NumberInput';

const OPTIONS = [5, 10, ...Array.from({ length: 23 }, (_, i) => (i + 1) * 15)];
const FREE = 'free';

/** かかる時間を選ぶ（5分〜6時間）。「自由に入れる」を選ぶと、分を数字で打てる */
export function MinutesSelect({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  // 一覧にない時間なら、はじめから自由入力にしておく
  const [free, setFree] = useState(!OPTIONS.includes(value));
  return (
    <span className="minutes-select">
      <select
        value={free ? FREE : value}
        onChange={(e) => {
          if (e.target.value === FREE) return setFree(true);
          setFree(false);
          onChange(Number(e.target.value));
        }}>
        {OPTIONS.map((m) => (
          <option key={m} value={m}>
            {fmtMinutes(m)}
          </option>
        ))}
        <option value={FREE}>自由に入れる…</option>
      </select>
      {free && (
        <span className="minutes-free">
          <NumberInput className="no-input" value={value} onChange={(n) => n !== null && onChange(Math.min(n, 24 * 60))} />
          分{value >= 60 && <span className="muted small">（{fmtMinutes(value)}）</span>}
        </span>
      )}
    </span>
  );
}
