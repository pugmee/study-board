// 学期ごとの予定（まとめて入れる表）の下書き

import { addDays, todayKey } from './date';
import { newId } from './logic';
import { firstOccurrence } from './schedule';
import type { Block } from './types';

export type Group = 'school' | 'juku' | 'other';

/** 表の1行（= 毎週の予定1つ） */
export type Row = {
  key: string;
  /** すでにある予定を直すときは、その予定の id */
  blockId?: string;
  /** 前の学期からコピーした行なら、コピー元の予定の id（塾の宿題の設定もコピーする） */
  copyFrom?: string;
  group: Group;
  title: string;
  weekdays: number[];
  start: number;
  end: number;
  /** 塾の授業：通常 / 特別。授業でなければ null */
  lessonKind: 'regular' | 'special' | null;
  subjects: string;
  /** 学期の最初の授業が 第◯回（特別授業で数えないときは null） */
  startNo: number | null;
};

export type TermDraft = { id: string; name: string; from: string; to: string; rows: Row[]; isNew: boolean };

const groupOf = (b: Block): Group => (b.lesson ? 'juku' : b.title.includes('学校') ? 'school' : 'other');

export function rowFrom(b: Block, from: string): Row {
  const first = from ? firstOccurrence(from, b.weekdays) : '';
  const anchor = [...(b.lesson?.anchors ?? [])].sort((x, y) => x.date.localeCompare(y.date)).find((a) => !first || a.date >= first);
  return {
    key: newId(),
    blockId: b.id,
    group: groupOf(b),
    title: b.title,
    weekdays: [...b.weekdays],
    start: b.start,
    end: b.end,
    lessonKind: b.lesson ? (b.lesson.kind ?? 'regular') : null,
    subjects: b.lesson?.name ?? '',
    startNo: b.lesson ? (anchor?.no ?? (b.lesson.kind === 'special' ? null : 1)) : null,
  };
}

export const newRow = (group: Group): Row =>
  group === 'school'
    ? { key: newId(), group, title: '学校', weekdays: [1, 2, 3, 4, 5], start: 8 * 60, end: 15 * 60 + 30, lessonKind: null, subjects: '', startNo: null }
    : group === 'juku'
      ? { key: newId(), group, title: '塾', weekdays: [], start: 17 * 60, end: 19 * 60, lessonKind: 'regular', subjects: '', startNo: 1 }
      : { key: newId(), group, title: '', weekdays: [], start: 16 * 60, end: 17 * 60, lessonKind: null, subjects: '', startNo: null };

/** 学期の下書きを作る（今の学期を直す / 前の学期をコピー / 新しく） */
export function termDraft(blocks: Block[], kidId: string, mode: { edit: string } | { copy: string } | 'new'): TermDraft {
  const mine = blocks.filter((b) => b.kidId === kidId && !b.date && !b.dates);
  if (mode !== 'new' && 'edit' in mode) {
    const list = mine.filter((b) => b.termId === mode.edit);
    const from = list[0]?.from ?? '';
    return { id: mode.edit, name: list[0]?.termName ?? '', from, to: list[0]?.to ?? '', rows: list.map((b) => rowFrom(b, from)), isNew: false };
  }
  if (mode !== 'new' && 'copy' in mode) {
    const list = mine.filter((b) => b.termId === mode.copy);
    const prevTo = list[0]?.to;
    const from = prevTo ? addDays(prevTo, 1) : todayKey();
    return {
      id: newId(),
      name: '',
      from,
      to: '',
      // 新しい学期は、授業の回を第1回から数え直す
      rows: list.map((b) => ({ ...rowFrom(b, ''), blockId: undefined, copyFrom: b.id, startNo: b.lesson ? 1 : null })),
      isNew: true,
    };
  }
  return { id: newId(), name: '', from: todayKey(), to: '', rows: [newRow('school')], isNew: true };
}

