// 学校・塾の予定を、学期や講習ごとにまとめて入れるための下書きと計算

import { addDays, todayKey, weekday } from './date';
import { newId } from './logic';
import { LESSON_SUBJECTS, subjectsOf } from './schedule';
import type { Anchor, Block, TermKind } from './types';

export const GRADES = [1, 2, 3, 4, 5, 6];
export const SCHOOL_PARTS = ['1学期', '2学期', '3学期'];
export const JUKU_PARTS = ['前期', '後期'];
export const KOSHU_NAMES = ['春期講習', '夏期講習', '冬期講習', '正月特訓'];

export const termLabel = (grade: number, part: string) => `${grade}年 ${part}`;

/** 「5年 前期」→ { grade: 5, part: '前期' } */
export function parseLabel(name: string, parts: string[]): { grade: number; part: string } | null {
  const m = /^([1-6])年\s*(.+)$/.exec(name.trim());
  if (!m || !parts.includes(m[2])) return null;
  return { grade: Number(m[1]), part: m[2] };
}

/** 次の学期・期（5年 1学期 → 5年 2学期、5年 3学期 → 6年 1学期） */
export function nextLabel(name: string, parts: string[]): { grade: number; part: string } | null {
  const p = parseLabel(name, parts);
  if (!p) return null;
  const i = parts.indexOf(p.part);
  if (i < parts.length - 1) return { grade: p.grade, part: parts[i + 1] };
  return p.grade < 6 ? { grade: p.grade + 1, part: parts[0] } : null;
}

// ------------------------------------------------------------ まとまり

export type TermInfo = { id: string; kind: TermKind | null; name: string; from: string; to: string; blocks: Block[] };

/** その子の、まとめて入れた予定（学期・期・講習）。古い順 */
export function termsOf(blocks: Block[], kidId: string): TermInfo[] {
  const map = new Map<string, TermInfo>();
  for (const b of blocks) {
    if (b.kidId !== kidId || !b.termId || b.date) continue;
    const t = map.get(b.termId) ?? { id: b.termId, kind: b.termKind ?? null, name: b.termName ?? '', from: b.from ?? '', to: b.to ?? '', blocks: [] };
    t.blocks.push(b);
    map.set(b.termId, t);
  }
  return [...map.values()].sort((a, b) => a.from.localeCompare(b.from));
}

export function daysBetween(from: string, to: string): string[] {
  const days: string[] = [];
  if (!from || !to || from > to) return days;
  for (let d = from; d <= to && days.length < 400; d = addDays(d, 1)) days.push(d);
  return days;
}

/** カレンダー用：月ごとの週（日曜はじまり）。期間の外は null */
export function monthsOf(from: string, to: string): { key: string; label: string; weeks: (string | null)[][] }[] {
  const months: { key: string; label: string; weeks: (string | null)[][] }[] = [];
  for (const d of daysBetween(from, to)) {
    let m = months[months.length - 1];
    if (!m || m.key !== d.slice(0, 7)) {
      m = { key: d.slice(0, 7), label: `${Number(d.slice(5, 7))}月`, weeks: [] };
      months.push(m);
    }
    let w = m.weeks[m.weeks.length - 1];
    if (!w || weekday(d) === 0) {
      w = Array<string | null>(7).fill(null);
      m.weeks.push(w);
    }
    w[weekday(d)] = d;
  }
  return months;
}

// ------------------------------------------------------------ 学校

export type SchoolDay = { wd: number; on: boolean; start: number; end: number; blockId?: string };
export type SchoolDraft = { id: string; grade: number; part: string; from: string; to: string; days: SchoolDay[]; isNew: boolean; copied: string };

export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

const defaultSchoolDays = (): SchoolDay[] =>
  WEEK_ORDER.map((wd) => ({ wd, on: wd >= 1 && wd <= 5, start: 8 * 60 + 30, end: 15 * 60 + 30 }));

function daysFromBlocks(list: Block[], keepIds: boolean): SchoolDay[] {
  return WEEK_ORDER.map((wd) => {
    const b = list.find((x) => x.weekdays.includes(wd));
    return b
      ? { wd, on: true, start: b.start, end: b.end, blockId: keepIds && b.weekdays.length === 1 ? b.id : undefined }
      : { wd, on: false, start: 8 * 60 + 30, end: 15 * 60 + 30 };
  });
}

export function schoolDraft(blocks: Block[], kidId: string, edit?: string): SchoolDraft {
  const terms = termsOf(blocks, kidId).filter((t) => t.kind === 'school');
  if (edit) {
    const t = terms.find((x) => x.id === edit)!;
    const p = parseLabel(t.name, SCHOOL_PARTS) ?? { grade: 5, part: SCHOOL_PARTS[0] };
    return { id: t.id, ...p, from: t.from, to: t.to, days: daysFromBlocks(t.blocks, true), isNew: false, copied: '' };
  }
  const last = terms[terms.length - 1];
  const next = last ? nextLabel(last.name, SCHOOL_PARTS) : null;
  return {
    id: newId(),
    grade: next?.grade ?? 5,
    part: next?.part ?? SCHOOL_PARTS[0],
    from: last?.to ? addDays(last.to, 1) : todayKey(),
    to: '',
    days: last ? daysFromBlocks(last.blocks, false) : defaultSchoolDays(),
    isNew: true,
    copied: last?.name ?? '',
  };
}

// ------------------------------------------------------------ 塾の通常授業

export type LessonRow = { key: string; blockId?: string; copyFrom?: string; weekdays: number[]; subjects: string[]; start: number; end: number };
/** 教科ごとの起点（日付が空なら、期間の最初の授業） */
export type Starts = Record<string, { date: string; no: number }>;
export type JukuDraft = { id: string; grade: number; part: string; from: string; to: string; rows: LessonRow[]; starts: Starts; isNew: boolean; copied: string };

export const newLessonRow = (): LessonRow => ({ key: newId(), weekdays: [], subjects: [], start: 17 * 60, end: 19 * 60 });

const rowOf = (b: Block, keepId: boolean): LessonRow => ({
  key: newId(),
  blockId: keepId ? b.id : undefined,
  copyFrom: keepId ? undefined : b.id,
  weekdays: [...b.weekdays],
  subjects: subjectsOf(b).filter((s) => LESSON_SUBJECTS.includes(s)),
  start: b.start,
  end: b.end,
});

export function jukuDraft(blocks: Block[], kidId: string, edit?: string): JukuDraft {
  const terms = termsOf(blocks, kidId).filter((t) => t.kind === 'regular');
  if (edit) {
    const t = terms.find((x) => x.id === edit)!;
    const p = parseLabel(t.name, JUKU_PARTS) ?? { grade: 5, part: JUKU_PARTS[0] };
    const starts: Starts = {};
    for (const b of t.blocks) {
      for (const [s, list] of Object.entries(b.lesson?.subjectAnchors ?? {})) {
        const first = [...list].sort((x, y) => x.date.localeCompare(y.date))[0];
        if (first && (!starts[s] || first.date < starts[s].date)) starts[s] = { ...first };
      }
    }
    return { id: t.id, ...p, from: t.from, to: t.to, rows: t.blocks.map((b) => rowOf(b, true)), starts, isNew: false, copied: '' };
  }
  const last = terms[terms.length - 1];
  const next = last ? nextLabel(last.name, JUKU_PARTS) : null;
  return {
    id: newId(),
    grade: next?.grade ?? 5,
    part: next?.part ?? JUKU_PARTS[0],
    from: last?.to ? addDays(last.to, 1) : todayKey(),
    to: '',
    rows: last ? last.blocks.map((b) => rowOf(b, false)) : [newLessonRow()],
    starts: {},
    isNew: true,
    copied: last?.name ?? '',
  };
}

/** その教科の授業がある日（期間の中、日付の順）。cut があればその日から */
export function lessonDates(rows: { weekdays: number[]; subjects: string[] }[], subject: string, from: string, to: string, cut = ''): string[] {
  const wds = new Set(rows.filter((r) => r.subjects.includes(subject)).flatMap((r) => r.weekdays));
  return daysBetween(cut && cut > from ? cut : from, to).filter((d) => wds.has(weekday(d)));
}

/** 使っている教科（国語・算数・理科・社会の順） */
export const usedSubjects = (rows: { subjects: string[] }[]) => LESSON_SUBJECTS.filter((s) => rows.some((r) => r.subjects.includes(s)));

/** 保存する教科ごとの起点。前に「この日を第◯回にする」で直した、起点より後の日は残す */
export function anchorsFor(subject: string, start: Anchor, existing: Block[]): Anchor[] {
  const later = new Map<string, Anchor>();
  for (const b of existing) for (const a of b.lesson?.subjectAnchors?.[subject] ?? []) if (a.date > start.date) later.set(a.date, a);
  return [start, ...[...later.values()].sort((x, y) => x.date.localeCompare(y.date))];
}

// ------------------------------------------------------------ 塾の特別授業（講習）

export type Slot = { key: string; blockId?: string; start: number; end: number; subjects: string[]; dates: string[] };
export type SpecialDraft = { id: string; name: string; from: string; to: string; slots: Slot[]; starts: Record<string, number>; isNew: boolean };

export const newSlot = (): Slot => ({ key: newId(), start: 9 * 60, end: 12 * 60, subjects: [], dates: [] });

export function specialDraft(blocks: Block[], kidId: string, edit?: string): SpecialDraft {
  if (edit) {
    const t = termsOf(blocks, kidId).find((x) => x.id === edit)!;
    const starts: Record<string, number> = {};
    for (const b of t.blocks)
      for (const [s, list] of Object.entries(b.lesson?.subjectAnchors ?? {})) {
        const first = [...list].sort((x, y) => x.date.localeCompare(y.date))[0];
        if (first) starts[s] = first.no;
      }
    return {
      id: t.id,
      name: t.name,
      from: t.from,
      to: t.to,
      slots: t.blocks.map((b) => ({ key: newId(), blockId: b.id, start: b.start, end: b.end, subjects: subjectsOf(b).filter((s) => LESSON_SUBJECTS.includes(s)), dates: [...(b.dates ?? [])] })),
      starts,
      isNew: false,
    };
  }
  return { id: newId(), name: '', from: '', to: '', slots: [newSlot()], starts: {}, isNew: true };
}

/** 講習で、その教科の授業がある日（日付の順・同じ日は1つ） */
export const slotDates = (slots: Slot[], subject: string) =>
  [...new Set(slots.filter((s) => s.subjects.includes(subject)).flatMap((s) => s.dates))].sort();
