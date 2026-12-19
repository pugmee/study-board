// 日付と時刻の計算。日付は 'YYYY-MM-DD'、時刻は 0:00 からの分。

export const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

const pad = (n: number) => String(n).padStart(2, '0');

export function toKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export const todayKey = () => toKey(new Date());

export function addDays(key: string, n: number): string {
  const d = fromKey(key);
  d.setDate(d.getDate() + n);
  return toKey(d);
}

/** b − a（日数） */
export function diffDays(a: string, b: string): number {
  return Math.round((fromKey(b).getTime() - fromKey(a).getTime()) / 86400000);
}

export const weekday = (key: string) => fromKey(key).getDay();

/** 12/18(金) */
export function fmtDate(key: string): string {
  const d = fromKey(key);
  return `${d.getMonth() + 1}/${d.getDate()}(${WEEKDAYS[d.getDay()]})`;
}

/** 1110 → 18:30 */
export function fmtTime(min: number): string {
  return `${Math.floor(min / 60)}:${pad(min % 60)}`;
}

/** '18:30' → 1110 */
export function parseTime(text: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(text);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** <input type="time"> 用 '08:05' */
export function timeValue(min: number): string {
  return `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
}

/** 90 → 1時間30分 */
export function fmtMinutes(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m}分`;
  return m === 0 ? `${h}時間` : `${h}時間${m}分`;
}

export const nowMinutes = (d = new Date()) => d.getHours() * 60 + d.getMinutes();

// ------------------------------------------------------------ テスト（2週間ごとの土曜）

/** day 以降で最初のテストの日 */
export function testOnOrAfter(testDate: string, day: string): string {
  const k = Math.ceil(diffDays(testDate, day) / 14);
  return addDays(testDate, k * 14);
}

/**
 * 出された日から、どのテストに向けた宿題かを決める。
 * テストに出るのは、テストの15日前（金）〜3日前（水）に出た宿題。
 */
export function testForIssued(testDate: string, issued: string): string {
  return testOnOrAfter(testDate, addDays(issued, 3));
}

/** 締め切り（テストの前日） */
export const dueForIssued = (testDate: string, issued: string) => addDays(testForIssued(testDate, issued), -1);

/** テスト test に向けた2週間（前のテストの翌日〜テストの日） */
export function periodDays(test: string): string[] {
  return Array.from({ length: 14 }, (_, i) => addDays(test, i - 13));
}

/** テスト test に出る授業の日（15日前〜3日前）のうち、曜日が wd の日 */
export function lessonDays(test: string, wd: number): string[] {
  const days: string[] = [];
  for (let i = 15; i >= 3; i--) {
    const d = addDays(test, -i);
    if (weekday(d) === wd) days.push(d);
  }
  return days;
}

/** day 以前で、曜日が wd のいちばん近い日 */
export function latestWeekday(day: string, wd: number): string {
  return addDays(day, -((weekday(day) - wd + 7) % 7));
}
