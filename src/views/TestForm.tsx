import { useState } from 'react';

import { addDays, fmtDate } from '../date';
import { NumberInput } from '../components/NumberInput';
import { Problems, TimeRange } from '../components/PlanParts';
import { newId } from '../logic';
import { testName } from '../schedule';
import { del, put, useApp } from '../store';
import { DEADLINE_TEST, type Block } from '../types';

const TEST_KINDS = [DEADLINE_TEST, '公開模試'];

/** テストを入れる・直す。育成テストは、1回分と「いつまで」を入れると2週間おきにまとめて入る */
export function TestForm({ draft, isNew, onClose }: { draft: Block; isNew: boolean; onClose: () => void }) {
  const { data, kid, apply } = useApp();
  const [b, setB] = useState(draft);
  const [until, setUntil] = useState('');
  const others = data.kids.filter((k) => k.id !== kid.id);
  const [copyTo, setCopyTo] = useState<string[]>([]);
  const kind = b.test?.kind ?? DEADLINE_TEST;
  const repeat = isNew && kind === DEADLINE_TEST;

  // 2週間おきの日（いつまでが空なら1回だけ）
  const dates: string[] = [];
  if (b.date) {
    dates.push(b.date);
    if (repeat && until) for (let d = addDays(b.date, 14); d <= until && dates.length < 40; d = addDays(d, 14)) dates.push(d);
  }
  const no = b.test?.no;

  const problems: string[] = [];
  if (!b.date) problems.push('テストの日付を入れてください');
  if (b.end <= b.start) problems.push('おわりの時刻を、はじまりより後にしてください');
  if (repeat && until && b.date && until < b.date) problems.push('「いつまで」を、最初のテストの日より後にしてください');

  const save = () => {
    const items: Block[] = dates.map((date, i) => ({
      ...b,
      id: i === 0 ? b.id : newId(),
      title: kind,
      weekdays: [],
      date,
      dates: undefined,
      from: undefined,
      to: undefined,
      lesson: undefined,
      test: { kind, no: no ? no + i : undefined },
    }));
    apply([...items.map((x) => put('blocks', x)), ...copyTo.flatMap((kidId) => items.map((x) => put('blocks', { ...x, id: newId(), kidId })))]);
    onClose();
  };

  return (
    <section className="card">
      <h2>{isNew ? 'テストを追加' : 'テストを直す'}</h2>
      <div className="label">テストの種類</div>
      <div className="row">
        {[...TEST_KINDS, ...(TEST_KINDS.includes(kind) ? [] : [kind])].map((k) => (
          <button key={k} className={`chip ${kind === k ? 'on' : ''}`} onClick={() => setB({ ...b, test: { ...b.test, kind: k } })}>
            {k}
          </button>
        ))}
      </div>
      {kind === DEADLINE_TEST && <p className="muted small">宿題の締め切りは、育成テストの前日になります。</p>}

      <div className="grid2">
        <label>
          {repeat ? '最初のテストの日' : '日付'}
          <input type="date" value={b.date ?? ''} onChange={(e) => setB({ ...b, date: e.target.value || undefined })} />
        </label>
        <label>
          第何回（なければ空）
          <NumberInput value={no ?? null} onChange={(n) => setB({ ...b, test: { kind, no: n ?? undefined } })} />
        </label>
      </div>
      <div className="label">時間</div>
      <TimeRange start={b.start} end={b.end} onChange={(start, end) => setB({ ...b, start, end })} />

      {repeat && (
        <>
          <label>
            2週間おきに、いつまで入れる？（空なら この1回だけ）
            <input type="date" value={until} min={b.date} onChange={(e) => setUntil(e.target.value)} />
          </label>
          {dates.length > 1 && (
            <div className="note">
              {dates.length}回分を入れます：
              {dates.map((d, i) => `${no ? `第${no + i}回 ` : ''}${fmtDate(d)}`).join('、')}
            </div>
          )}
        </>
      )}
      {!repeat && <p className="muted small">表示：{testName({ ...b, test: { kind, no } })}</p>}

      {isNew &&
        others.map((k) => (
          <label key={k.id} className="check">
            <input type="checkbox" checked={copyTo.includes(k.id)} onChange={(e) => setCopyTo(e.target.checked ? [...copyTo, k.id] : copyTo.filter((x) => x !== k.id))} />
            {k.name}にも同じテストを入れる
          </label>
        ))}

      <Problems list={problems} />
      <div className="row">
        <button className="btn" disabled={problems.length > 0} onClick={save}>
          保存
        </button>
        <button className="btn sub" onClick={onClose}>
          やめる
        </button>
        {!isNew && (
          <button
            className="btn danger small"
            onClick={() => {
              if (!confirm(`「${testName(b)}」を消しますか？`)) return;
              apply([del('blocks', b.id)]);
              onClose();
            }}>
            消す
          </button>
        )}
      </div>
    </section>
  );
}
