import { useState } from 'react';

import { LessonHomework } from '../components/LessonHomework';
import { MinutesSelect } from '../components/MinutesSelect';
import { Templates } from '../components/Templates';
import { addDays, fmtDate, fmtMinutes, latestWeekday, toKey, weekday } from '../date';
import { blocksOn, dueForIssued, followingTest, issueDays, lessonOn, nextTest, prevTest, testName } from '../schedule';
import { newId, progress, SUBJECTS, subjectColor } from '../logic';
import { bump, findNumber, nextFromTemplate, nextSuggestions } from '../numbering';
import { del, put, useApp } from '../store';
import type { Task, Template } from '../types';

/** 宿題：登録・直す・ひな形 */
export function Tasks() {
  const { data, kid, now, apply } = useApp();
  const today = toKey(now);
  const [test, setTest] = useState(() => nextTest(data, kid.id, today));
  const [editing, setEditing] = useState<Task | null>(null);
  const [showTemplates, setShowTemplates] = useState(false);
  const [lessonScreen, setLessonScreen] = useState(false);

  const testBlock = blocksOn(data.blocks, kid.id, test).find((b) => b.test);
  const testTitle = testBlock ? testName(testBlock) : 'テスト';
  const templates = data.templates.filter((t) => t.kidId === kid.id);
  // このテストに向けた宿題（締め切りがこの2週間の中）
  const tasks = data.tasks
    .filter((t) => t.kidId === kid.id && t.due > prevTest(data, kid.id, test) && t.due <= test)
    .sort((a, b) => a.issued.localeCompare(b.issued) || a.subject.localeCompare(b.subject));

  // ひな形から、このテストの分をまとめて作る（もう登録してあるものは作らない）
  const missing = templates
    .filter((tp) => !tp.lessonBlockId)
    .flatMap((tp) =>
    issueDays(data, kid.id, test)
      .filter((d) => weekday(d) === tp.weekday)
      .filter((d) => !data.tasks.some((t) => t.templateId === tp.id && t.issued === d))
      .map((d, i) => fromTemplate(tp, d, i)),
  );
  function fromTemplate(tp: Template, issued: string, offset = 0): Task {
    // その日の授業の回がわかれば、名前につける（例：漢字（第3回））
    const no = lessonOn(data, kid.id, issued, tp.subject);
    // 授業の回がなければ、同じひな形の前の宿題の番号の続き（例：計算 4日目 → 5日目）
    const next = nextFromTemplate(data.tasks, tp.id, tp.title);
    return {
      id: newId(),
      kidId: kid.id,
      subject: tp.subject,
      title: no !== null ? `${tp.title}（第${no}回）` : bump(next, offset),
      minutes: tp.minutes,
      issued,
      due: dueForIssued(data, kid.id, issued),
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
    due: dueForIssued(data, kid.id, today),
    done: false,
    createdAt: Date.now(),
  });

  const suggestions = nextSuggestions(data.tasks, kid.id);

  if (lessonScreen) return <LessonHomework onClose={() => setLessonScreen(false)} />;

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
        <button className="btn sub small" onClick={() => setTest(prevTest(data, kid.id, test))}>
          ◀ 前
        </button>
        <div className="period-title">
          {testTitle} {fmtDate(test)} に向けた宿題
        </div>
        <button className="btn sub small" onClick={() => setTest(followingTest(data, kid.id, test))}>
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
              {templates.filter((tp) => !tp.lessonBlockId).map((tp) => (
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
        {suggestions.length > 0 && (
          <>
            <div className="label">前の続きを登録（番号を1つ進めます）</div>
            <div className="row">
              {suggestions.map((sg) => (
                <button
                  key={sg.id}
                  className="chip"
                  style={{ background: subjectColor(sg.subject) }}
                  onClick={() => setEditing({ ...blank(), subject: sg.subject, title: sg.title, minutes: sg.minutes })}>
                  {sg.subject} {sg.title}
                </button>
              ))}
            </div>
          </>
        )}
        <div className="row">
          <button className="btn sub" onClick={() => setEditing(blank())}>
            ＋ 新しい宿題
          </button>
          <button className="btn sub" onClick={() => setLessonScreen(true)}>
            塾の授業の宿題（毎回出る宿題）
          </button>
          <button className="btn sub" onClick={() => setShowTemplates(!showTemplates)}>
            {showTemplates ? 'ひな形を閉じる' : '曜日で出る宿題（ひな形）'}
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
                  <span className="bar-done" style={{ width: `${(pr.doneMin / Math.max(1, pr.doneMin + pr.remaining)) * 100}%` }} />
                  <span
                    className="bar-plan"
                    style={{ width: `${(Math.min(pr.plannedMin, pr.remaining) / Math.max(1, pr.doneMin + pr.remaining)) * 100}%` }}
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
  const autoDue = dueForIssued(data, t.kidId, t.issued);
  // 番号を進めながら、続けていくつ作るか（新しく登録するときだけ）
  const [count, setCount] = useState(1);
  const [gap, setGap] = useState(1);
  const numbered = findNumber(t.title) !== null;
  const series = (): Task[] =>
    Array.from({ length: isNew && numbered ? count : 1 }, (_, i) => {
      const issued = addDays(t.issued, i * gap);
      return {
        ...t,
        id: i === 0 ? t.id : newId(),
        title: bump(t.title.trim(), i),
        issued,
        // 締め切りをふつうのままにしていたら、それぞれの出る日に合わせる
        due: t.due === autoDue ? dueForIssued(data, t.kidId, issued) : t.due,
        createdAt: Date.now() + i,
      };
    });
  const pieces = data.pieces.filter((p) => p.taskId === t.id);

  const save = () => {
    const title = t.title.trim();
    // 自動で作った宿題は、手で直したところを覚えておき、自動では直さない
    const marks = t.auto
      ? {
          titleEdited: t.titleEdited || title !== task.title,
          dueEdited: t.dueEdited || t.due !== task.due,
          issuedEdited: t.issuedEdited || t.issued !== task.issued,
        }
      : {};
    if (isNew) apply(series().map((x) => put('tasks', x)));
    else apply([put('tasks', { ...t, title, ...marks })]);
    onClose();
  };
  const remove = () => {
    if (!confirm(`「${t.title}」を消しますか？貼ってある付箋（${pieces.length}枚）も消えます。`)) return;
    // 自動で作った宿題は、また作られないように「消した」印を残す
    const removeTask = t.auto ? put('tasks', { ...t, deleted: true }) : del('tasks', t.id);
    apply([removeTask, ...pieces.map((p) => del('pieces', p.id))]);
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
        <div className="row nowrap">
          <input value={t.title} onChange={(e) => setT({ ...t, title: e.target.value })} placeholder="例：漢字 第1回、計算 3日目" />
          {numbered && (
            <>
              <button className="btn sub" onClick={() => setT({ ...t, title: bump(t.title, -1) })}>
                −1
              </button>
              <button className="btn sub" onClick={() => setT({ ...t, title: bump(t.title, 1) })}>
                ＋1
              </button>
            </>
          )}
        </div>
      </label>
      {isNew && numbered && (
        <div className="subform">
          <div className="row">
            <span>続けてまとめて作る：</span>
            <select value={count} onChange={(e) => setCount(Number(e.target.value))} style={{ width: 'auto' }}>
              {Array.from({ length: 14 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n === 1 ? 'これ1つだけ' : `${n}個`}
                </option>
              ))}
            </select>
            {count > 1 &&
              [
                [0, '同じ日に出る'],
                [1, '1日ずつ'],
                [7, '1週間ずつ'],
              ].map(([g, label]) => (
                <button key={g} className={`chip ${gap === g ? 'on' : ''}`} onClick={() => setGap(g as number)}>
                  {label}
                </button>
              ))}
          </div>
          {count > 1 && (
            <p className="muted small">
              {series()
                .map((x) => `${x.title}（${fmtDate(x.issued)}）`)
                .join('、')}
            </p>
          )}
        </div>
      )}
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
              const due = t.due === autoDue ? dueForIssued(data, t.kidId, issued) : t.due;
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
        ふつうの締め切りは育成テストの前日（{fmtDate(autoDue)}）です。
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
          {isNew ? (numbered && count > 1 ? `${count}個 登録` : '登録') : '保存'}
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
