import { useState } from 'react';

import { MinutesSelect } from '../components/MinutesSelect';
import { Templates } from '../components/Templates';
import {
  addDays,
  dueForIssued,
  fmtDate,
  fmtMinutes,
  latestWeekday,
  lessonDays,
  periodDays,
  testOnOrAfter,
  toKey,
} from '../date';
import { newId, progress, SUBJECTS, subjectColor } from '../logic';
import { del, put, useApp } from '../store';
import type { Task, Template } from '../types';

/** 宿題：登録・直す・ひな形 */
export function Tasks() {
  const { data, kid, now, apply } = useApp();
  const today = toKey(now);
  const { testDate } = data.settings;
  const [test, setTest] = useState(() => testOnOrAfter(testDate, today));
  const [editing, setEditing] = useState<Task | null>(null);
  const [showTemplates, setShowTemplates] = useState(false);

  const days = periodDays(test);
  const templates = data.templates.filter((t) => t.kidId === kid.id);
  // このテストに向けた宿題（締め切りがこの2週間の中）
  const tasks = data.tasks
    .filter((t) => t.kidId === kid.id && t.due >= addDays(days[0], -1) && t.due <= test)
    .sort((a, b) => a.issued.localeCompare(b.issued) || a.subject.localeCompare(b.subject));

  // ひな形から、このテストの分をまとめて作る（もう登録してあるものは作らない）
  const missing = templates.flatMap((tp) =>
    lessonDays(test, tp.weekday)
      .filter((d) => !data.tasks.some((t) => t.templateId === tp.id && t.issued === d))
      .map((d) => fromTemplate(tp, d)),
  );
  function fromTemplate(tp: Template, issued: string): Task {
    return {
      id: newId(),
      kidId: kid.id,
      subject: tp.subject,
      title: tp.title,
      minutes: tp.minutes,
      issued,
      due: dueForIssued(testDate, issued),
      done: false,
      templateId: tp.id,
      createdAt: Date.now(),
    };
  }

  const blank = (): Task => ({
    id: newId(),
    kidId: kid.id,
    subject: SUBJECTS[0].name,
    title: '',
    minutes: 30,
    issued: today,
    due: dueForIssued(testDate, today),
    done: false,
    createdAt: Date.now(),
  });

  if (editing) {
    return (
      <TaskForm
        task={editing}
        isNew={!data.tasks.some((t) => t.id === editing.id)}
        onClose={() => setEditing(null)}
      />
    );
  }

  return (
    <>
      <div className="period">
        <button className="btn sub small" onClick={() => setTest(addDays(test, -14))}>
          ◀ 前
        </button>
        <div className="period-title">テスト {fmtDate(test)} に向けた宿題</div>
        <button className="btn sub small" onClick={() => setTest(addDays(test, 14))}>
          次 ▶
        </button>
      </div>

      <section className="card">
        <h2>宿題を登録</h2>
        {missing.length > 0 && (
          <button
            className="btn"
            onClick={() => {
              if (confirm(`ひな形から ${missing.length} 件の宿題を登録しますか？`)) apply(missing.map((t) => put('tasks', t)));
            }}>
            いつもの宿題を、このテストの分まとめて登録（{missing.length}件）
          </button>
        )}
        {templates.length > 0 && (
          <>
            <div className="label">いつもの宿題から1つ登録</div>
            <div className="row">
              {templates.map((tp) => (
                <button
                  key={tp.id}
                  className="chip"
                  style={{ background: subjectColor(tp.subject) }}
                  onClick={() => setEditing(fromTemplate(tp, latestWeekday(today, tp.weekday)))}>
                  {tp.subject} {tp.title}
                </button>
              ))}
            </div>
          </>
        )}
        <div className="row">
          <button className="btn sub" onClick={() => setEditing(blank())}>
            ＋ 新しい宿題
          </button>
          <button className="btn sub" onClick={() => setShowTemplates(!showTemplates)}>
            {showTemplates ? 'ひな形を閉じる' : 'いつもの宿題（ひな形）を編集'}
          </button>
        </div>
      </section>

      {showTemplates && <Templates />}

      <section className="card">
        <h2>宿題の一覧</h2>
        {tasks.length === 0 && <p className="muted">このテストに向けた宿題はまだありません。</p>}
        {tasks.map((t) => {
          const pr = progress(t, data.pieces);
          const finished = pr.remaining === 0;
          return (
            <button key={t.id} className={`task-row ${finished ? 'finished' : ''}`} onClick={() => setEditing(t)}>
              <span className="todo-color" style={{ background: subjectColor(t.subject) }} />
              <span className="task-main">
                <span className="todo-title">
                  {finished && '✓ '}
                  {t.subject}：{t.title}
                </span>
                <span className="muted">
                  {fmtDate(t.issued)}に出る → 〆{fmtDate(t.due)}・{fmtMinutes(t.minutes)}
                </span>
                <span className="bar">
                  <span className="bar-done" style={{ width: `${(Math.min(pr.doneMin, t.minutes) / t.minutes) * 100}%` }} />
                  <span
                    className="bar-plan"
                    style={{ width: `${(Math.min(pr.plannedMin, t.minutes - Math.min(pr.doneMin, t.minutes)) / t.minutes) * 100}%` }}
                  />
                </span>
              </span>
              <span className="task-state muted">
                {finished ? '終わり' : pr.unplaced > 0 ? `未貼り ${fmtMinutes(pr.unplaced)}` : '全部貼った'}
              </span>
            </button>
          );
        })}
        <p className="muted small">
          棒グラフ：<span className="legend done" />
          できた <span className="legend plan" />
          貼ってある
        </p>
      </section>
    </>
  );
}

function TaskForm({ task, isNew, onClose }: { task: Task; isNew: boolean; onClose: () => void }) {
  const { data, apply } = useApp();
  const [t, setT] = useState(task);
  const autoDue = dueForIssued(data.settings.testDate, t.issued);
  const pieces = data.pieces.filter((p) => p.taskId === t.id);

  const save = () => {
    apply([put('tasks', { ...t, title: t.title.trim() })]);
    onClose();
  };
  const remove = () => {
    if (!confirm(`「${t.title}」を消しますか？貼ってある付箋（${pieces.length}枚）も消えます。`)) return;
    apply([del('tasks', t.id), ...pieces.map((p) => del('pieces', p.id))]);
    onClose();
  };

  return (
    <section className="card">
      <h2>{isNew ? '宿題を登録' : '宿題を直す'}</h2>
      <div className="label">教科</div>
      <div className="row">
        {SUBJECTS.map((s) => (
          <button
            key={s.name}
            className={`chip ${t.subject === s.name ? 'on' : ''}`}
            style={{ background: t.subject === s.name ? s.color : undefined }}
            onClick={() => setT({ ...t, subject: s.name })}>
            {s.name}
          </button>
        ))}
      </div>
      <label>
        やること
        <input value={t.title} onChange={(e) => setT({ ...t, title: e.target.value })} placeholder="例：漢字ドリル p10〜13" />
      </label>
      <label>
        かかる時間
        <MinutesSelect value={t.minutes} onChange={(minutes) => setT({ ...t, minutes })} />
      </label>
      <div className="grid2">
        <label>
          出る日（この日からできる）
          <input
            type="date"
            value={t.issued}
            onChange={(e) => {
              const issued = e.target.value;
              if (!issued) return;
              // 締め切りを自動のままにしていたら、出る日に合わせて変える
              const due = t.due === autoDue ? dueForIssued(data.settings.testDate, issued) : t.due;
              setT({ ...t, issued, due });
            }}
          />
        </label>
        <label>
          締め切り（この日までに終わらせる）
          <input type="date" value={t.due} onChange={(e) => e.target.value && setT({ ...t, due: e.target.value })} />
        </label>
      </div>
      <p className="muted small">
        ふつうの締め切りはテストの前日（{fmtDate(autoDue)}）です。
        {t.due !== autoDue && (
          <button className="link" onClick={() => setT({ ...t, due: autoDue })}>
            ふつうにもどす
          </button>
        )}
      </p>
      {t.due < t.issued && <p className="warn">締め切りが、出る日より前になっています。</p>}
      {!isNew && (
        <label className="check">
          <input type="checkbox" checked={t.done} onChange={(e) => setT({ ...t, done: e.target.checked })} />
          全部終わった（付箋を貼らずに終わったときなど）
        </label>
      )}
      <div className="row">
        <button className="btn" disabled={!t.title.trim() || t.due < t.issued} onClick={save}>
          {isNew ? '登録' : '保存'}
        </button>
        <button className="btn sub" onClick={onClose}>
          やめる
        </button>
        {!isNew && (
          <button className="btn danger small" onClick={remove}>
            消す
          </button>
        )}
      </div>
    </section>
  );
}
