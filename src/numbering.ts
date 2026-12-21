// 宿題の名前の中の番号（漢字 第1回、計算 3日目、p12 など）を見つけて進める

import type { Task } from './types';

const toHalf = (s: string) => s.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));

/** 名前の中の「最後の数字」。なければ null */
export function findNumber(title: string): { before: string; no: number; after: string } | null {
  const t = toHalf(title);
  const m = /^(.*\D)?(\d+)(\D*)$/.exec(t);
  if (!m) return null;
  return { before: m[1] ?? '', no: Number(m[2]), after: m[3] };
}

/** 番号を delta だけ進める（数字がなければ、そのまま） */
export function bump(title: string, delta: number): string {
  const f = findNumber(title);
  if (!f) return title;
  return `${f.before}${Math.max(0, f.no + delta)}${f.after}`;
}

/** 番号を n にする */
export function withNumber(title: string, n: number): string {
  const f = findNumber(title);
  return f ? `${f.before}${n}${f.after}` : title;
}

/** 番号をのぞいた名前（同じ種類の宿題かどうかを見るため） */
const baseOf = (title: string) => {
  const f = findNumber(title);
  return f ? `${f.before}#${f.after}`.trim() : null;
};

/**
 * 「前の続き」の候補。番号のついた宿題のうち、種類ごとにいちばん新しいものの、次の番号。
 * もう次の番号が登録してあれば出さない。新しく登録した順。
 */
export function nextSuggestions(tasks: Task[], kidId: string, limit = 8): Task[] {
  const mine = tasks.filter((t) => t.kidId === kidId && !t.auto).sort((a, b) => b.createdAt - a.createdAt);
  const seen = new Set<string>();
  const out: Task[] = [];
  for (const t of mine) {
    const base = baseOf(t.title);
    if (!base) continue;
    const key = `${t.subject}|${base}`;
    if (seen.has(key)) continue;
    seen.add(key);
    // 同じ種類でいちばん大きい番号の次
    const max = Math.max(
      ...mine.filter((x) => x.subject === t.subject && baseOf(x.title) === base).map((x) => findNumber(x.title)!.no),
    );
    out.push({ ...t, title: withNumber(t.title, max + 1) });
    if (out.length >= limit) break;
  }
  return out;
}

/** ひな形から作るときの番号：同じひな形の前の宿題に番号があれば、その次 */
export function nextFromTemplate(tasks: Task[], templateId: string, title: string): string {
  const prev = tasks.filter((t) => t.templateId === templateId && findNumber(t.title)).sort((a, b) => b.issued.localeCompare(a.issued) || b.createdAt - a.createdAt)[0];
  if (!prev) return title;
  return bump(prev.title, 1);
}
