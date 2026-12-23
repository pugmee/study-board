// 塾の通常授業で毎回出る宿題を、授業の2週間前に自動で作る（前もって計画できるように）

import type { Change } from './cloud';
import { addDays } from './date';
import { dueForIssued, isRegular, lessonNoFor, occursOn } from './schedule';
import type { FamilyData, Task, Template } from './types';

/** 自動で作る範囲（今日の前後） */
const BACK = 14;
const AHEAD = 14;
/** 授業の何日前に付箋を出すか */
export const LEAD_DAYS = 14;

/** 同じ授業の日には同じ id にする（2台で同時に作っても1つになる） */
export const autoTaskId = (tp: Template, date: string) => `a${tp.id.slice(0, 11)}${date.replace(/-/g, '')}`;

export function autoTitle(tp: Template, no: number | null): string {
  return no !== null ? `${tp.title}（第${no}回）` : tp.title;
}

/**
 * 足りない自動の宿題を作り、ずれたもの（授業の回・締め切り）を直す。
 * 休みにした日の自動の宿題は、まだ手を付けていなければ消す。
 */
export function autoTaskChanges(data: FamilyData, today: string): Change[] {
  const changes: Change[] = [];
  const tasks = new Map(data.tasks.map((t) => [t.id, t]));
  const hidden = new Set(data.hiddenTaskIds);

  for (const tp of data.templates) {
    if (!tp.lessonBlockId) continue;
    const block = data.blocks.find((b) => b.id === tp.lessonBlockId);
    // 通常授業だけ、毎回の宿題を作る
    if (!block || !isRegular(block)) continue;

    for (let d = addDays(today, -BACK); d <= addDays(today, AHEAD); d = addDays(d, 1)) {
      const id = autoTaskId(tp, d);
      if (hidden.has(id)) continue;
      const existing = tasks.get(id);

      if (tp.since && d < tp.since) continue;
      if (!occursOn(block, d)) {
        // 休みにした日：まだ貼っていない・終わっていないなら消す
        if (existing?.auto && !existing.done && !data.pieces.some((p) => p.taskId === id)) {
          changes.push({ op: 'delete', col: 'tasks', id });
        }
        continue;
      }

      // 第1回より前の日は作らない
      const no = lessonNoFor(data.blocks, block, d, tp.subject);
      if (block.lesson && no === null) continue;
      const title = autoTitle(tp, no);
      // 締め切りは授業の日をもとに決める（次の育成テストの前日）。出る日は授業の2週間前
      const due = dueForIssued(data, tp.kidId, d);
      const issued = addDays(d, -LEAD_DAYS);
      if (!existing) {
        const task: Task = {
          id,
          kidId: tp.kidId,
          subject: tp.subject,
          title,
          minutes: tp.minutes,
          issued,
          due,
          done: false,
          templateId: tp.id,
          auto: true,
          createdAt: Date.now(),
        };
        changes.push({ op: 'put', col: 'tasks', item: task });
      } else if (existing.auto) {
        const fixed: Task = {
          ...existing,
          title: existing.titleEdited ? existing.title : title,
          due: existing.dueEdited ? existing.due : due,
          issued: existing.issuedEdited ? existing.issued : issued,
        };
        if (fixed.title !== existing.title || fixed.due !== existing.due || fixed.issued !== existing.issued) changes.push({ op: 'put', col: 'tasks', item: fixed });
      }
    }
  }
  return changes;
}
