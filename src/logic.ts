// 空き時間・宿題の進み具合・おすすめ（アラート）の計算

import { addDays, diffDays, fmtDate, fmtMinutes, nowMinutes, toKey } from './date';
import { blockTime, blocksOn } from './schedule';
import type { FamilyData, Piece, PieceStatus, Task } from './types';

// ------------------------------------------------------------ 教科

export const SUBJECTS: { name: string; color: string; weekday: number }[] = [
  { name: '国語', color: '#ffe27a', weekday: 1 }, // 黄
  { name: '算数', color: '#9fcbff', weekday: 3 }, // 青
  { name: '理科', color: '#d4bdff', weekday: 5 }, // 紫
  { name: '社会', color: '#a9e5a4', weekday: 5 }, // 緑
  { name: 'その他', color: '#ffc9d6', weekday: 1 },
];

export const subjectColor = (name: string) => SUBJECTS.find((s) => s.name === name)?.color ?? '#e3e3e3';

export function newId(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 20);
}

// ------------------------------------------------------------ 空き時間

export type Interval = [start: number, end: number];

function subtract(list: Interval[], [s, e]: Interval): Interval[] {
  const out: Interval[] = [];
  for (const [a, b] of list) {
    if (e <= a || b <= s) out.push([a, b]);
    else {
      if (a < s) out.push([a, s]);
      if (e < b) out.push([e, b]);
    }
  }
  return out;
}

/** その日の空き時間。withPieces なら、貼ってある付箋の時間も除く（exceptPieceId の付箋は除かない） */
export function freeIntervals(
  data: FamilyData,
  kidId: string,
  date: string,
  withPieces: boolean,
  exceptPieceId?: string,
): Interval[] {
  let list: Interval[] = [[data.settings.dayStart, data.settings.dayEnd]];
  for (const b of blocksOn(data.blocks, kidId, date)) {
    const { start, end } = blockTime(b, date);
    list = subtract(list, [start, end]);
  }
  if (withPieces) {
    for (const p of data.pieces) {
      if (p.kidId === kidId && p.date === date && p.id !== exceptPieceId && p.status !== 'skipped') list = subtract(list, [p.start, p.start + p.minutes]);
    }
  }
  return list;
}

/**
 * 付箋を貼れる時間。at が予定（学校など）の中なら、その予定の時間の中に貼れる（予定の合間に少しやるとき）。
 * どちらの場合も、ほかの付箋とは重ならないようにする。
 */
export function placeIntervals(data: FamilyData, kidId: string, date: string, at: number, exceptPieceId?: string): Interval[] {
  const inside = blocksOn(data.blocks, kidId, date)
    .map((b) => blockTime(b, date))
    .find((t) => t.start <= at && at < t.end);
  let list: Interval[] = inside ? [[inside.start, inside.end]] : freeIntervals(data, kidId, date, false);
  for (const p of data.pieces) {
    if (p.kidId === kidId && p.date === date && p.id !== exceptPieceId && p.status !== "skipped")
      list = subtract(list, [p.start, p.start + p.minutes]);
  }
  return list;
}

/**
 * 貼りはじめる時刻を、となりの付箋や予定にくっつける。
 * ・空きの中で、前の付箋（予定）との間が step より短い → 前にくっつける
 * ・ほかの付箋の上に置いた → その付箋のすぐ後から
 */
export function snapStart(list: Interval[], at: number, step = 15): number {
  const hit = list.find(([s, e]) => s <= at && at < e);
  if (hit) return at - hit[0] < step ? hit[0] : at;
  // 遠くまでとばないように、2時間以内だけ
  const next = list.find(([s]) => s > at && s - at <= 120);
  return next ? next[0] : at;
}

/** from（分）より後の空き時間の合計 */
export function sumFree(list: Interval[], from = 0): number {
  return list.reduce((sum, [s, e]) => sum + Math.max(0, e - Math.max(s, from)), 0);
}

/** start から貼れる長さ（次の予定にぶつかるまで）。貼れないときは 0 */
export function room(list: Interval[], start: number): number {
  const hit = list.find(([s, e]) => s <= start && start < e);
  return hit ? hit[1] - start : 0;
}

// ------------------------------------------------------------ 宿題の進み具合

export type Progress = {
  /** 勉強した時間（かかった時間の合計） */
  doneMin: number;
  /** 貼ってある（まだやっていない）分 */
  plannedMin: number;
  /** 残り（終わっていない分） */
  remaining: number;
  /** まだ貼っていない分 */
  unplaced: number;
};

/**
 * 宿題の進み具合。ふりかえった付箋を古い順に見ていく：
 * できた → その分へる / まだ途中 → 「あと◯分」が残り / 手を付けられなかった → へらない
 */
export function progress(task: Task, pieces: Piece[]): Progress {
  let doneMin = 0;
  let plannedMin = 0;
  let rest = task.minutes;
  const mine = pieces
    .filter((p) => p.taskId === task.id)
    .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  for (const p of mine) {
    doneMin += spent(p);
    if (p.status === 'planned') plannedMin += p.minutes;
    else if (p.status === 'done' || p.status === 'slow') rest -= p.minutes;
    else if (p.status === 'partial') rest = p.left ?? Math.max(0, rest - p.minutes);
  }
  const remaining = task.done ? 0 : Math.max(0, rest);
  return { doneMin, plannedMin, remaining, unplaced: Math.max(0, remaining - plannedMin) };
}

/** その付箋をやる前の、宿題全体の残り */
export function remainingBefore(task: Task, pieces: Piece[], piece: Piece): number {
  const earlier = pieces.filter(
    (p) => p.taskId === task.id && p.id !== piece.id && (p.date < piece.date || (p.date === piece.date && p.start < piece.start)),
  );
  return progress(task, earlier).remaining;
}

/** その付箋で勉強した時間 */
export function spent(p: Piece): number {
  if (p.status === 'slow') return p.actual ?? p.minutes;
  if (p.status === 'done' || p.status === 'partial') return p.minutes;
  return 0;
}

/** ふりかえりの選びかた */
export const RESULTS: { status: PieceStatus; icon: string; label: string }[] = [
  { status: 'done', icon: '◎', label: '時間内にできた' },
  { status: 'slow', icon: '○', label: 'できたけど時間がかかった' },
  { status: 'partial', icon: '△', label: 'まだ途中' },
  { status: 'skipped', icon: '×', label: '手を付けられなかった' },
];

/** 付箋の時間が過ぎたのに、まだ「できた」になっていない */
export function isOverdue(p: Piece, now: Date): boolean {
  if (p.status !== 'planned') return false;
  const today = toKey(now);
  return p.date < today || (p.date === today && p.start + p.minutes <= nowMinutes(now));
}

// ------------------------------------------------------------ おすすめ

export type Level = 'danger' | 'warn' | 'info';
export type Advice = { level: Level; text: string };

const RANK: Record<Level, number> = { danger: 0, warn: 1, info: 2 };
export const worst = (list: Advice[]): Level | null =>
  list.length === 0 ? null : list.reduce<Level>((w, a) => (RANK[a.level] < RANK[w] ? a.level : w), 'info');

/**
 * 終わっていない宿題ごとに、おすすめ（気をつけること）を出す。
 * 締め切りの早い順に、まだ貼っていない分を、今からの空き時間に入るか確かめる。
 */
export function advise(data: FamilyData, kidId: string, now: Date): Map<string, Advice[]> {
  const today = toKey(now);
  const nowMin = nowMinutes(now);
  const result = new Map<string, Advice[]>();
  const open = data.tasks
    .filter((t) => t.kidId === kidId)
    .map((t) => ({ t, pr: progress(t, data.pieces) }))
    .filter(({ pr }) => pr.remaining > 0)
    .sort((a, b) => a.t.due.localeCompare(b.t.due) || a.t.issued.localeCompare(b.t.issued));

  // 日ごとの空き時間（付箋を貼った時間は除く）。今日は今より後だけ
  const freeCache = new Map<string, number>();
  const freeOn = (date: string) => {
    let v = freeCache.get(date);
    if (v === undefined) {
      v = sumFree(freeIntervals(data, kidId, date, true), date === today ? nowMin : 0);
      freeCache.set(date, v);
    }
    return v;
  };
  const freeBetween = (from: string, to: string) => {
    let sum = 0;
    for (let d = from; d <= to; d = addDays(d, 1)) sum += freeOn(d);
    return sum;
  };

  let cumulative = 0;
  for (const { t, pr } of open) {
    const list: Advice[] = [];
    const mine = data.pieces.filter((p) => p.taskId === t.id && p.status === 'planned');

    if (today > t.due) list.push({ level: 'danger', text: `締め切り（${fmtDate(t.due)}）を過ぎています` });
    if (mine.some((p) => p.date > t.due))
      list.push({ level: 'danger', text: `締め切り（${fmtDate(t.due)}）より後の日に貼っています` });
    if (mine.some((p) => p.date < t.issued))
      list.push({ level: 'warn', text: `宿題が出る日（${fmtDate(t.issued)}）より前に貼っています` });
    if (mine.some((p) => isOverdue(p, now)))
      list.push({ level: 'warn', text: 'やる予定の時間が過ぎています。「今日」でふりかえろう' });

    if (pr.unplaced > 0 && today <= t.due) {
      cumulative += pr.unplaced;
      const start = t.issued > today ? t.issued : today;
      const own = freeBetween(start, t.due);
      const all = freeBetween(today, t.due);
      const daysLeft = diffDays(today, t.due);
      if (own < pr.unplaced) {
        list.push({
          level: 'danger',
          text: `締め切りまでに空き時間が足りません（まだ貼っていない分 ${fmtMinutes(pr.unplaced)}、空き ${fmtMinutes(own)}）`,
        });
      } else if (all < cumulative) {
        list.push({ level: 'danger', text: 'ほかの宿題とあわせると、締め切りまでに時間が足りません。先にこれを貼ろう' });
      } else if (all < cumulative * 1.5) {
        list.push({ level: 'warn', text: '締め切りまでの空き時間が少なめです。早めに貼っておこう' });
      } else if (daysLeft <= 2) {
        list.push({ level: 'warn', text: `もうすぐ締め切り（${fmtDate(t.due)}）。早めに貼ろう` });
      } else {
        list.push({ level: 'info', text: `まだ貼っていない分が ${fmtMinutes(pr.unplaced)} あります` });
      }
    }
    result.set(t.id, list);
  }
  return result;
}
