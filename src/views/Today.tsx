import { useState } from 'react';

import { ResultBadge, Review } from '../components/Review';
import { addDays, diffDays, fmtDate, fmtMinutes, fmtTime, toKey } from '../date';
import { advise, isOverdue, progress, remainingBefore, spent, subjectColor, worst } from '../logic';
import { put, useApp } from '../store';
import type { Piece } from '../types';

/** 今日：今日のふりかえりと、気をつけること */
export function Today({ goBoard }: { goBoard: () => void }) {
  const { data, kid, now, apply } = useApp();
  const today = toKey(now);
  const [editing, setEditing] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const advice = advise(data, kid.id, now);
  const taskOf = (id: string) => data.tasks.find((t) => t.id === id);

  const mine = data.pieces.filter((p) => p.kidId === kid.id);
  const byTime = (a: Piece, b: Piece) => a.date.localeCompare(b.date) || a.start - b.start;
  const todays = mine.filter((p) => p.date === today).sort(byTime);
  const tomorrow = mine.filter((p) => p.date === addDays(today, 1)).sort(byTime);
  // 前の日までにやるはずだったのに、まだふりかえっていない
  const left = mine.filter((p) => p.date < today && p.status === 'planned').sort(byTime);

  // おすすめ：気をつけることがある宿題を、危ない順・締め切り順に
  const RANK = { danger: 0, warn: 1, info: 2 };
  const alerts = [...advice.entries()]
    .map(([id, list]) => ({ task: taskOf(id)!, list: list.filter((a) => a.level !== 'info'), level: worst(list) }))
    .filter((x) => x.task && x.list.length > 0)
    .sort((a, b) => RANK[a.level!] - RANK[b.level!] || a.task.due.localeCompare(b.task.due));

  const reviewed = todays.filter((p) => p.status !== 'planned').length;
  const studied = todays.reduce((s, p) => s + spent(p), 0);

  const save = (p: Piece) => {
    apply([put('pieces', p)]);
    setEditing(null);
    const t = taskOf(p.taskId);
    const rest = t ? progress(t, data.pieces.map((x) => (x.id === p.id ? p : x))) : null;
    setMessage(
      p.status === 'done'
        ? 'すごい！時間内にできたね。'
        : p.status === 'slow'
          ? 'よくがんばったね。次は時間を多めに見ておこう。'
          : p.status === 'partial'
            ? `のこり ${fmtMinutes(rest?.unplaced ?? 0)} を付箋置き場にもどしました。「計画」で貼り直そう。`
            : `付箋置き場にもどしました。「計画」で貼り直そう。`,
    );
  };

  const row = (p: Piece, showDate = false) => {
    const t = taskOf(p.taskId);
    const open = p.status === 'planned' || editing === p.id;
    return (
      <div key={p.id} className={`todo ${p.status}`}>
        <span className="todo-color" style={{ background: subjectColor(t?.subject ?? '') }} />
        <div className="todo-body">
          <div className="todo-time">
            {showDate && `${fmtDate(p.date)} `}
            {fmtTime(p.start)}〜{fmtTime(p.start + p.minutes)}（{fmtMinutes(p.minutes)}）
            {isOverdue(p, now) && <span className="late-mark"> ふりかえろう</span>}
          </div>
          <div className="todo-title">{t ? `${t.subject}：${t.title}` : '（消えた宿題）'}</div>
          {open && t ? (
            <Review
              piece={p}
              remainingBefore={remainingBefore(t, data.pieces, p)}
              onSave={save}
              onCancel={p.status !== 'planned' ? () => setEditing(null) : undefined}
            />
          ) : (
            <div className="row">
              <ResultBadge piece={p} />
              <button className="link" onClick={() => setEditing(p.id)}>
                なおす
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <section className="card">
        <h2>
          今日のふりかえり <span className="muted">{fmtDate(today)}</span>
        </h2>
        {todays.length === 0 ? (
          <p className="muted">今日はまだ何も貼っていません。</p>
        ) : (
          <>
            <div className="meter">
              <div style={{ width: `${(reviewed / todays.length) * 100}%` }} />
            </div>
            <p className="muted">
              ふりかえり {reviewed} / {todays.length}・今日の勉強 {fmtMinutes(studied)}
            </p>
            {todays.map((p) => row(p))}
          </>
        )}
        {message && <p className="message good">{message}</p>}
        <button className="btn sub" onClick={goBoard}>
          計画を見る・付箋を貼る
        </button>
      </section>

      {left.length > 0 && (
        <section className="card">
          <h2>まだふりかえっていない予定</h2>
          {left.map((p) => row(p, true))}
        </section>
      )}

      <section className="card">
        <h2>おすすめ・気をつけること</h2>
        {alerts.length === 0 ? (
          <p className="muted">いまのところ大丈夫です。この調子！</p>
        ) : (
          alerts.map(({ task, list }) => {
            const pr = progress(task, data.pieces);
            const days = diffDays(today, task.due);
            return (
              <div key={task.id} className="alert-item">
                <div className="todo-title">
                  <span className="dot" style={{ background: subjectColor(task.subject) }} />
                  {task.subject}：{task.title}
                  <span className="muted">
                    {' '}
                    〆{fmtDate(task.due)}
                    {days >= 0 ? `（あと${days}日）` : ''}・残り {fmtMinutes(pr.remaining)}
                  </span>
                </div>
                {list.map((a, i) => (
                  <p key={i} className={`advice ${a.level}`}>
                    {a.text}
                  </p>
                ))}
              </div>
            );
          })
        )}
      </section>

      {tomorrow.length > 0 && (
        <section className="card">
          <h2>明日の予定</h2>
          {tomorrow.map((p) => {
            const t = taskOf(p.taskId);
            return (
              <div key={p.id} className="todo-line">
                {fmtTime(p.start)}〜{fmtTime(p.start + p.minutes)} {t ? `${t.subject}：${t.title}` : ''}
              </div>
            );
          })}
        </section>
      )}
    </>
  );
}
