import { useState } from 'react';

import { addDays, fmtDate, fmtMinutes, toKey } from '../date';
import { progress, RESULTS, spent, SUBJECTS, subjectColor } from '../logic';
import { useApp } from '../store';
import type { Piece, Task } from '../types';

/** 目標にする合計時間（分） */
const GOALS = [60, 180, 300, 600, 1200, 1800, 3000, 4500, 6000, 9000, 12000, 18000, 24000, 30000];

/** 記録：これまでがんばったことを全部見せる */
export function Records() {
  const { data, kid, now } = useApp();
  const today = toKey(now);
  const [days, setDays] = useState(14);

  const worked = data.pieces.filter((p) => p.kidId === kid.id && spent(p) > 0);
  const total = worked.reduce((s, p) => s + spent(p), 0);
  const onTime = worked.filter((p) => p.status === 'done').length;
  const studyDays = new Set(worked.map((p) => p.date));
  const taskOf = (id: string) => data.tasks.find((t) => t.id === id);

  // 何日つづけて勉強しているか（今日まだなら、昨日まで）
  let streak = 0;
  for (let d = studyDays.has(today) ? today : addDays(today, -1); studyDays.has(d); d = addDays(d, -1)) streak++;

  // 終わった宿題（終わった日の新しい順）
  const finished = data.tasks
    .filter((t) => t.kidId === kid.id)
    .map((t) => ({ t, pr: progress(t, data.pieces), end: lastDate(t, worked) }))
    .filter(({ t, pr }) => pr.remaining === 0 && (t.done || pr.doneMin > 0))
    .sort((a, b) => b.end.localeCompare(a.end));

  const bySubject = SUBJECTS.map((s) => ({
    ...s,
    minutes: worked.filter((p) => taskOf(p.taskId)?.subject === s.name).reduce((sum, p) => sum + spent(p), 0),
  })).filter((s) => s.minutes > 0);
  const maxSubject = Math.max(1, ...bySubject.map((s) => s.minutes));

  const goal = GOALS.find((g) => g > total);
  const prevGoal = [...GOALS].reverse().find((g) => g <= total) ?? 0;

  const dates = [...studyDays].sort().reverse();

  return (
    <>
      <section className="card hero">
        <h2>{kid.name}のがんばり</h2>
        <div className="stats">
          <Stat value={fmtMinutes(total)} label="勉強した時間" />
          <Stat value={`${finished.length}こ`} label="終わった宿題" />
          <Stat value={`${studyDays.size}日`} label="勉強した日" />
          <Stat value={`${streak}日`} label="れんぞく" />
        </div>
        {goal && (
          <>
            <div className="meter goal">
              <div style={{ width: `${((total - prevGoal) / (goal - prevGoal)) * 100}%` }} />
            </div>
            <p className="muted">
              あと {fmtMinutes(goal - total)} で、合計 {fmtMinutes(goal)}！
            </p>
          </>
        )}
        {onTime > 0 && <p className="muted">◎ 時間内にできた：{onTime}回</p>}
      </section>

      {bySubject.length > 0 && (
        <section className="card">
          <h2>教科ごとの時間</h2>
          {bySubject.map((s) => (
            <div key={s.name} className="subject-bar">
              <span className="subject-name">{s.name}</span>
              <span className="subject-track">
                <span style={{ width: `${(s.minutes / maxSubject) * 100}%`, background: s.color }} />
              </span>
              <span className="subject-min">{fmtMinutes(s.minutes)}</span>
            </div>
          ))}
        </section>
      )}

      <section className="card">
        <h2>やりおえた付箋の壁</h2>
        {finished.length === 0 ? (
          <p className="muted">宿題を全部やりおえると、ここに付箋がはられていきます。</p>
        ) : (
          <div className="wall">
            {finished.map(({ t, pr, end }) => (
              <div key={t.id} className="wall-note" style={{ background: subjectColor(t.subject) }}>
                <span className="wall-check">✓</span>
                <span className="subject">{t.subject}</span>
                <span className="title">{t.title}</span>
                <span className="meta">
                  {end ? fmtDate(end) : ''}
                  {pr.doneMin > 0 ? `・${fmtMinutes(pr.doneMin)}` : ''}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <h2>これまでの記録</h2>
        {dates.length === 0 && <p className="muted">「今日」でふりかえると、ここに記録が残ります。</p>}
        {dates.slice(0, days).map((d) => {
          const list = worked.filter((p) => p.date === d).sort((a, b) => a.start - b.start);
          return (
            <div key={d} className="day-log">
              <div className="day-log-head">
                <b>{fmtDate(d)}</b>
                <span className="muted">{fmtMinutes(list.reduce((s, p) => s + spent(p), 0))}</span>
              </div>
              {list.map((p) => (
                <LogLine key={p.id} piece={p} task={taskOf(p.taskId)} />
              ))}
            </div>
          );
        })}
        {dates.length > days && (
          <button className="btn sub" onClick={() => setDays(days + 30)}>
            もっと見る
          </button>
        )}
      </section>
    </>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="stat">
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
}

function LogLine({ piece, task }: { piece: Piece; task?: Task }) {
  const r = RESULTS.find((x) => x.status === piece.status);
  return (
    <div className="log-line">
      <span className="dot" style={{ background: subjectColor(task?.subject ?? '') }} />
      <span className="log-title">{task ? `${task.subject}：${task.title}` : '（消えた宿題）'}</span>
      <span className="muted small">
        {r?.icon} {fmtMinutes(spent(piece))}
      </span>
    </div>
  );
}

/** 宿題を最後にやった日 */
function lastDate(t: Task, worked: Piece[]): string {
  return worked.filter((p) => p.taskId === t.id).reduce((m, p) => (p.date > m ? p.date : m), '');
}
