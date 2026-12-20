import { fmtMinutes } from '../date';
import { NumberInput } from './NumberInput';

const OPTIONS = [5, 10, ...Array.from({ length: 23 }, (_, i) => (i + 1) * 15)];

/** かかる時間。分を直接打つか、よく使う時間から選ぶ */
export function MinutesSelect({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <span className="minutes-select">
      <span className="minutes-free">
        <NumberInput className="no-input" value={value} onChange={(n) => n !== null && onChange(Math.min(n, 24 * 60))} />分
      </span>
      <select value={OPTIONS.includes(value) ? value : ''} onChange={(e) => e.target.value && onChange(Number(e.target.value))}>
        <option value="">{OPTIONS.includes(value) ? '' : `${fmtMinutes(value)}`}</option>
        {OPTIONS.map((m) => (
          <option key={m} value={m}>
            {fmtMinutes(m)}
          </option>
        ))}
      </select>
    </span>
  );
}
