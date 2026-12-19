import { useState } from 'react';

import { fmtDate, fmtTime, parseTime, timeValue, todayKey, WEEKDAYS } from '../date';
import { newId } from '../logic';
import { del, put, useApp } from '../store';
import type { Block } from '../types';

const PRESETS = ['学校', '塾', '習い事', '夕ごはん', 'お風呂', '寝る'];
const ORDER = [1, 2, 3, 4, 5, 6, 0];

/** 予定：勉強できない時間（学校・塾・習い事など） */
export function Schedule() {
  const { data, kid } = useApp();
  const [draft, setDraft] = useState<Block | null>(null);
  const mine = data.blocks.filter((b) => b.kidId === kid.id);
  const weekly = mine.filter((b) => !b.date);
  const once = mine.filter((b) => b.date && b.date >= todayKey()).sort((a, b) => a.date!.localeCompare(b.date!));

  const blank = (): Block => ({ id: newId(), kidId: kid.id, title: '', start: 16 * 60, end: 18 * 60, weekdays: [] });

  if (draft) return <BlockForm draft={draft} isNew={!mine.some((b) => b.id === draft.id)} onClose={() => setDraft(null)} />;

  const item = (b: Block) => (
    <button key={b.id} className="block-row" onClick={() => setDraft(b)}>
      <span className="block-time">
        {fmtTime(b.start)}〜{fmtTime(b.end)}
      </span>
      {b.title}
    </button>
  );

  return (
    <>
      <section className="card">
        <h2>{kid.name}の勉強できない時間</h2>
        <p className="muted">学校・塾・習い事・ごはんなどを入れると、「計画」で空いている時間がわかります。</p>
        <button className="btn" onClick={() => setDraft(blank())}>
          ＋ 予定を追加
        </button>
      </section>

      <section className="card">
        <h2>毎週の予定</h2>
        {weekly.length === 0 && <p className="muted">まだありません。</p>}
        {ORDER.map((wd) => {
          const list = weekly.filter((b) => b.weekdays.includes(wd)).sort((a, b) => a.start - b.start);
          if (list.length === 0) return null;
          return (
            <div key={wd} className="week-day">
              <div className={`wd ${wd === 0 ? 'sun' : wd === 6 ? 'sat' : ''}`}>{WEEKDAYS[wd]}</div>
              <div className="week-list">{list.map(item)}</div>
            </div>
          );
        })}
      </section>

      <section className="card">
        <h2>1日だけの予定</h2>
        {once.length === 0 && <p className="muted">まだありません。（行事や病院など）</p>}
        {once.map((b) => (
          <div key={b.id} className="week-day">
            <div className="wd wide">{fmtDate(b.date!)}</div>
            <div className="week-list">{item(b)}</div>
          </div>
        ))}
      </section>
    </>
  );
}

function BlockForm({ draft, isNew, onClose }: { draft: Block; isNew: boolean; onClose: () => void }) {
  const { data, kid, apply } = useApp();
  const [b, setB] = useState(draft);
  const [mode, setMode] = useState<'weekly' | 'once'>(draft.date ? 'once' : 'weekly');
  const others = data.kids.filter((k) => k.id !== kid.id);
  const [copyTo, setCopyTo] = useState<string[]>([]);

  const valid = b.title.trim() && b.end > b.start && (mode === 'once' ? !!b.date : b.weekdays.length > 0);

  const save = () => {
    const item: Block =
      mode === 'once'
        ? { ...b, title: b.title.trim(), weekdays: [], date: b.date ?? todayKey() }
        : { ...b, title: b.title.trim(), date: undefined };
    apply([
      put('blocks', item),
      ...copyTo.map((kidId) => put('blocks', { ...item, id: newId(), kidId })),
    ]);
    onClose();
  };

  const toggleDay = (wd: number) =>
    setB({ ...b, weekdays: b.weekdays.includes(wd) ? b.weekdays.filter((x) => x !== wd) : [...b.weekdays, wd] });

  return (
    <section className="card">
      <h2>{isNew ? '予定を追加' : '予定を直す'}</h2>
      <div className="row">
        {PRESETS.map((p) => (
          <button key={p} className={`chip ${b.title === p ? 'on' : ''}`} onClick={() => setB({ ...b, title: p })}>
            {p}
          </button>
        ))}
      </div>
      <label>
        名前
        <input value={b.title} onChange={(e) => setB({ ...b, title: e.target.value })} placeholder="例：スイミング" />
      </label>
      <div className="grid2">
        <label>
          はじまり
          <input
            type="time"
            step={300}
            value={timeValue(b.start)}
            onChange={(e) => {
              const m = parseTime(e.target.value);
              if (m !== null) setB({ ...b, start: m });
            }}
          />
        </label>
        <label>
          おわり
          <input
            type="time"
            step={300}
            value={timeValue(b.end)}
            onChange={(e) => {
              const m = parseTime(e.target.value);
              if (m !== null) setB({ ...b, end: m });
            }}
          />
        </label>
      </div>
      {b.end <= b.start && <p className="warn">おわりの時刻を、はじまりより後にしてください。</p>}

      <div className="row">
        <button className={`chip ${mode === 'weekly' ? 'on' : ''}`} onClick={() => setMode('weekly')}>
          毎週
        </button>
        <button className={`chip ${mode === 'once' ? 'on' : ''}`} onClick={() => setMode('once')}>
          1日だけ
        </button>
      </div>
      {mode === 'weekly' ? (
        <div className="row">
          {ORDER.map((wd) => (
            <button key={wd} className={`chip day ${b.weekdays.includes(wd) ? 'on' : ''}`} onClick={() => toggleDay(wd)}>
              {WEEKDAYS[wd]}
            </button>
          ))}
        </div>
      ) : (
        <input type="date" value={b.date ?? ''} onChange={(e) => setB({ ...b, date: e.target.value || undefined })} />
      )}

      {isNew &&
        others.map((k) => (
          <label key={k.id} className="check">
            <input
              type="checkbox"
              checked={copyTo.includes(k.id)}
              onChange={(e) => setCopyTo(e.target.checked ? [...copyTo, k.id] : copyTo.filter((x) => x !== k.id))}
            />
            {k.name}にも同じ予定を入れる
          </label>
        ))}

      <div className="row">
        <button className="btn" disabled={!valid} onClick={save}>
          保存
        </button>
        <button className="btn sub" onClick={onClose}>
          やめる
        </button>
        {!isNew && (
          <button
            className="btn danger small"
            onClick={() => {
              if (!confirm(`「${b.title}」を消しますか？`)) return;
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
