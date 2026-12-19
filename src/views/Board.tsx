import { useState } from 'react';

import { Sticky } from '../components/Sticky';
import { addDays, fmtDate, fmtMinutes, fmtTime, fromKey, nowMinutes, periodDays, testOnOrAfter, toKey, WEEKDAYS } from '../date';
import { advise, blocksOn, freeIntervals, isOverdue, newId, progress, room, subjectColor, sumFree, worst } from '../logic';
import { del, put, useApp } from '../store';
import type { Piece } from '../types';

/** 15分あたりの高さ（px） */
const ROW = 14;
const STEP = 15;
const CHUNKS = [15, 30, 45, 60, 90];

type Selection = { kind: 'task'; taskId: string; chunk: number } | { kind: 'piece'; pieceId: string; moving: boolean } | null;

/** 計画：宿題の付箋を、空いている時間に貼る */
export function Board() {
  const { data, kid, now, apply } = useApp();
  const today = toKey(now);
  const [test, setTest] = useState(() => testOnOrAfter(data.settings.testDate, today));
  const [sel, setSel] = useState<Selection>(null);
  const [message, setMessage] = useState('');

  const { dayStart, dayEnd } = data.settings;
  const days = periodDays(test);
  const height = ((dayEnd - dayStart) / STEP) * ROW;
  const advice = advise(data, kid.id, now);

  const tasks = data.tasks
    .filter((t) => t.kidId === kid.id)
    .map((t) => ({ t, pr: progress(t, data.pieces) }))
    .filter(({ pr }) => pr.unplaced > 0)
    .sort((a, b) => a.t.due.localeCompare(b.t.due) || a.t.issued.localeCompare(b.t.issued));

  const selTask = sel?.kind === 'task' ? tasks.find(({ t }) => t.id === sel.taskId) : undefined;
  const selPiece = sel?.kind === 'piece' ? data.pieces.find((p) => p.id === sel.pieceId) : undefined;
  const pieceTask = selPiece && data.tasks.find((t) => t.id === selPiece.taskId);
  // 付箋を選んでいるときは、その宿題ができる日（出た日〜締め切り）を目立たせる
  const focus = selTask?.t ?? (sel?.kind === 'piece' && sel.moving ? pieceTask : undefined);

  const pickTask = (taskId: string, unplaced: number) => {
    setMessage('');
    if (sel?.kind === 'task' && sel.taskId === taskId) return setSel(null);
    setSel({ kind: 'task', taskId, chunk: Math.min(unplaced, 30) });
  };

  const tapDay = (date: string, y: number) => {
    const at = dayStart + Math.floor(y / ROW) * STEP;
    if (sel?.kind === 'task' && selTask) {
      const r = room(freeIntervals(data, kid.id, date, true), at);
      if (r === 0) return setMessage('そこには予定があるので貼れません。白いところをタップしてね。');
      const minutes = Math.min(sel.chunk, r, selTask.pr.unplaced);
      const piece: Piece = { id: newId(), kidId: kid.id, taskId: selTask.t.id, date, start: at, minutes, status: 'planned' };
      apply([put('pieces', piece)]);
      const left = selTask.pr.unplaced - minutes;
      setMessage(
        minutes < sel.chunk && left > 0
          ? `${fmtMinutes(minutes)}だけ貼れました（次の予定にぶつかるため）。残り ${fmtMinutes(left)}。`
          : left > 0
            ? `貼りました。残り ${fmtMinutes(left)}。`
            : '全部貼れました！',
      );
      setSel(left > 0 ? { ...sel, chunk: Math.min(sel.chunk, left) } : null);
      return;
    }
    if (sel?.kind === 'piece' && sel.moving && selPiece) {
      const r = room(freeIntervals(data, kid.id, date, true, selPiece.id), at);
      if (r === 0) return setMessage('そこには予定があるので動かせません。');
      const minutes = Math.min(selPiece.minutes, r);
      apply([put('pieces', { ...selPiece, date, start: at, minutes })]);
      setMessage(minutes < selPiece.minutes ? `${fmtMinutes(minutes)}だけ動かしました。残りは付箋置き場にもどりました。` : '動かしました。');
      setSel(null);
      return;
    }
    setSel(null);
    setMessage('');
  };

  return (
    <div className="board">
      <div className="period">
        <button className="btn sub small" onClick={() => setTest(addDays(test, -14))}>
          ◀ 前
        </button>
        <div className="period-title">
          {fmtDate(days[0])}〜{fmtDate(test)}
          <span className="muted">（テスト {fmtDate(test)}）</span>
        </div>
        <button className="btn sub small" onClick={() => setTest(addDays(test, 14))}>
          次 ▶
        </button>
      </div>

      {/* 付箋置き場 */}
      <section className="tray">
        {tasks.length === 0 ? (
          <p className="muted">貼っていない宿題はありません。宿題は「宿題」タブで登録できます。</p>
        ) : (
          tasks.map(({ t, pr }) => (
            <Sticky
              key={t.id}
              task={t}
              minutes={pr.unplaced}
              level={worst(advice.get(t.id) ?? [])}
              selected={sel?.kind === 'task' && sel.taskId === t.id}
              onClick={() => pickTask(t.id, pr.unplaced)}
            />
          ))
        )}
      </section>

      {/* 選んでいるものの操作 */}
      {(sel || message) && (
        <section className="actionbar">
          {sel?.kind === 'task' && selTask && (
            <>
              <div>
                <b>{selTask.t.title}</b>：何分貼る？
                <span className="muted">（締め切り {fmtDate(selTask.t.due)}）</span>
              </div>
              <div className="row">
                {[...CHUNKS.filter((c) => c < selTask.pr.unplaced), selTask.pr.unplaced].map((c, i, list) => (
                  <button
                    key={c}
                    className={`chip ${sel.chunk === c ? 'on' : ''}`}
                    onClick={() => setSel({ ...sel, chunk: c })}>
                    {i === list.length - 1 ? `全部（${fmtMinutes(c)}）` : fmtMinutes(c)}
                  </button>
                ))}
              </div>
              {(advice.get(selTask.t.id) ?? []).map((a, i) => (
                <p key={i} className={`advice ${a.level}`}>
                  {a.text}
                </p>
              ))}
              <p className="hint">時間割の白いところをタップすると、そこから貼れます。</p>
            </>
          )}
          {sel?.kind === 'piece' && selPiece && pieceTask && (
            <PieceActions
              piece={selPiece}
              title={`${pieceTask.subject}：${pieceTask.title}`}
              moving={sel.moving}
              onDone={(status) => {
                apply([put('pieces', { ...selPiece, status })]);
                setSel(null);
                setMessage(status === 'done' ? 'よくできました！' : '');
              }}
              onMove={() => setSel({ ...sel, moving: true })}
              onRemove={() => {
                apply([del('pieces', selPiece.id)]);
                setSel(null);
                setMessage('はがして付箋置き場にもどしました。');
              }}
            />
          )}
          {message && <p className="message">{message}</p>}
          {sel && (
            <button className="btn sub small" onClick={() => setSel(null)}>
              やめる
            </button>
          )}
        </section>
      )}

      {/* 2週間の時間割 */}
      <div className="grid-scroll">
        <div className="grid" style={{ gridTemplateColumns: `44px repeat(${days.length}, minmax(76px, 1fr))` }}>
          <div className="corner" />
          {days.map((d) => {
            const free = sumFree(freeIntervals(data, kid.id, d, true), d === today ? nowMinutes(now) : 0);
            const wd = fromKey(d).getDay();
            return (
              <div
                key={d}
                className={`dayhead ${d === today ? 'today' : ''} ${wd === 0 ? 'sun' : wd === 6 ? 'sat' : ''} ${focus && (d < focus.issued || d > focus.due) ? 'out' : ''}`}>
                <div>
                  {fromKey(d).getMonth() + 1}/{fromKey(d).getDate()}({WEEKDAYS[wd]})
                </div>
                <div className="tags">
                  {d === test && <span className="tag test">テスト</span>}
                  {focus && d === focus.due && <span className="tag due">〆切</span>}
                  {focus && d === focus.issued && <span className="tag issued">出る日</span>}
                </div>
                <div className="free">{d < today ? '' : `空き ${fmtMinutes(free)}`}</div>
              </div>
            );
          })}

          <div className="axis" style={{ height }}>
            {Array.from({ length: (dayEnd - dayStart) / 60 + 1 }, (_, i) => dayStart + i * 60)
              .filter((m) => m < dayEnd)
              .map((m) => (
                <div key={m} className="hour" style={{ top: ((m - dayStart) / STEP) * ROW }}>
                  {fmtTime(m)}
                </div>
              ))}
          </div>

          {days.map((d) => (
            <div
              key={d}
              className={`day ${d === today ? 'today' : ''} ${focus && (d < focus.issued || d > focus.due) ? 'out' : ''} ${sel?.kind === 'task' || (sel?.kind === 'piece' && sel.moving) ? 'placing' : ''}`}
              style={{ height, backgroundSize: `100% ${ROW * 4}px` }}
              onClick={(e) => tapDay(d, e.clientY - e.currentTarget.getBoundingClientRect().top)}>
              {blocksOn(data.blocks, kid.id, d).map((b) => (
                <div
                  key={b.id}
                  className="block"
                  style={{
                    top: ((Math.max(b.start, dayStart) - dayStart) / STEP) * ROW,
                    height: ((Math.min(b.end, dayEnd) - Math.max(b.start, dayStart)) / STEP) * ROW,
                  }}>
                  {b.title}
                </div>
              ))}
              {data.pieces
                .filter((p) => p.kidId === kid.id && p.date === d)
                .map((p) => {
                  const t = data.tasks.find((x) => x.id === p.taskId);
                  const late = t && d > t.due;
                  return (
                    <button
                      key={p.id}
                      className={`piece ${p.status} ${isOverdue(p, now) ? 'overdue' : ''} ${late ? 'late' : ''} ${sel?.kind === 'piece' && sel.pieceId === p.id ? 'selected' : ''}`}
                      style={{
                        top: ((p.start - dayStart) / STEP) * ROW,
                        height: (p.minutes / STEP) * ROW - 2,
                        background: subjectColor(t?.subject ?? ''),
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setMessage('');
                        setSel({ kind: 'piece', pieceId: p.id, moving: false });
                      }}>
                      {p.status === 'done' && '✓ '}
                      {t ? `${t.subject} ${t.title}` : '（消えた宿題）'}
                    </button>
                  );
                })}
              {d === today && nowMinutes(now) >= dayStart && nowMinutes(now) < dayEnd && (
                <div className="nowline" style={{ top: ((nowMinutes(now) - dayStart) / STEP) * ROW }} />
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function PieceActions({
  piece,
  title,
  moving,
  onDone,
  onMove,
  onRemove,
}: {
  piece: Piece;
  title: string;
  moving: boolean;
  onDone: (status: Piece['status']) => void;
  onMove: () => void;
  onRemove: () => void;
}) {
  return (
    <>
      <div>
        <b>{title}</b>
        <span className="muted">
          （{fmtDate(piece.date)} {fmtTime(piece.start)}〜{fmtTime(piece.start + piece.minutes)}）
        </span>
      </div>
      {moving ? (
        <p className="hint">動かす先の、白いところをタップしてね。</p>
      ) : (
        <div className="row">
          {piece.status === 'planned' ? (
            <button className="btn" onClick={() => onDone('done')}>
              ✓ できた
            </button>
          ) : (
            <button className="btn sub" onClick={() => onDone('planned')}>
              まだできていない
            </button>
          )}
          <button className="btn sub" onClick={onMove}>
            動かす
          </button>
          <button className="btn sub" onClick={onRemove}>
            はがす
          </button>
        </div>
      )}
    </>
  );
}
