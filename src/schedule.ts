// 予定の当てはめ・授業の回・テストと締め切りの計算

import { addDays, testOnOrAfter, weekday } from './date';
import { DEADLINE_TEST, type Block, type FamilyData } from './types';

// ------------------------------------------------------------ 予定

/** 毎週の予定が、その日にあるか（曜日・期間・休み） */
export function occursOn(b: Block, date: string): boolean {
  if (b.skips?.includes(date)) return false;
  if (b.date) return b.date === date;
  if (b.from && date < b.from) return false;
  if (b.to && date > b.to) return false;
  return b.weekdays.includes(weekday(date));
}

/** from の日から見て、最初にその曜日が来る日 */
export function firstOccurrence(from: string, weekdays: number[]): string {
  for (let i = 0; i < 7; i++) {
    const d = addDays(from, i);
    if (weekdays.includes(weekday(d))) return d;
  }
  return from;
}

/** その日に当てはまる予定 */
export function blocksOn(blocks: Block[], kidId: string, date: string): Block[] {
  return blocks.filter((b) => b.kidId === kidId && occursOn(b, date));
}

/** その日の予定の時間（この日だけ変えていれば、そちら） */
export function blockTime(b: Block, date: string): { start: number; end: number } {
  return b.overrides?.[date] ?? { start: b.start, end: b.end };
}

/** 授業の回（数えられないときは null） */
export function lessonNo(b: Block, date: string): number | null {
  if (!b.lesson || !occursOn(b, date)) return null;
  const anchor = [...b.lesson.anchors].filter((a) => a.date <= date).sort((x, y) => y.date.localeCompare(x.date))[0];
  if (!anchor) return null;
  // 基準の日の後、授業がある日を数える（休みの日は数えない）
  let n = anchor.no;
  for (let d = addDays(anchor.date, 1); d <= date; d = addDays(d, 1)) if (occursOn(b, d)) n++;
  return n;
}

/** 予定の表示名（例：塾 国語 第3回、第2回公開模試） */
export const isRegular = (b: Block) => !!b.lesson && b.lesson.kind !== 'special';

export function blockLabel(b: Block, date: string): string {
  if (b.test) return testName(b);
  if (b.lesson) {
    const n = lessonNo(b, date);
    const special = b.lesson.kind === 'special' ? ' 特別' : '';
    return `${b.title}${special} ${b.lesson.name}${n !== null ? ` 第${n}回` : ''}`;
  }
  return b.title;
}

export function testName(b: Block): string {
  if (!b.test) return b.title;
  return `${b.test.no ? `第${b.test.no}回` : ''}${b.test.kind}`;
}

/** その日の授業（教科名 → 回）。宿題の名前に回をつけるのに使う */
export function lessonOn(data: FamilyData, kidId: string, date: string, subject: string): number | null {
  for (const b of blocksOn(data.blocks, kidId, date)) {
    if (b.lesson && b.lesson.name.includes(subject)) {
      const n = lessonNo(b, date);
      if (n !== null) return n;
    }
  }
  return null;
}

// ------------------------------------------------------------ テストと締め切り

/** 締め切りに使うテスト（育成テスト）の日。古い順 */
export function deadlineTests(data: FamilyData, kidId: string): string[] {
  return data.blocks
    .filter((b) => b.kidId === kidId && b.test?.kind === DEADLINE_TEST && b.date)
    .map((b) => b.date!)
    .sort();
}

/** day 以降で最初の育成テスト。登録がなければ、設定の「2週間ごとの土曜」で考える */
export function nextTest(data: FamilyData, kidId: string, day: string): string {
  return deadlineTests(data, kidId).find((d) => d >= day) ?? testOnOrAfter(data.settings.testDate, day);
}

/** test より前の育成テスト */
export function prevTest(data: FamilyData, kidId: string, test: string): string {
  const list = deadlineTests(data, kidId).filter((d) => d < test);
  // 登録がなければ2週間前
  return list.length > 0 ? list[list.length - 1] : addDays(test, -14);
}

/** test の次の育成テスト */
export const followingTest = (data: FamilyData, kidId: string, test: string) => nextTest(data, kidId, addDays(test, 1));

/**
 * 出された日から、どのテストに向けた宿題かを決める。
 * テストの3日前（水）までに出た宿題は、そのテストに出る。
 */
export const testForIssued = (data: FamilyData, kidId: string, issued: string) => nextTest(data, kidId, addDays(issued, 3));

/** 締め切り（育成テストの前日） */
export const dueForIssued = (data: FamilyData, kidId: string, issued: string) =>
  addDays(testForIssued(data, kidId, issued), -1);

/** テスト test に出る宿題が出る日（前のテストの2日前〜テストの3日前） */
export function issueDays(data: FamilyData, kidId: string, test: string): string[] {
  const days: string[] = [];
  for (let d = addDays(prevTest(data, kidId, test), -2); d <= addDays(test, -3); d = addDays(d, 1)) {
    if (testForIssued(data, kidId, d) === test) days.push(d);
  }
  return days;
}

/** 計画で見せる日（前のテストの翌日〜テストの日。長すぎるときは4週間まで） */
export function periodOf(data: FamilyData, kidId: string, test: string): string[] {
  const prev = prevTest(data, kidId, test);
  let start = addDays(prev, 1);
  if (start > test || start < addDays(test, -27)) start = addDays(test, -13);
  const days: string[] = [];
  for (let d = start; d <= test; d = addDays(d, 1)) days.push(d);
  return days;
}
