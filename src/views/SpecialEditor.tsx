import { useState } from 'react';

import type { Change } from '../cloud';
import { fmtDate } from '../date';
import { NumberInput } from '../components/NumberInput';
import { CalendarPicker, Period, Problems, SubjectPicker, TimeRange } from '../components/PlanParts';
import { newId, subjectColor } from '../logic';
import { anchorsFor, KOSHU_NAMES, newSlot, slotDates, termsOf, usedSubjects, type Slot, type SpecialDraft } from '../plan';
import { LESSON_SUBJECTS } from '../schedule';
import { del, put, useApp } from '../store';
import type { Block } from '../types';

const toggle = <T,>(list: T[], x: T) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);

/** 塾の特別授業（講習）：期間と授業の時間を決めて、授業がある日をカレンダーでタップする */
export function SpecialEditor({ draft, onClose }: { draft: SpecialDraft; onClose: () => void }) {
  const { data, kid, apply } = useApp();
  const [name, setName] = useState(draft.name);
  const [from, setFrom] = useState(draft.from);
  const [to, setTo] = useState(draft.to);
  const [slots, setSlots] = useState<Slot[]>(draft.slots);
  const [starts, setStarts] = useState<Record<string, number>>(draft.starts);

  const setSlot = (key: string, patch: (s: Slot) => Partial<Slot>) => setSlots((list) => list.map((s) => (s.key === key ? { ...s, ...patch(s) } : s)));
  // 期間を変えたら、期間の外の日は外す
  const inside = (dates: string[]) => dates.filter((d) => d >= from && d <= to);
  const shown = slots.map((s) => ({ ...s, dates: inside(s.dates) }));
  const subjects = usedSubjects(shown);

  const old = data.blocks.filter((b) => b.kidId === kid.id && b.termId === draft.id);
  const same = termsOf(data.blocks, kid.id).find((t) => t.kind === 'special' && t.id !== draft.id && t.name === name.trim());

  const problems: string[] = [];
  if (!name.trim()) problems.push('名前を入れてください（例：夏期講習）');
  if (same) problems.push(`「${name.trim()}」はもうあります。名前を変えてください（例：5年 夏期講習）`);
  if (!from || !to) problems.push('「いつから」「いつまで」を入れてください');
  else if (from > to) problems.push('「いつまで」を「いつから」より後にしてください');
  shown.forEach((s, i) => {
    const label = shown.length > 1 ? `${i + 1}つ目の時間：` : '';
    if (s.end <= s.start) problems.push(`${label}おわりの時刻を、はじまりより後にしてください`);
    if (from && to && s.dates.length === 0) problems.push(`${label}授業がある日をカレンダーでタップしてください`);
  });

  const save = () => {
    const removed = old.filter((b) => !shown.some((s) => s.blockId === b.id));
    const anchors = Object.fromEntries(subjects.map((s) => [s, anchorsFor(s, { date: slotDates(shown, s)[0], no: starts[s] ?? 1 }, old)]));
    const changes: Change[] = [];
    for (const s of shown) {
      const existing = old.find((b) => b.id === s.blockId);
      const mine = LESSON_SUBJECTS.filter((x) => s.subjects.includes(x));
      const block: Block = {
        ...(existing ?? { id: newId(), kidId: kid.id }),
        title: name.trim(),
        start: s.start,
        end: s.end,
        weekdays: [],
        date: undefined,
        dates: s.dates,
        test: undefined,
        from,
        to,
        lesson: mine.length > 0 ? { kind: 'special', name: mine.join('・'), anchors: [], subjectAnchors: Object.fromEntries(mine.map((x) => [x, anchors[x]])) } : undefined,
        termId: draft.id,
        termName: name.trim(),
        termKind: 'special',
      };
      changes.push(put('blocks', block));
    }
    for (const b of removed) changes.push(del('blocks', b.id));
    apply(changes);
    onClose();
  };

  const remove = () => {
    if (!confirm(`「${draft.name}」の予定を全部消しますか？`)) return;
    if (!confirm('本当に消しますか？元にもどせません。')) return;
    apply(old.map((b) => del('blocks', b.id)));
    onClose();
  };

  return (
    <>
      <section className="card">
        <div className="row spread">
          <h2>{draft.isNew ? '塾の特別授業（講習）を追加' : `${draft.name}`}</h2>
          <button className="btn sub small" onClick={onClose}>
            もどる
          </button>
        </div>
        <p className="muted">①講習の期間 → ②授業の時間と教科 → ③授業がある日をカレンダーでタップ、の順に入れます。時間がちがう日があるときは「＋ ちがう時間の授業を追加」で分けて入れます。</p>
        <div className="label">名前</div>
        <div className="row">
          {KOSHU_NAMES.map((k) => (
            <button key={k} className={`chip ${name === k ? 'on' : ''}`} onClick={() => setName(k)}>
              {k}
            </button>
          ))}
        </div>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="例：夏期講習" />
        <div className="label">① 講習の期間</div>
        <Period
          from={from}
          to={to}
          onChange={(f, t) => {
            setFrom(f);
            setTo(t);
          }}
        />
      </section>

      {shown.map((s, i) => (
        <section key={s.key} className="card">
          <div className="row spread">
            <h2>{shown.length > 1 ? `${i + 1}つ目の時間` : '授業'}</h2>
            {shown.length > 1 && (
              <button className="btn danger small" onClick={() => setSlots((list) => list.filter((x) => x.key !== s.key))}>
                消す
              </button>
            )}
          </div>
          <div className="label">② 授業の時間</div>
          <TimeRange start={s.start} end={s.end} onChange={(start, end) => setSlot(s.key, () => ({ start, end }))} />
          <div className="label">教科（いくつでも）</div>
          <SubjectPicker value={s.subjects} onToggle={(x) => setSlot(s.key, (y) => ({ subjects: toggle(y.subjects, x) }))} />
          <div className="label">③ 授業がある日をタップ（{s.dates.length}日）</div>
          <p className="muted small">曜日（日 月 火…）をタップすると、その曜日をまとめて選ぶ・外すことができます。</p>
          <CalendarPicker from={from} to={to} selected={s.dates} onChange={(dates) => setSlot(s.key, () => ({ dates }))} />
        </section>
      ))}

      <section className="card">
        <button className="btn sub" onClick={() => setSlots((list) => [...list, newSlot()])}>
          ＋ ちがう時間の授業を追加
        </button>
      </section>

      {subjects.length > 0 && (
        <section className="card">
          <h2>授業の回（第◯回）</h2>
          <p className="muted">講習の最初の授業が第何回かを、教科ごとに入れてください。授業のたびに1つずつ進みます。</p>
          {subjects.map((x) => {
            const dates = slotDates(shown, x);
            const no = starts[x] ?? 1;
            return (
              <div key={x} className="start-row">
                <div className="row">
                  <span className="dot" style={{ background: subjectColor(x) }} />
                  <b className="subject-name">{x}</b>
                  <span>最初の授業（{dates[0] ? fmtDate(dates[0]) : '日を選んでください'}）が 第</span>
                  <NumberInput className="no-input" value={no} onChange={(n) => n !== null && setStarts((m) => ({ ...m, [x]: n }))} />
                  <span>回</span>
                </div>
                {dates.length > 0 && (
                  <p className="muted small">
                    {dates
                      .slice(0, 3)
                      .map((d, i) => `第${no + i}回 ${fmtDate(d)}`)
                      .join('、')}
                    {dates.length > 3 && `… 第${no + dates.length - 1}回 ${fmtDate(dates[dates.length - 1])}`}
                  </p>
                )}
              </div>
            );
          })}
        </section>
      )}

      <section className="card">
        <Problems list={problems} />
        <div className="row">
          <button className="btn" disabled={problems.length > 0} onClick={save}>
            保存
          </button>
          <button className="btn sub" onClick={onClose}>
            やめる
          </button>
          {!draft.isNew && (
            <button className="btn danger small" onClick={remove}>
              この講習の予定を全部消す
            </button>
          )}
        </div>
      </section>
    </>
  );
}
