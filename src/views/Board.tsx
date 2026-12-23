import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { NumberInput } from '../components/NumberInput';
import { ResultBadge, Review } from '../components/Review';
import { Sticky } from '../components/Sticky';
import { fmtDate, fmtMinutes, fmtTime, fromKey, nowMinutes, parseTime, timeValue, toKey, WEEKDAYS } from '../date';
import { blockLabel, blocksOn, blockTime, followingTest, lessonNoFor, nextTest, periodOf, prevTest, subjectsOf, testName } from '../schedule';
import { advise, freeIntervals, placeIntervals, snapStart, isOverdue, newId, progress, remainingBefore, RESULTS, room, subjectColor, sumFree, worst } from '../logic';
import { del, put, useApp } from '../store';
import type { Block, Piece, Task } from '../types';

/** 15分あたりの高さ（px） */
/** 15分の高さ（大きさ1のとき） */
const ROW = 14;
/** 1日の列の幅（大きさ1のとき） */
const COL = 76;
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 3;
const ZOOM_KEY = 'study-board:zoom';
const clampZoom = (z: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z * 100) / 100));
const STEP = 15;
const CHUNKS = [15, 30, 45, 60, 90];

type Selection =
  | { kind: 'task'; taskId: string; chunk: number }
  | { kind: 'piece'; pieceId: string; moving: boolean }
  | { kind: 'block'; blockId: string; date: string }
  /** 予定をコピーして、ほかの日に貼る（sameTime=同じ時刻に入れる） */
  | { kind: 'copy'; blockId: string; date: string; sameTime: boolean }
  | null;

/** 計画：宿題の付箋を、空いている時間に貼る */
export function Board() {
  const { data, kid, now, apply } = useApp();
  const today = toKey(now);
  const [test, setTest] = useState(() => nextTest(data, kid.id, today));
  const [sel, setSel] = useState<Selection>(null);
  const [message, setMessage] = useState('');

  const { dayStart, dayEnd } = data.settings;
  // 時間割の大きさ（ピンチやボタンで変える。この端末に覚えておく）
  const [zoom, setZoom] = useState(() => clampZoom(Number(localStorage.getItem(ZOOM_KEY)) || 1));
  useEffect(() => localStorage.setItem(ZOOM_KEY, String(zoom)), [zoom]);
  const row = ROW * zoom;
  const days = periodOf(data, kid.id, test);
  const height = ((dayEnd - dayStart) / STEP) * row;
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

  const selBlock = sel?.kind === 'block' || sel?.kind === 'copy' ? data.blocks.find((b) => b.id === sel.blockId) : undefined;
  const testTitle = (date: string) => {
    const b = blocksOn(data.blocks, kid.id, date).find((x) => x.test);
    return b ? testName(b) : 'テスト';
  };

  const pickTask = (taskId: string, unplaced: number) => {
    setMessage('');
    if (sel?.kind === 'task' && sel.taskId === taskId) return setSel(null);
    setSel({ kind: 'task', taskId, chunk: Math.min(unplaced, 30) });
  };

  /** 宿題ごと消す（貼ってある付箋とふりかえりも消える）。確かめてから消す */
  const deleteTask = (task: Task) => {
    const pieces = data.pieces.filter((p) => p.taskId === task.id);
    const placed = pieces.length > 0 ? `\n貼ってある付箋（${pieces.length}枚）とふりかえりも消えます。` : '';
    if (!confirm(`「${task.subject}：${task.title}」の宿題を消しますか？${placed}`)) return;
    // 塾の授業から自動で作った宿題は、また作られないように「消した」印を残す
    apply([task.auto ? put('tasks', { ...task, deleted: true }) : del('tasks', task.id), ...pieces.map((p) => del('pieces', p.id))]);
    setSel(null);
    setMessage(`「${task.title}」を消しました。`);
  };

  /** 付箋を動かす（はみ出す分は付箋置き場にもどる） */
  const movePiece = (piece: Piece, date: string, rawAt: number) => {
    const list = placeIntervals(data, kid.id, date, rawAt, piece.id);
    const at = snapStart(list, rawAt);
    const r = room(list, at);
    if (r === 0) return setMessage('そこにはもう付箋が貼ってあります。ほかのところをタップしてね。');
    const minutes = Math.min(piece.minutes, r);
    apply([put('pieces', { ...piece, date, start: at, minutes })]);
    setMessage(minutes < piece.minutes ? `${fmtMinutes(minutes)}だけ動かしました。残りは付箋置き場にもどりました。` : '貼り替えました。');
    setSel(null);
  };

  /** 動かす先の時刻（となりにくっつけたあと）。貼れないところなら null */
  const dropAt = (pieceId: string, date: string, rawAt: number): number | null => {
    const list = placeIntervals(data, kid.id, date, rawAt, pieceId);
    const at = snapStart(list, rawAt);
    return room(list, at) > 0 ? at : null;
  };

  // ---- 長押しで付箋を浮かせて、指を離したところに貼り替える
  // off：つかんだところと付箋の上のはしの差。付箋の上のはしの位置に貼る。target：貼られる時刻の表示
  const [drag, setDrag] = useState<{ pieceId: string; x: number; y: number; off: number; target: string } | null>(null);
  const press = useRef<{ timer: number; x: number; y: number; off: number } | null>(null);
  const dragging = useRef(false);
  const dragOff = useRef(0);
  const skipClick = useRef(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const latest = useRef({ movePiece, dropAt, pieces: data.pieces, dayStart, row });
  useEffect(() => {
    latest.current = { movePiece, dropAt, pieces: data.pieces, dayStart, row };
  });
  // ドラッグ中は画面がスクロールしないようにする
  useEffect(() => {
    const stop = (e: TouchEvent) => {
      if (dragging.current) e.preventDefault();
    };
    document.addEventListener('touchmove', stop, { passive: false });
    return () => document.removeEventListener('touchmove', stop);
  }, []);
  const dragId = drag?.pieceId;
  useEffect(() => {
    if (!dragId) return;
    // 指の位置から、付箋の上のはしが来る日と時刻
    const spot = (e: PointerEvent, off: number) => {
      const { dayStart: ds, row: rw } = latest.current;
      const day = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('.day');
      if (!day?.dataset.date) return null;
      const at = ds + Math.floor((e.clientY - off - day.getBoundingClientRect().top) / rw + 0.5) * STEP;
      return { date: day.dataset.date, at };
    };
    const off = dragOff.current;
    const move = (e: PointerEvent) => {
      const s = spot(e, off);
      const at = s && latest.current.dropAt(dragId, s.date, s.at);
      setDrag({ pieceId: dragId, x: e.clientX, y: e.clientY, off, target: s ? (at !== null && at !== undefined ? `→ ${fmtDate(s.date)} ${fmtTime(at)}〜` : 'ここには貼れません') : '' });
      // 時間割のはしに来たら、スクロールする
      const g = gridRef.current;
      if (g) {
        const r = g.getBoundingClientRect();
        if (e.clientY > r.bottom - 40) g.scrollTop += 14;
        else if (e.clientY < r.top + 70) g.scrollTop -= 14;
        if (e.clientX > r.right - 30) g.scrollLeft += 14;
        else if (e.clientX < r.left + 60) g.scrollLeft -= 14;
      }
    };
    const up = (e: PointerEvent) => {
      dragging.current = false;
      setDrag(null);
      const { movePiece: mv, pieces } = latest.current;
      const piece = pieces.find((p) => p.id === dragId);
      const s = spot(e, off);
      if (!piece) return;
      if (!s) {
        // 時間割の外で離したときは、タップで貼る形にする
        setSel({ kind: 'piece', pieceId: piece.id, moving: true });
        return setMessage('貼りたいところをタップしてね。');
      }
      mv(piece, s.date, s.at);
    };
    const cancel = () => {
      dragging.current = false;
      setDrag(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
    };
  }, [dragId]);

  // ---- 2本指でつまむ・広げる（ピンチ）で、時間割を小さく・大きくする
  const pinch = useRef<{ dist: number; zoom: number; cx: number; cy: number; x: number; y: number } | null>(null);
  const anchor = useRef<{ x: number; y: number; cx: number; cy: number; ratio: number } | null>(null);
  const zoomNow = useRef(zoom);
  useEffect(() => {
    zoomNow.current = zoom;
  });
  useEffect(() => {
    const g = gridRef.current;
    if (!g) return;
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const start = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      // 長押しの途中なら、やめる
      if (press.current) clearTimeout(press.current.timer);
      press.current = null;
      const r = g.getBoundingClientRect();
      const cx = (e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left;
      const cy = (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top;
      pinch.current = { dist: dist(e.touches), zoom: zoomNow.current, cx, cy, x: g.scrollLeft + cx, y: g.scrollTop + cy };
    };
    const move = (e: TouchEvent) => {
      const p = pinch.current;
      if (!p || e.touches.length !== 2) return;
      e.preventDefault();
      const z = clampZoom((p.zoom * dist(e.touches)) / p.dist);
      // 指の真ん中にあったところが、同じ場所に見えるようにスクロールを合わせる（描きかえたあと）
      anchor.current = { x: p.x, y: p.y, cx: p.cx, cy: p.cy, ratio: z / p.zoom };
      setZoom(z);
    };
    const end = (e: TouchEvent) => {
      if (e.touches.length < 2) pinch.current = null;
    };
    // Safari の画面全体の拡大を止める
    const gesture = (e: Event) => e.preventDefault();
    g.addEventListener('touchstart', start, { passive: true });
    g.addEventListener('touchmove', move, { passive: false });
    g.addEventListener('touchend', end);
    g.addEventListener('touchcancel', end);
    g.addEventListener('gesturestart', gesture);
    g.addEventListener('gesturechange', gesture);
    return () => {
      g.removeEventListener('touchstart', start);
      g.removeEventListener('touchmove', move);
      g.removeEventListener('touchend', end);
      g.removeEventListener('touchcancel', end);
      g.removeEventListener('gesturestart', gesture);
      g.removeEventListener('gesturechange', gesture);
    };
  }, []);
  useLayoutEffect(() => {
    const a = anchor.current;
    const g = gridRef.current;
    if (!a || !g) return;
    anchor.current = null;
    g.scrollLeft = a.x * a.ratio - a.cx;
    g.scrollTop = a.y * a.ratio - a.cy;
  }, [zoom]);
  // ボタンで変えるときは、見えている真ん中を中心にする
  const zoomBy = (f: number) => {
    const g = gridRef.current;
    const z = clampZoom(f === 0 ? 1 : zoom * f);
    if (g) anchor.current = { x: g.scrollLeft + g.clientWidth / 2, y: g.scrollTop + g.clientHeight / 2, cx: g.clientWidth / 2, cy: g.clientHeight / 2, ratio: z / zoom };
    setZoom(z);
  };

  const pressStart = (p: Piece, e: React.PointerEvent) => {
    if (e.button > 0 || !e.isPrimary || p.status !== 'planned') return;
    const { clientX: x, clientY: y } = e;
    const off = y - e.currentTarget.getBoundingClientRect().top;
    press.current = {
      x,
      y,
      off,
      timer: window.setTimeout(() => {
        press.current = null;
        dragging.current = true;
        skipClick.current = true;
        navigator.vibrate?.(30);
        // 時間割の上に何か出すと、時間割がずれて指とずれるので、ここでは出さない
        dragOff.current = off;
        setDrag({ pieceId: p.id, x, y, off, target: '指を動かして、貼りたいところで離してね' });
      }, 450),
    };
  };
  const pressMove = (e: React.PointerEvent) => {
    const pr = press.current;
    if (pr && Math.hypot(e.clientX - pr.x, e.clientY - pr.y) > 10) {
      clearTimeout(pr.timer);
      press.current = null;
    }
  };
  const pressEnd = () => {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  };

  /** コピーした予定を、その日だけの予定として貼る */
  const pasteBlock = (src: Block, srcDate: string, date: string, at: number, sameTime: boolean) => {
    const t = blockTime(src, srcDate);
    const start = sameTime ? t.start : at;
    const end = Math.min(start + (t.end - t.start), 24 * 60);
    const copy: Block = {
      id: newId(),
      kidId: src.kidId,
      title: src.title,
      start,
      end,
      weekdays: [],
      date,
      // 塾の授業は「特別授業」として入れる（回は数えない・毎回の宿題は作らない）
      lesson: src.lesson ? { kind: 'special', name: src.lesson.name, anchors: [] } : undefined,
      test: src.test,
    };
    apply([put('blocks', copy)]);
    setMessage(`${fmtDate(date)} ${fmtTime(start)}〜${fmtTime(end)} にコピーしました。続けてほかの日もタップできます。`);
  };

  const tapDay = (date: string, y: number) => {
    const at = dayStart + Math.floor(y / row) * STEP;
    if (sel?.kind === 'copy' && selBlock) return pasteBlock(selBlock, sel.date, date, at, sel.sameTime);
    if (sel?.kind === 'task' && selTask) {
      const list = placeIntervals(data, kid.id, date, at);
      // 前の付箋との間が15分より短ければ、くっつける
      const start = snapStart(list, at);
      const r = room(list, start);
      if (r === 0) return setMessage('そこにはもう付箋が貼ってあります。ほかのところをタップしてね。');
      const minutes = Math.min(sel.chunk, r, selTask.pr.unplaced);
      const piece: Piece = { id: newId(), kidId: kid.id, taskId: selTask.t.id, date, start, minutes, status: 'planned' };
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
    if (sel?.kind === 'piece' && sel.moving && selPiece) return movePiece(selPiece, date, at);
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
        <div className="zoom" title="2本指でつまんでも変えられます">
          <button className="btn sub small" disabled={zoom <= ZOOM_MIN} onClick={() => zoomBy(1 / 1.25)} aria-label="小さく">
            −
          </button>
          <button className="btn sub small zoom-reset" disabled={zoom === 1} onClick={() => zoomBy(0)}>
            {Math.round(zoom * 100)}%
          </button>
          <button className="btn sub small" disabled={zoom >= ZOOM_MAX} onClick={() => zoomBy(1.25)} aria-label="大きく">
            ＋
          </button>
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
              <p className="hint">時間割をタップすると、そこから貼れます（予定の上にも貼れます）。</p>
              <div className="row">
                <button className="btn danger small" onClick={() => deleteTask(selTask.t)}>
                  この宿題を消す
                </button>
              </div>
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
              onDeleteTask={() => deleteTask(pieceTask)}
            />
          )}
          {sel?.kind === 'block' && selBlock && (
            <BlockActions
              block={selBlock}
              blocks={data.blocks}
              date={sel.date}
              onSave={(b, text) => {
                apply([put('blocks', b)]);
                setSel(null);
                setMessage(text);
              }}
              onSaveMany={(list, text) => {
                apply(list.map((b) => put('blocks', b)));
                setSel(null);
                setMessage(text);
              }}
              onDelete={() => {
                apply([del('blocks', selBlock.id)]);
                setSel(null);
                setMessage('予定を消しました。');
              }}
              onCopy={() => {
                setSel({ kind: 'copy', blockId: selBlock.id, date: sel.date, sameTime: true });
                setMessage('');
              }}
            />
          )}
          {sel?.kind === 'copy' && selBlock && (
            <>
              <div>
                <b>「{blockLabel(selBlock, sel.date, data.blocks)}」をコピー</b>
                <span className="muted">：コピーしたい日をタップしてね（何日でも続けて貼れます）</span>
              </div>
              <div className="row">
                <button className={`chip ${sel.sameTime ? 'on' : ''}`} onClick={() => setSel({ ...sel, sameTime: true })}>
                  同じ時刻（{fmtTime(blockTime(selBlock, sel.date).start)}〜）に入れる
                </button>
                <button className={`chip ${!sel.sameTime ? 'on' : ''}`} onClick={() => setSel({ ...sel, sameTime: false })}>
                  タップした時刻に入れる
                </button>
              </div>
            </>
          )}
          {message && <p className="message">{message}</p>}
          {sel && (
            <button className="btn sub small" onClick={() => setSel(null)}>
              {sel.kind === 'copy' ? 'コピーをおわる' : 'やめる'}
            </button>
          )}
        </section>
      )}

      {/* 2週間の時間割 */}
      <div className="grid-scroll" ref={gridRef}>
        <div className="grid" style={{ gridTemplateColumns: `44px repeat(${days.length}, minmax(${Math.round(COL * zoom)}px, 1fr))` }}>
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
              .filter((m) => m <= dayEnd)
              .map((m) => (
                <div key={m} className={`hour ${m === dayEnd ? 'last' : ''}`} style={{ top: ((m - dayStart) / STEP) * row }}>
                  {fmtTime(m)}
                </div>
              ))}
          </div>

          {days.map((d) => (
            <div
              key={d}
              data-date={d}
              className={`day ${d === today ? 'today' : ''} ${focus && (d < focus.issued || d > focus.due) ? 'out' : ''} ${sel?.kind === 'task' || sel?.kind === 'copy' || (sel?.kind === 'piece' && sel.moving) ? 'placing' : ''}`}
              style={{ height, backgroundSize: `100% ${row * 4}px` }}
              onClick={(e) => tapDay(d, e.clientY - e.currentTarget.getBoundingClientRect().top)}>
              {blocksOn(data.blocks, kid.id, d).map((b) => (
                <div
                  key={b.id}
                  className={`block ${b.test ? 'test' : ''} ${b.lesson ? 'lesson' : ''} ${sel?.kind === 'block' && sel.blockId === b.id && sel.date === d ? 'selected' : ''}`}
                  onClick={(e) => {
                    // 付箋を貼ろうとしているときは、日のタップとして扱う（予定の上には貼れないと案内する）
                    if (sel?.kind === 'task' || sel?.kind === 'copy' || (sel?.kind === 'piece' && sel.moving)) return;
                    e.stopPropagation();
                    setMessage('');
                    setSel({ kind: 'block', blockId: b.id, date: d });
                  }}
                  style={blockStyle(blockTime(b, d), dayStart, dayEnd, row)}>
                  {b.overrides?.[d] && '⏱ '}
                  {blockLabel(b, d, data.blocks)}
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
                      className={`piece ${p.status} ${isOverdue(p, now) ? 'overdue' : ''} ${late ? 'late' : ''} ${sel?.kind === 'piece' && sel.pieceId === p.id ? 'selected' : ''} ${drag?.pieceId === p.id ? 'lifted' : ''}`}
                      style={{
                        top: ((p.start - dayStart) / STEP) * row,
                        height: (p.minutes / STEP) * row - 2,
                        background: subjectColor(t?.subject ?? ''),
                      }}
                      onPointerDown={(e) => pressStart(p, e)}
                      onPointerMove={pressMove}
                      onPointerUp={pressEnd}
                      onPointerCancel={pressEnd}
                      onContextMenu={(e) => e.preventDefault()}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (skipClick.current) {
                          skipClick.current = false;
                          return;
                        }
                        setMessage('');
                        setSel({ kind: 'piece', pieceId: p.id, moving: false });
                      }}>
                      {p.status !== 'planned' && `${RESULTS.find((r) => r.status === p.status)?.icon ?? ''} `}
                      {t ? `${t.subject} ${t.title}` : '（消えた宿題）'}
                    </button>
                  );
                })}
              {d === today && nowMinutes(now) >= dayStart && nowMinutes(now) < dayEnd && (
                <div className="nowline" style={{ top: ((nowMinutes(now) - dayStart) / STEP) * row }} />
              )}
            </div>
          ))}
        </div>
      </div>
      {drag &&
        (() => {
          const p = data.pieces.find((x) => x.id === drag.pieceId);
          const t = p && data.tasks.find((x) => x.id === p.taskId);
          if (!p) return null;
          return (
            <div
              className="ghost"
              style={{ left: drag.x, top: drag.y - drag.off, height: Math.max(28, (p.minutes / STEP) * row), background: subjectColor(t?.subject ?? '') }}>
              {drag.target && <div className="ghost-target">{drag.target}</div>}
              {t ? `${t.subject} ${t.title}` : ''}（{fmtMinutes(p.minutes)}）
            </div>
          );
        })()}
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
  onDeleteTask,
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
  onDeleteTask: () => void;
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
        <p className="hint">動かす先をタップしてね。</p>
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
              <span className="muted small">（付箋を長押しして、そのまま動かすこともできます）</span>
              <button className="btn sub" onClick={onRemove}>
                はがす
              </button>
            </div>
          )}
          <div className="row">
            <button className="btn danger small" onClick={onDeleteTask}>
              この宿題を消す
            </button>
            <span className="muted small">（「はがす」は付箋置き場にもどすだけ。「消す」は宿題ごとなくなります）</span>
          </div>
        </>
      )}
    </>
  );
}

/** 時間割の上の予定の位置 */
function blockStyle(t: { start: number; end: number }, dayStart: number, dayEnd: number, row: number) {
  const top = Math.max(t.start, dayStart);
  return {
    top: ((top - dayStart) / STEP) * row,
    height: Math.max(0, ((Math.min(t.end, dayEnd) - top) / STEP) * row),
  };
}

/** 時間割の予定をタップしたとき：この日だけ時間を変える・休み・授業の回を直す */
function BlockActions({
  block,
  date,
  blocks,
  onSave,
  onSaveMany,
  onDelete,
  onCopy,
}: {
  block: Block;
  blocks: Block[];
  date: string;
  onSave: (b: Block, message: string) => void;
  onSaveMany: (list: Block[], message: string) => void;
  onDelete: () => void;
  onCopy: () => void;
}) {
  const time = blockTime(block, date);
  const [start, setStart] = useState(time.start);
  const [end, setEnd] = useState(time.end);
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
        <b>{blockLabel(block, date, blocks)}</b>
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
        <button className="btn sub" onClick={onCopy}>
          コピーする
        </button>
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
      {block.lesson &&
        subjectsOf(block).map((subject) => (
          <Renumber
            key={subject}
            label={block.lesson!.subjectAnchors && subjectsOf(block).length > 1 ? subject : ''}
            current={lessonNoFor(blocks, block, date, subject)}
            onSave={(no) => {
              const message = `${fmtDate(date)}の${block.lesson!.subjectAnchors ? subject : '授業'}を第${no}回にしました。このあとの回もここから数えます。`;
              const anchorsWith = (list: { date: string; no: number }[]) =>
                [...list.filter((a) => a.date !== date), { date, no }].sort((x, y) => x.date.localeCompare(y.date));
              if (!block.lesson!.subjectAnchors) return onSave({ ...block, lesson: { ...block.lesson!, anchors: anchorsWith(block.lesson!.anchors) } }, message);
              // 教科ごとに数えるときは、同じまとまりのその教科の授業すべてに入れる
              const same = blocks.filter(
                (x) => x.id === block.id || (block.termId && x.kidId === block.kidId && x.termId === block.termId && subjectsOf(x).includes(subject)),
              );
              onSaveMany(
                same.map((x) => ({
                  ...x,
                  lesson: { ...x.lesson!, subjectAnchors: { ...x.lesson!.subjectAnchors, [subject]: anchorsWith(x.lesson!.subjectAnchors?.[subject] ?? []) } },
                })),
                message,
              );
            }}
          />
        ))}
    </>
  );
}

/** 授業の回を直す（この日を第◯回にする） */
function Renumber({ label, current, onSave }: { label: string; current: number | null; onSave: (no: number) => void }) {
  const [no, setNo] = useState<number | null>(current ?? 1);
  return (
    <div className="row">
      <span>{label && `${label}：`}この日を 第</span>
      <NumberInput className="no-input" value={no} onChange={setNo} />
      <span>回にする</span>
      <button className="btn sub" disabled={no === null || no === current} onClick={() => onSave(no!)}>
        直す
      </button>
    </div>
  );
}
