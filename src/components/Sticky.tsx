import { fmtDate, fmtMinutes } from '../date';
import { subjectColor, type Level } from '../logic';
import type { Task } from '../types';

const MARK: Record<Level, string> = { danger: '！', warn: '！', info: '' };

/** 宿題の付箋 */
export function Sticky({
  task,
  minutes,
  level,
  selected,
  onClick,
}: {
  task: Task;
  /** 付箋に出す時間（まだ貼っていない分など） */
  minutes: number;
  level: Level | null;
  selected?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      className={`sticky ${selected ? 'selected' : ''} ${level ?? ''}`}
      style={{ background: subjectColor(task.subject) }}
      onClick={onClick}>
      {level && MARK[level] && <span className={`alert ${level}`}>{MARK[level]}</span>}
      <span className="subject">{task.subject}</span>
      <span className="title">{task.title}</span>
      <span className="meta">
        {fmtMinutes(minutes)}・〆{fmtDate(task.due)}
      </span>
    </button>
  );
}
