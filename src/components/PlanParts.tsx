import { parseTime, timeValue, weekday, WEEKDAYS } from '../date';
import { subjectColor } from '../logic';
import { GRADES, monthsOf, WEEK_ORDER } from '../plan';
import { LESSON_SUBJECTS } from '../schedule';

/** 時刻（はじまり〜おわり） */
export function TimeRange({ start, end, onChange }: { start: number; end: number; onChange: (start: number, end: number) => void }) {
  const input = (value: number, set: (m: number) => void) => (
    <input
      type="time"
      step={300}
      className="time-input"
      value={timeValue(value)}
      onChange={(e) => {
        const m = parseTime(e.target.value);
        if (m !== null) set(m);
      }}
    />
  );
  return (
    <span className="time-range">
      {input(start, (m) => onChange(m, end))}
      <span>〜</span>
      {input(end, (m) => onChange(start, m))}
    </span>
  );
}

/** 「5年 前期」のような名前を、学年と期のボタンで選ぶ */
export function GradePart({ grade, part, parts, onChange }: { grade: number; part: string; parts: string[]; onChange: (grade: number, part: string) => void }) {
  return (
    <div className="grade-part">
      <div className="row">
        {GRADES.map((g) => (
          <button key={g} className={`chip ${grade === g ? 'on' : ''}`} onClick={() => onChange(g, part)}>
            {g}年
          </button>
        ))}
      </div>
      <div className="row">
        {parts.map((p) => (
          <button key={p} className={`chip ${part === p ? 'on' : ''}`} onClick={() => onChange(grade, p)}>
            {p}
          </button>
        ))}
      </div>
    </div>
  );
}

/** いつから〜いつまで */
export function Period({ from, to, onChange }: { from: string; to: string; onChange: (from: string, to: string) => void }) {
  return (
    <>
      <div className="grid2">
        <label>
          いつから
          <input type="date" value={from} onChange={(e) => onChange(e.target.value, to)} />
        </label>
        <label>
          いつまで
          <input type="date" value={to} min={from || undefined} onChange={(e) => onChange(from, e.target.value)} />
        </label>
      </div>
      {from && to && from > to && <p className="warn">「いつまで」を「いつから」より後にしてください。</p>}
    </>
  );
}

/** 曜日を選ぶ（いくつでも） */
export function WeekdayChips({ value, onToggle }: { value: number[]; onToggle: (wd: number) => void }) {
  return (
    <div className="row">
      {WEEK_ORDER.map((wd) => (
        <button key={wd} className={`chip day ${value.includes(wd) ? 'on' : ''}`} onClick={() => onToggle(wd)}>
          {WEEKDAYS[wd]}
        </button>
      ))}
    </div>
  );
}

/** 教科を選ぶ（いくつでも） */
export function SubjectPicker({ value, onToggle }: { value: string[]; onToggle: (s: string) => void }) {
  return (
    <div className="row">
      {LESSON_SUBJECTS.map((s) => (
        <button
          key={s}
          className={`chip ${value.includes(s) ? 'on' : ''}`}
          style={{ background: value.includes(s) ? subjectColor(s) : undefined }}
          onClick={() => onToggle(s)}>
          {s}
        </button>
      ))}
    </div>
  );
}

/** 期間のカレンダー。日をタップして選ぶ。曜日の見出しをタップすると、その曜日をまとめて選ぶ・外す */
export function CalendarPicker({
  from,
  to,
  selected,
  onChange,
}: {
  from: string;
  to: string;
  selected: string[];
  onChange: (dates: string[]) => void;
}) {
  const months = monthsOf(from, to);
  const set = new Set(selected);
  const all = months.flatMap((m) => m.weeks.flat()).filter((d): d is string => !!d);
  const toggle = (d: string) => onChange(set.has(d) ? selected.filter((x) => x !== d) : [...selected, d].sort());
  const toggleWeekday = (wd: number) => {
    const days = all.filter((d) => weekday(d) === wd);
    const allOn = days.every((d) => set.has(d));
    onChange(allOn ? selected.filter((d) => !days.includes(d)) : [...new Set([...selected, ...days])].sort());
  };
  if (months.length === 0) return <p className="muted small">先に期間（いつから・いつまで）を入れると、カレンダーが出ます。</p>;
  return (
    <div className="cal">
      {months.map((m) => (
        <div key={m.key} className="cal-month">
          <div className="cal-title">{m.label}</div>
          <div className="cal-grid">
            {WEEKDAYS.map((w, wd) => (
              <button key={w} className={`cal-head ${wd === 0 ? 'sun' : wd === 6 ? 'sat' : ''}`} onClick={() => toggleWeekday(wd)} title={`${w}曜をまとめて選ぶ`}>
                {w}
              </button>
            ))}
            {m.weeks.flat().map((d, i) =>
              d ? (
                <button key={d} className={`cal-day ${set.has(d) ? 'on' : ''}`} onClick={() => toggle(d)}>
                  {Number(d.slice(8))}
                </button>
              ) : (
                <span key={`e${i}`} />
              ),
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

/** 保存できない理由 */
export function Problems({ list }: { list: string[] }) {
  if (list.length === 0) return null;
  return (
    <ul className="problems">
      {list.map((p) => (
        <li key={p}>{p}</li>
      ))}
    </ul>
  );
}
