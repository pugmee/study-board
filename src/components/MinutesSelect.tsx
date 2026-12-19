import { fmtMinutes } from '../date';

const OPTIONS = [5, 10, ...Array.from({ length: 23 }, (_, i) => (i + 1) * 15)];

/** かかる時間を選ぶ（5分〜6時間） */
export function MinutesSelect({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const options = OPTIONS.includes(value) ? OPTIONS : [...OPTIONS, value].sort((a, b) => a - b);
  return (
    <select value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {options.map((m) => (
        <option key={m} value={m}>
          {fmtMinutes(m)}
        </option>
      ))}
    </select>
  );
}
