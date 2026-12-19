import { useState } from 'react';

import { ResultBadge, Review } from '../components/Review';
import { Sticky } from '../components/Sticky';
import { fmtDate, fmtMinutes, fmtTime, fromKey, nowMinutes, parseTime, timeValue, toKey, WEEKDAYS } from '../date';
import { blockLabel, blocksOn, blockTime, followingTest, lessonNo, nextTest, periodOf, prevTest, testName } from '../schedule';
import { advise, freeIntervals, isOverdue, newId, progress, remainingBefore, RESULTS, room, subjectColor, sumFree, worst } from '../logic';
import { del, put, useApp } from '../store';
import type { Block, Piece, Task } from '../types';

/** 15分あたりの高さ（px） */
const ROW = 14;
const STEP = 15;
const CHUNKS = [15, 30, 45, 60, 90];

type Selection =
  | { kind: 'task'; taskId: string; chunk: number }
  | { kind: 'piece'; pieceId: string; moving: boolean }
  | { kind: 'block'; blockId: string; date: string }
  | null;

/** 計画：宿題の付箋を、空いている時間に貼る */
export function Board() {
  const { data, kid, now, apply } = useApp();
  const today = toKey(now);
  const [test, setTest] = useState(() => nextTest(data, kid.id, today));
  const [sel, setSel] = useState<Selection>(null);
  const [message, setMessage] = useState('');

  const { dayStart, dayEnd } = data.settings;
  const days = periodOf(data, kid.id, test);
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

  const selBlock = sel?.kind === 'block' ? data.blocks.find((b) => b.id === sel.blockId) : undefined;
  const testTitle = (date: string) => {
    const b = blocksOn(data.blocks, kid.id, date).find((x) => x.test);
    return b ? testName(b) : 'テスト';
  };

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
        <button className="btn sub small" onClick={() => setTest(prevTest(data, kid.id, test))}>
          ◀ 前
        </button>
        <div className="period-title">
          {fmtDate(days[0])}〜{fmtDate(test)}
          <span className="muted">（{testTitle(test)} {fmtDate(test)}）</span>
        </div>
        <button className="btn sub small" onClick={() => setTest(followingTest(data, kid.id, test))}>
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
              task={pieceTask}
              remainingBefore={remainingBefore(pieceTask, data.pieces, selPiece)}
              canReview={selPiece.date <= today}
              moving={sel.moving}
              onReview={(p) => {
                apply([put('pieces', p)]);
                setSel(null);
                setMessage(
                  p.status === 'planned'
                    ? 'ふりかえりを取り消しました。'
                    : p.status === 'partial' || p.status === 'skipped'
                      ? '残りは付箋置き場にもどしました。貼り直そう。'
                      : 'よくできました！',
                );
              }}
              onMove={() => setSel({ ...sel, moving: true })}
              onRemove={() => {
                apply([del('pieces', selPiece.id)]);
                setSel(null);
                setMessage('はがして付箋置き場にもどしました。');
              }}
            />
          )}
          {sel?.kind === 'block' && selBlock && (
            <BlockActions
              block={selBlock}
              date={sel.date}
              onSave={(b, text) => {
                apply([put('blocks', b)]);
                setSel(null);
                setMessage(text);
              }}
              onDelete={() => {
                apply([del('blocks', selBlock.id)]);
                setSel(null);
                setMessage('予定を消しました。');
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
                  {blocksOn(data.blocks, kid.id, d)
                    .filter((b) => b.test)
                    .map((b) => (
                      <span key={b.id} className="tag test">
                        {testName(b)}
                      </span>
                    ))}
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
                  className={`block ${b.test ? 'test' : ''} ${b.lesson ? 'lesson' : ''} ${sel?.kind === 'block' && sel.blockId === b.id && sel.date === d ? 'selected' : ''}`}
                  onClick={(e) => {
                    // 付箋を貼ろうとしているときは、日のタップとして扱う（予定の上には貼れないと案内する）
                    if (sel?.kind === 'task' || (sel?.kind === 'piece' && sel.moving)) return;
                    e.stopPropagation();
                    setMessage('');
                    setSel({ kind: 'block', blockId: b.id, date: d });
                  }}
                  style={blockStyle(blockTime(b, d), dayStart, dayEnd)}>
                  {b.overrides?.[d] && '⏱ '}
                  {blockLabel(b, d)}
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
                      {p.status !== 'planned' && `${RESULTS.find((r) => r.status === p.status)?.icon ?? ''} `}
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
  task,
  remainingBefore,
  canReview,
  moving,
  onReview,
  onMove,
  onRemove,
}: {
  piece: Piece;
  task: Task;
  remainingBefore: number;
  /** 今日より前の付箋だけ、ふりかえれる */
  canReview: boolean;
  moving: boolean;
  onReview: (p: Piece) => void;
  onMove: () => void;
  onRemove: () => void;
}) {
  const [reviewing, setReviewing] = useState(false);
  const planned = piece.status === 'planned';
  return (
    <>
      <div>
        <b>
          {task.subject}：{task.title}
        </b>
        <span className="muted">
          （{fmtDate(piece.date)} {fmtTime(piece.start)}〜{fmtTime(piece.start + piece.minutes)}）
        </span>
      </div>
      {moving ? (
        <p className="hint">動かす先の、白いところをタップしてね。</p>
      ) : (
        <>
          {canReview && (planned || reviewing) && (
            <Review piece={piece} remainingBefore={remainingBefore} onSave={onReview} />
          )}
          {!planned && !reviewing && (
            <div className="row">
              <ResultBadge piece={piece} />
              <button className="link" onClick={() => setReviewing(true)}>
                なおす
              </button>
              <button className="link" onClick={() => onReview({ ...piece, status: 'planned', actual: undefined, left: undefined })}>
                ふりかえりを取り消す
              </button>
            </div>
          )}
          {planned && (
            <div className="row">
              <button className="btn sub" onClick={onMove}>
                動かす
              </button>
              <button className="btn sub" onClick={onRemove}>
                はがす
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}

/** 時間割の上の予定の位置 */
function blockStyle(t: { start: number; end: number }, dayStart: number, dayEnd: number) {
  const top = Math.max(t.start, dayStart);
  return {
    top: ((top - dayStart) / STEP) * ROW,
    height: Math.max(0, ((Math.min(t.end, dayEnd) - top) / STEP) * ROW),
  };
}

/** 時間割の予定をタップしたとき：この日だけ時間を変える・休み・授業の回を直す */
function BlockActions({
  block,
  date,
  onSave,
  onDelete,
}: {
  block: Block;
  date: string;
  onSave: (b: Block, message: string) => void;
  onDelete: () => void;
}) {
  const time = blockTime(block, date);
  const [start, setStart] = useState(time.start);
  const [end, setEnd] = useState(time.end);
  const current = lessonNo(block, date);
  const [no, setNo] = useState(current ?? 1);
  const once = !!block.date;
  const overridden = !!block.overrides?.[date];

  const saveTime = () => {
    if (once) return onSave({ ...block, start, end }, '時間を変えました。');
    const overrides = { ...block.overrides, [date]: { start, end } };
    onSave({ ...block, overrides }, `${fmtDate(date)}だけ ${fmtTime(start)}〜${fmtTime(end)} にしました。`);
  };
  const resetTime = () => {
    const overrides = { ...block.overrides };
    delete overrides[date];
    onSave({ ...block, overrides }, 'いつもの時間にもどしました。');
  };

  return (
    <>
      <div>
        <b>{blockLabel(block, date)}</b>
        <span className="muted">
          （{fmtDate(date)} {fmtTime(time.start)}〜{fmtTime(time.end)}
          {overridden && `・いつもは ${fmtTime(block.start)}〜${fmtTime(block.end)}`}）
        </span>
      </div>
      <div className="row">
        <span>{once ? '時間を変える' : 'この日だけ'}</span>
        <input type="time" step={300} className="time-input" value={timeValue(start)} onChange={(e) => setStart(parseTime(e.target.value) ?? start)} />
        <span>〜</span>
        <input type="time" step={300} className="time-input" value={timeValue(end)} onChange={(e) => setEnd(parseTime(e.target.value) ?? end)} />
        <button className="btn sub" disabled={end <= start || (start === time.start && end === time.end)} onClick={saveTime}>
          変える
        </button>
        {overridden && (
          <button className="link" onClick={resetTime}>
            いつもの時間にもどす
          </button>
        )}
      </div>
      <div className="row">
        {once ? (
          <button className="btn danger small" onClick={() => confirm('この予定を消しますか？') && onDelete()}>
            この予定を消す
          </button>
        ) : (
          <button
            className="btn sub"
            onClick={() =>
              onSave(
                { ...block, skips: [...(block.skips ?? []), date] },
                `${fmtDate(date)}を休みにしました。${block.lesson ? 'このあとの授業の回は1つずつずれます。' : ''}予定タブで元にもどせます。`,
              )
            }>
            この日は休み（消す）
          </button>
        )}
      </div>
      {block.lesson && (
        <div className="row">
          <span>この日を 第</span>
          <input
            type="number"
            inputMode="numeric"
            className="no-input"
            value={no}
            min={1}
            onChange={(e) => setNo(Math.max(1, Number(e.target.value) || 1))}
          />
          <span>回にする</span>
          <button
            className="btn sub"
            disabled={no === current}
            onClick={() =>
              onSave(
                {
                  ...block,
                  lesson: {
                    ...block.lesson!,
                    anchors: [...block.lesson!.anchors.filter((a) => a.date !== date), { date, no }].sort((a, b) =>
                      a.date.localeCompare(b.date),
                    ),
                  },
                },
                `${fmtDate(date)}を第${no}回にしました。このあとの回もここから数えます。`,
              )
            }>
            直す
          </button>
        </div>
      )}
    </>
  );
}
