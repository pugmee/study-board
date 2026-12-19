// 空き時間・宿題の進み具合・おすすめ（アラート）の計算

import { addDays, diffDays, fmtDate, fmtMinutes, nowMinutes, toKey, weekday } from './date';
import type { Block, FamilyData, Piece, Task } from './types';

// ------------------------------------------------------------ 教科

export const SUBJECTS: { name: string; color: string; weekday: number }[] = [
  { name: '国語', color: '#ffb3c1', weekday: 1 },
  { name: '算数', color: '#a9d4ff', weekday: 3 },
  { name: '理科', color: '#b4ecb9', weekday: 5 },
  { name: '社会', color: '#ffdb8f', weekday: 5 },
  { name: 'その他', color: '#dccfff', weekday: 1 },
];

export const subjectColor = (name: string) => SUBJECTS.find((s) => s.name === name)?.color ?? '#e3e3e3';

export function newId(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 20);
}

// ------------------------------------------------------------ 空き時間

export type Interval = [start: number, end: number];

/** その日に当てはまる「勉強できない時間」 */
export function blocksOn(blocks: Block[], kidId: string, date: string): Block[] {
  const wd = weekday(date);
  return blocks.filter((b) => b.kidId === kidId && (b.date ? b.date === date : b.weekdays.includes(wd)));
}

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
  for (const b of blocksOn(data.blocks, kidId, date)) list = subtract(list, [b.start, b.end]);
  if (withPieces) {
    for (const p of data.pieces) {
      if (p.kidId === kidId && p.date === date && p.id !== exceptPieceId) list = subtract(list, [p.start, p.start + p.minutes]);
    }
  }
  return list;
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
  /** できた分 */
  doneMin: number;
  /** 貼ってある（まだやっていない）分 */
  plannedMin: number;
  /** 残り（終わっていない分） */
  remaining: number;
  /** まだ貼っていない分 */
  unplaced: number;
};

export function progress(task: Task, pieces: Piece[]): Progress {
  let doneMin = 0;
  let plannedMin = 0;
  for (const p of pieces) {
    if (p.taskId !== task.id) continue;
    if (p.status === 'done') doneMin += p.minutes;
    else plannedMin += p.minutes;
  }
  const remaining = task.done ? 0 : Math.max(0, task.minutes - doneMin);
  return { doneMin, plannedMin, remaining, unplaced: Math.max(0, remaining - plannedMin) };
}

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
      list.push({ level: 'warn', text: 'やる予定の時間が過ぎています。できたら「できた」、まだなら貼り直そう' });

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
