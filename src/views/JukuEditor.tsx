import { useState } from 'react';

import type { Change } from '../cloud';
import { fmtDate } from '../date';
import { NumberInput } from '../components/NumberInput';
import { GradePart, Period, Problems, SubjectPicker, TimeRange, WeekdayChips } from '../components/PlanParts';
import { newId, subjectColor } from '../logic';
import { anchorsFor, JUKU_PARTS, lessonDates, newLessonRow, termLabel, termsOf, usedSubjects, type JukuDraft, type LessonRow, type Starts } from '../plan';
import { LESSON_SUBJECTS } from '../schedule';
import { del, put, useApp } from '../store';
import type { Block } from '../types';

const toggle = <T,>(list: T[], x: T) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);

/** 塾の通常授業を、前期・後期ごとにまとめて入れる・直す。授業の回は教科ごとに自動で数える */
export function JukuEditor({ draft, onClose }: { draft: JukuDraft; onClose: () => void }) {
  const { data, kid, apply } = useApp();
  const [grade, setGrade] = useState(draft.grade);
  const [part, setPart] = useState(draft.part);
  const [from, setFrom] = useState(draft.from);
  const [to, setTo] = useState(draft.to);
  const [rows, setRows] = useState<LessonRow[]>(draft.rows);
  const [starts, setStarts] = useState<Starts>(draft.starts);
  const name = termLabel(grade, part);

  // 続けてすばやくタップしても消えないように、いつも最新の行に当てる
  const setRow = (key: string, patch: (r: LessonRow) => Partial<LessonRow>) => setRows((list) => list.map((r) => (r.key === key ? { ...r, ...patch(r) } : r)));

  const subjects = usedSubjects(rows);
  // 教科ごとの起点（日付が空・期間の外なら、期間の最初の授業）
  const startOf = (s: string) => {
    const first = lessonDates(rows, s, from, to)[0] ?? '';
    const st = starts[s];
    const date = st?.date && st.date >= from && (!to || st.date <= to) ? st.date : first;
    return { date, no: st?.no ?? 1 };
  };

  const old = data.blocks.filter((b) => b.kidId === kid.id && b.termId === draft.id);
  const others = termsOf(data.blocks, kid.id).filter((t) => t.kind === 'regular' && t.id !== draft.id);
  const overlap = others.find((t) => from && to && t.from <= to && from <= t.to);
  const same = others.find((t) => t.name === name);

  const problems: string[] = [];
  if (!from || !to) problems.push('「いつから」「いつまで」を入れてください');
  else if (from > to) problems.push('「いつまで」を「いつから」より後にしてください');
  if (rows.length === 0) problems.push('授業を入れてください');
  rows.forEach((r, i) => {
    const label = `${i + 1}つ目の授業`;
    if (r.weekdays.length === 0) problems.push(`${label}：曜日を選んでください`);
    if (r.subjects.length === 0) problems.push(`${label}：教科を選んでください`);
    if (r.end <= r.start) problems.push(`${label}：おわりの時刻を、はじまりより後にしてください`);
  });
  if (from && to && from <= to) for (const s of subjects) if (!startOf(s).date) problems.push(`${s}の授業が、期間の中に1回もありません`);
  if (same) problems.push(`「${name}」はもうあります。ちがう期を選んでください`);

  const save = () => {
    const removed = old.filter((b) => !rows.some((r) => r.blockId === b.id));
    if (removed.length > 0 && !confirm(`消した授業（${removed.length}件）は、「塾の授業の宿題」の設定もいっしょに消えます。よいですか？`)) return;
    const anchors = Object.fromEntries(subjects.map((s) => [s, anchorsFor(s, startOf(s), old)]));
    const changes: Change[] = [];
    for (const r of rows) {
      const existing = old.find((b) => b.id === r.blockId);
      const mine = LESSON_SUBJECTS.filter((s) => r.subjects.includes(s));
      const block: Block = {
        ...(existing ?? { id: newId(), kidId: kid.id }),
        title: '塾',
        start: r.start,
        end: r.end,
        weekdays: [...r.weekdays].sort(),
        date: undefined,
        dates: undefined,
        test: undefined,
        from,
        to,
        lesson: { kind: 'regular', name: mine.join('・'), anchors: [], subjectAnchors: Object.fromEntries(mine.map((s) => [s, anchors[s]])) },
        termId: draft.id,
        termName: name,
        termKind: 'regular',
      };
      changes.push(put('blocks', block));
      // 前の期からコピーした授業は、「塾の授業の宿題」の設定もコピーする（その教科の宿題だけ）
      if (r.copyFrom) {
        for (const tp of data.templates.filter((t) => t.lessonBlockId === r.copyFrom && (mine.includes(t.subject) || mine.length === 0))) {
          changes.push(put('templates', { ...tp, id: newId(), lessonBlockId: block.id, since: from }));
        }
      }
    }
    for (const b of removed) {
      changes.push(del('blocks', b.id));
      for (const tp of data.templates.filter((t) => t.lessonBlockId === b.id)) changes.push(del('templates', tp.id));
    }
    apply(changes);
    onClose();
  };

  const remove = () => {
    if (!confirm(`「${termLabel(draft.grade, draft.part)}」の塾の授業（${old.length}件）を全部消しますか？「塾の授業の宿題」の設定も消えます。`)) return;
    if (!confirm('本当に消しますか？元にもどせません。')) return;
    apply([...old.map((b) => del('blocks', b.id)), ...data.templates.filter((t) => old.some((b) => b.id === t.lessonBlockId)).map((t) => del('templates', t.id))]);
    onClose();
  };

  return (
    <>
      <section className="card">
        <div className="row spread">
          <h2>{draft.isNew ? '塾の通常授業を追加' : `${termLabel(draft.grade, draft.part)}の通常授業`}</h2>
          <button className="btn sub small" onClick={onClose}>
            もどる
          </button>
        </div>
        <p className="muted">1週間の時間割を入れると、期間の中は毎週自動で入り、授業の回（第◯回）も教科ごとに自動で数えます。</p>
        {draft.copied && <p className="note">「{draft.copied}」の時間割をコピーしてあります（毎回の宿題の設定もコピーします）。変わるところだけ直してください。</p>}

        <div className="label">何年の前期・後期？</div>
        <GradePart
          grade={grade}
          part={part}
          parts={JUKU_PARTS}
          onChange={(g, p) => {
            setGrade(g);
            setPart(p);
          }}
        />
        {same && <p className="warn">「{name}」はもうあります。</p>}

        <div className="label">期間</div>
        <Period
          from={from}
          to={to}
          onChange={(f, t) => {
            setFrom(f);
            setTo(t);
          }}
        />
        {overlap && <p className="warn">「{overlap.name}」（{fmtDate(overlap.from)}〜{fmtDate(overlap.to)}）と期間が重なっています。</p>}
      </section>

      <section className="card">
        <h2>1週間の時間割</h2>
        {rows.map((r, i) => (
          <div key={r.key} className="term-row">
            <div className="row spread">
              <b>{i + 1}つ目の授業</b>
              <span className="row">
                <button
                  className="btn sub small"
                  onClick={() =>
                    setRows((list) => {
                      const at = list.findIndex((x) => x.key === r.key);
                      // 時間と教科はそのまま、曜日だけ空にして複製する
                      const copy: LessonRow = { ...list[at], key: newId(), blockId: undefined, copyFrom: undefined, weekdays: [] };
                      return [...list.slice(0, at + 1), copy, ...list.slice(at + 1)];
                    })
                  }>
                  複製
                </button>
                <button className="btn danger small" onClick={() => setRows((list) => list.filter((x) => x.key !== r.key))}>
                  消す
                </button>
              </span>
            </div>
            <div className="label">曜日</div>
            <WeekdayChips value={r.weekdays} onToggle={(wd) => setRow(r.key, (x) => ({ weekdays: toggle(x.weekdays, wd) }))} />
            <div className="label">教科（いくつでも）</div>
            <SubjectPicker value={r.subjects} onToggle={(s) => setRow(r.key, (x) => ({ subjects: toggle(x.subjects, s) }))} />
            <div className="label">時間</div>
            <TimeRange start={r.start} end={r.end} onChange={(start, end) => setRow(r.key, () => ({ start, end }))} />
          </div>
        ))}
        <button className="btn sub" onClick={() => setRows((list) => [...list, newLessonRow()])}>
          ＋ 授業を追加
        </button>
      </section>

      <section className="card">
        <h2>授業の回（第◯回）</h2>
        <p className="muted">教科ごとに、何月何日の授業が第何回かを入れてください。そこから授業のたびに1つずつ進みます。</p>
        {subjects.length === 0 && <p className="muted">時間割に教科を入れると、ここに出ます。</p>}
        {subjects.map((s) => {
          const st = startOf(s);
          const dates = lessonDates(rows, s, from, to);
          const after = lessonDates(rows, s, from, to, st.date);
          const sample = after.slice(0, 3).map((d, i) => `第${st.no + i}回 ${fmtDate(d)}`);
          const last = after.length > 3 ? `… 第${st.no + after.length - 1}回 ${fmtDate(after[after.length - 1])}` : '';
          return (
            <div key={s} className="start-row">
              <div className="row">
                <span className="dot" style={{ background: subjectColor(s) }} />
                <b className="subject-name">{s}</b>
                <select value={st.date} onChange={(e) => setStarts((m) => ({ ...m, [s]: { date: e.target.value, no: m[s]?.no ?? 1 } }))}>
                  {dates.length === 0 && <option value="">（期間を入れてください）</option>}
                  {dates.map((d) => (
                    <option key={d} value={d}>
                      {fmtDate(d)}
                    </option>
                  ))}
                </select>
                <span>の授業が 第</span>
                <NumberInput className="no-input" value={st.no} onChange={(n) => n !== null && setStarts((m) => ({ ...m, [s]: { date: st.date, no: n } }))} />
                <span>回</span>
              </div>
              {sample.length > 0 && (
                <p className="muted small">
                  {sample.join('、')}
                  {last}
                  {st.date !== dates[0] && `（${fmtDate(dates[0])}〜${fmtDate(st.date)}の前の授業は、回をつけません）`}
                </p>
              )}
            </div>
          );
        })}
        <p className="muted small">休みの週は「計画」でその日の予定をタップして「この日は休み」にすると、そのあとの回が1つずつずれます。</p>
      </section>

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
              この期の授業を全部消す
            </button>
          )}
        </div>
        <p className="muted small">毎回出る宿題は、「宿題」タブの「塾の授業の宿題」で決めます。</p>
      </section>
    </>
  );
}
