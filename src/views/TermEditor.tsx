import { useState } from 'react';

import { fmtDate, parseTime, timeValue, WEEKDAYS } from '../date';
import { NumberInput } from '../components/NumberInput';
import { newId, SUBJECTS } from '../logic';
import { firstOccurrence } from '../schedule';
import type { Change } from '../cloud';
import { del, put, useApp } from '../store';
import { newRow, type Group, type Row, rowFrom, type TermDraft } from '../term';
import type { Block } from '../types';

const ORDER = [1, 2, 3, 4, 5, 6, 0];
const SUBJECT_NAMES = SUBJECTS.filter((s) => s.name !== 'その他').map((s) => s.name);

function Time({ value, onChange }: { value: number; onChange: (m: number) => void }) {
  return (
    <input
      type="time"
      step={300}
      className="time-input"
      value={timeValue(value)}
      onChange={(e) => {
        const m = parseTime(e.target.value);
        if (m !== null) onChange(m);
      }}
    />
  );
}

/** 学期ごとの予定を、表でまとめて入れる・直す */
export function TermEditor({ draft, onClose }: { draft: TermDraft; onClose: () => void }) {
  const { data, kid, apply } = useApp();
  const [name, setName] = useState(draft.name);
  const [from, setFrom] = useState(draft.from);
  const [to, setTo] = useState(draft.to);
  const [rows, setRows] = useState<Row[]>(draft.rows);

  const mine = data.blocks.filter((b) => b.kidId === kid.id);
  // まだ学期に入っていない毎週の予定（読みこめる）
  const loose = mine.filter((b) => !b.date && !b.termId && !rows.some((r) => r.blockId === b.id));

  // 続けてすばやくタップしても消えないように、いつも最新の行に当てる
  const setRow = (key: string, patch: Partial<Row> | ((r: Row) => Partial<Row>)) =>
    setRows((list) => list.map((r) => (r.key === key ? { ...r, ...(typeof patch === 'function' ? patch(r) : patch) } : r)));
  const toggle = (list: number[], wd: number) => (list.includes(wd) ? list.filter((x) => x !== wd) : [...list, wd]);
  const toggleSubject = (cur: string, s: string) => {
    const on = SUBJECT_NAMES.filter((n) => cur.includes(n));
    const next = on.includes(s) ? on.filter((n) => n !== s) : SUBJECT_NAMES.filter((n) => on.includes(n) || n === s);
    return next.join('・');
  };

  // 保存できない理由
  const problems: string[] = [];
  if (!name.trim()) problems.push('学期の名前を入れてください（例：3学期）');
  if (!from || !to) problems.push('学期の「いつから」「いつまで」を入れてください');
  else if (from > to) problems.push('「いつまで」を「いつから」より後にしてください');
  rows.forEach((r, i) => {
    const label = r.title.trim() || `${i + 1}行目`;
    if (!r.title.trim()) problems.push(`${i + 1}行目：名前を入れてください`);
    if (r.weekdays.length === 0) problems.push(`${label}：曜日を選んでください`);
    if (r.end <= r.start) problems.push(`${label}：おわりの時刻を、はじまりより後にしてください`);
    if (r.lessonKind && !r.subjects.trim()) problems.push(`${label}：授業の教科を選んでください`);
    if (r.lessonKind === 'regular' && r.startNo === null) problems.push(`${label}：最初の授業が第何回かを入れてください`);
  });
  const overlap = mine.find((b) => b.termId && b.termId !== draft.id && b.from && b.to && from && to && b.from <= to && from <= b.to);

  const removed = mine.filter((b) => b.termId === draft.id && !rows.some((r) => r.blockId === b.id));

  const save = () => {
    if (removed.length > 0 && !confirm(`表から消した予定（${removed.map((b) => b.title).join('、')}）を消しますか？`)) return;
    const changes: Change[] = [];
    for (const r of rows) {
      const existing = r.blockId ? data.blocks.find((b) => b.id === r.blockId) : undefined;
      const first = firstOccurrence(from, r.weekdays);
      let lesson: Block['lesson'];
      if (r.lessonKind) {
        // 学期の最初の授業を第◯回にする。学期の途中で数え直した日は残す
        const later = (existing?.lesson?.anchors ?? []).filter((a) => a.date > first && a.date <= to);
        lesson = {
          kind: r.lessonKind,
          name: r.subjects.trim(),
          anchors: r.startNo !== null ? [{ date: first, no: r.startNo }, ...later] : [],
        };
      }
      const block: Block = {
        ...(existing ?? { id: newId(), kidId: kid.id }),
        title: r.title.trim(),
        start: r.start,
        end: r.end,
        weekdays: [...r.weekdays].sort(),
        date: undefined,
        test: undefined,
        from,
        to,
        lesson,
        termId: draft.id,
        termName: name.trim(),
      };
      changes.push(put('blocks', block));
      // 前の学期からコピーした通常授業は、「塾の授業の宿題」の設定もコピーする
      if (r.copyFrom && r.lessonKind === 'regular') {
        for (const tp of data.templates.filter((t) => t.lessonBlockId === r.copyFrom)) {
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

  const removeTerm = () => {
    const list = mine.filter((b) => b.termId === draft.id);
    if (!confirm(`「${draft.name}」の予定（${list.length}件）を全部消しますか？`)) return;
    if (!confirm('本当に消しますか？元にもどせません。')) return;
    apply([
      ...list.map((b) => del('blocks', b.id)),
      ...data.templates.filter((t) => list.some((b) => b.id === t.lessonBlockId)).map((t) => del('templates', t.id)),
    ]);
    onClose();
  };

  const section = (group: Group, title: string, addLabel: string) => (
    <section className="card">
      <h2>{title}</h2>
      {rows.filter((r) => r.group === group).length === 0 && <p className="muted">まだありません。</p>}
      {rows
        .filter((r) => r.group === group)
        .map((r) => (
          <div key={r.key} className="term-row">
            <div className="row">
              <input className="term-title" value={r.title} placeholder="名前（例：スイミング）" onChange={(e) => setRow(r.key, { title: e.target.value })} />
              <button
                className="btn sub small"
                onClick={() => {
                  // 曜日だけ変えて、時間の違う日を入れやすいように、曜日は空にして複製する
                  setRows((list) => {
                    const i = list.findIndex((x) => x.key === r.key);
                    const copy: Row = { ...list[i], key: newId(), blockId: undefined, weekdays: [] };
                    return [...list.slice(0, i + 1), copy, ...list.slice(i + 1)];
                  });
                }}>
                複製
              </button>
              <button className="btn danger small" onClick={() => setRows((list) => list.filter((x) => x.key !== r.key))}>
                消す
              </button>
            </div>
            <div className="row">
              {ORDER.map((wd) => (
                <button key={wd} className={`chip day ${r.weekdays.includes(wd) ? 'on' : ''}`} onClick={() => setRow(r.key, (x) => ({ weekdays: toggle(x.weekdays, wd) }))}>
                  {WEEKDAYS[wd]}
                </button>
              ))}
            </div>
            <div className="row">
              <Time value={r.start} onChange={(start) => setRow(r.key, { start })} />
              <span>〜</span>
              <Time value={r.end} onChange={(end) => setRow(r.key, { end })} />
            </div>
            {group === 'juku' && (
              <>
                <div className="row">
                  <button className={`chip ${r.lessonKind === 'regular' ? 'on' : ''}`} onClick={() => setRow(r.key, (x) => ({ lessonKind: 'regular', startNo: x.startNo ?? 1 }))}>
                    通常授業
                  </button>
                  <button className={`chip ${r.lessonKind === 'special' ? 'on' : ''}`} onClick={() => setRow(r.key, { lessonKind: 'special' })}>
                    特別授業
                  </button>
                  <span className="sep" />
                  {SUBJECTS.filter((s) => s.name !== 'その他').map((s) => (
                    <button
                      key={s.name}
                      className={`chip ${r.subjects.includes(s.name) ? 'on' : ''}`}
                      style={{ background: r.subjects.includes(s.name) ? s.color : undefined }}
                      onClick={() => setRow(r.key, (x) => ({ subjects: toggleSubject(x.subjects, s.name) }))}>
                      {s.name}
                    </button>
                  ))}
                </div>
                <div className="row">
                  {r.lessonKind === 'special' && (
                    <label className="check inline">
                      <input type="checkbox" checked={r.startNo !== null} onChange={(e) => setRow(r.key, { startNo: e.target.checked ? 1 : null })} />
                      回を数える
                    </label>
                  )}
                  {r.startNo !== null && (
                    <>
                      <span>{from && r.weekdays.length > 0 ? `最初の授業（${fmtDate(firstOccurrence(from, r.weekdays))}）が` : '最初の授業が'} 第</span>
                      <NumberInput className="no-input" value={r.startNo} onChange={(n) => setRow(r.key, { startNo: n })} />
                      <span>回</span>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        ))}
      <button className="btn sub" onClick={() => setRows((list) => [...list, newRow(group)])}>
        {addLabel}
      </button>
    </section>
  );

  return (
    <>
      <section className="card">
        <div className="row spread">
          <h2>{draft.isNew ? '学期の予定をまとめて入れる' : `${draft.name}の予定を直す`}</h2>
          <button className="btn sub small" onClick={onClose}>
            もどる
          </button>
        </div>
        <p className="muted">
          {kid.name}の、この学期の毎週の予定を表で入れます。曜日ごとに時間がちがうときは「複製」して、曜日と時間を変えてください。あとから何度でも直せます。
        </p>
        <label>
          学期の名前
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="例：3学期、冬期講習" />
        </label>
        <div className="grid2">
          <label>
            いつから
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label>
            いつまで
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
        </div>
        {overlap && <p className="warn">「{overlap.termName}」と期間が重なっています。同じ日に予定が2重に入ることがあります。</p>}
        {loose.length > 0 && (
          <div className="subform">
            <p className="muted small">
              学期に入っていない毎週の予定が {loose.length} 件あります（{loose.map((b) => b.title).join('、')}）。読みこむと、この学期の予定になります。
            </p>
            <button className="btn sub small" onClick={() => setRows([...rows, ...loose.map((b) => rowFrom(b, from))])}>
              今入っている毎週の予定を読みこむ
            </button>
          </div>
        )}
      </section>

      {section('school', '学校', '＋ 学校の予定')}
      {section('juku', '塾の授業', '＋ 塾の授業')}
      {section('other', '習い事・そのほか', '＋ 習い事など')}

      <section className="card">
        {problems.length > 0 && (
          <ul className="problems">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}
        <div className="row">
          <button className="btn" disabled={problems.length > 0} onClick={save}>
            保存
          </button>
          <button className="btn sub" onClick={onClose}>
            やめる
          </button>
          {!draft.isNew && (
            <button className="btn danger small" onClick={removeTerm}>
              この学期の予定を全部消す
            </button>
          )}
        </div>
        <p className="muted small">休みの日や、1日だけ時間が変わる日は、「計画」でその日の予定をタップして変えられます。</p>
      </section>
    </>
  );
}
