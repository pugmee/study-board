import { useState } from 'react';

import type { Change } from '../cloud';
import { fmtDate, fmtTime, WEEKDAYS } from '../date';
import { GradePart, Period, Problems, TimeRange } from '../components/PlanParts';
import { newId } from '../logic';
import { SCHOOL_PARTS, termLabel, termsOf, type SchoolDay, type SchoolDraft } from '../plan';
import { del, put, useApp } from '../store';
import type { Block } from '../types';

/** 学校の予定を、学期ごとにまとめて入れる・直す（曜日ごとの時間を決めれば、期間の中は自動で入る） */
export function SchoolEditor({ draft, onClose }: { draft: SchoolDraft; onClose: () => void }) {
  const { data, kid, apply } = useApp();
  const [grade, setGrade] = useState(draft.grade);
  const [part, setPart] = useState(draft.part);
  const [from, setFrom] = useState(draft.from);
  const [to, setTo] = useState(draft.to);
  const [days, setDays] = useState<SchoolDay[]>(draft.days);
  const name = termLabel(grade, part);

  const setDay = (wd: number, patch: Partial<SchoolDay>) => setDays((list) => list.map((d) => (d.wd === wd ? { ...d, ...patch } : d)));

  const old = data.blocks.filter((b) => b.kidId === kid.id && b.termId === draft.id);
  const others = termsOf(data.blocks, kid.id).filter((t) => t.kind === 'school' && t.id !== draft.id);
  const overlap = others.find((t) => from && to && t.from <= to && from <= t.to);
  const same = others.find((t) => t.name === name);

  const problems: string[] = [];
  if (!from || !to) problems.push('「いつから」「いつまで」を入れてください');
  else if (from > to) problems.push('「いつまで」を「いつから」より後にしてください');
  if (!days.some((d) => d.on)) problems.push('学校がある曜日を選んでください');
  for (const d of days) if (d.on && d.end <= d.start) problems.push(`${WEEKDAYS[d.wd]}曜：おわりの時刻を、はじまりより後にしてください`);

  const save = () => {
    const changes: Change[] = [];
    const used = new Set<string>();
    for (const d of days.filter((x) => x.on)) {
      // 前に入れた予定があれば、それを直す（休みにした日などはそのまま）
      const existing = old.find((b) => b.id === d.blockId) ?? old.find((b) => !used.has(b.id) && b.weekdays.includes(d.wd));
      if (existing) used.add(existing.id);
      const block: Block = {
        ...(existing ?? { id: newId(), kidId: kid.id }),
        title: '学校',
        start: d.start,
        end: d.end,
        weekdays: [d.wd],
        date: undefined,
        dates: undefined,
        lesson: undefined,
        test: undefined,
        from,
        to,
        termId: draft.id,
        termName: name,
        termKind: 'school',
      };
      changes.push(put('blocks', block));
    }
    for (const b of old.filter((x) => !used.has(x.id))) changes.push(del('blocks', b.id));
    apply(changes);
    onClose();
  };

  const remove = () => {
    if (!confirm(`「${draft.isNew ? name : termLabel(draft.grade, draft.part)}」の学校の予定を全部消しますか？`)) return;
    if (!confirm('本当に消しますか？元にもどせません。')) return;
    apply(old.map((b) => del('blocks', b.id)));
    onClose();
  };

  return (
    <section className="card">
      <div className="row spread">
        <h2>{draft.isNew ? '学校の予定を追加' : `${termLabel(draft.grade, draft.part)}の学校の予定`}</h2>
        <button className="btn sub small" onClick={onClose}>
          もどる
        </button>
      </div>
      <p className="muted">
        曜日ごとの時間を入れると、期間の中の毎週の予定になります。休みの日や、早く帰る日は「計画」でその日の予定をタップして変えられます。
      </p>
      {draft.copied && <p className="note">「{draft.copied}」の時間をコピーしてあります。変わるところだけ直してください。</p>}

      <div className="label">何年の何学期？</div>
      <GradePart grade={grade} part={part} parts={SCHOOL_PARTS} onChange={(g, p) => {
          setGrade(g);
          setPart(p);
        }} />
      {same && <p className="warn">「{name}」はもうあります。ちがう学期を選んでください（同じなら、もどって「見る・直す」から直せます）。</p>}

      <div className="label">期間</div>
      <Period from={from} to={to} onChange={(f, t) => {
          setFrom(f);
          setTo(t);
        }} />
      {overlap && <p className="warn">「{overlap.name}」（{fmtDate(overlap.from)}〜{fmtDate(overlap.to)}）と期間が重なっています。</p>}

      <div className="label">曜日ごとの時間</div>
      <div className="day-table">
        {days.map((d) => (
          <div key={d.wd} className={`day-line ${d.on ? '' : 'off'}`}>
            <button className={`chip day ${d.on ? 'on' : ''}`} onClick={() => setDay(d.wd, { on: !d.on })}>
              {WEEKDAYS[d.wd]}
            </button>
            {d.on ? <TimeRange start={d.start} end={d.end} onChange={(start, end) => setDay(d.wd, { start, end })} /> : <span className="muted">学校なし（タップで入れる）</span>}
          </div>
        ))}
      </div>
      <p className="muted small">
        {days
          .filter((d) => d.on)
          .map((d) => `${WEEKDAYS[d.wd]} ${fmtTime(d.start)}〜${fmtTime(d.end)}`)
          .join('　')}
      </p>

      <Problems list={same ? [...problems, `「${name}」はもうあります`] : problems} />
      <div className="row">
        <button className="btn" disabled={problems.length > 0 || !!same} onClick={save}>
          保存
        </button>
        <button className="btn sub" onClick={onClose}>
          やめる
        </button>
        {!draft.isNew && (
          <button className="btn danger small" onClick={remove}>
            この学期の予定を全部消す
          </button>
        )}
      </div>
    </section>
  );
}
