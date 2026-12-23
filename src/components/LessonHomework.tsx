import { useState } from 'react';

import { autoTitle } from '../auto';
import { addDays, fmtDate, fmtMinutes, fmtTime, toKey, WEEKDAYS } from '../date';
import { newId, SUBJECTS, subjectColor } from '../logic';
import { blockLabel, isRegular, lessonNoFor, occursOn, subjectsOf } from '../schedule';
import { del, put, useApp } from '../store';
import type { Block, Template } from '../types';
import { MinutesSelect } from './MinutesSelect';

/** 塾の通常授業ごとに、毎回出る宿題を決める画面 */
export function LessonHomework({ onClose }: { onClose: () => void }) {
  const { data, kid, now } = useApp();
  const today = toKey(now);
  const lessons = data.blocks.filter((b) => b.kidId === kid.id && !b.date && isRegular(b));

  return (
    <>
      <section className="card">
        <div className="row spread">
          <h2>塾の授業の宿題</h2>
          <button className="btn sub small" onClick={onClose}>
            もどる
          </button>
        </div>
        <p className="muted">
          通常授業ごとに、毎回出る宿題を登録します。前もって計画できるように、授業の2週間前に、その回が入った付箋（例：漢字（第6回））が自動でできます。
          締め切りは、その授業のあとの育成テストの前日です。
        </p>
        {lessons.length === 0 && (
          <p className="warn">
            まだ通常授業がありません。「予定」タブの「＋ 塾の予定を追加」→「通常授業」で、授業を登録してください。
          </p>
        )}
      </section>
      {lessons.map((b) => (
        <LessonCard key={b.id} block={b} today={today} />
      ))}
    </>
  );
}

function LessonCard({ block, today }: { block: Block; today: string }) {
  const { data, kid, apply } = useApp();
  const items = data.templates.filter((t) => t.lessonBlockId === block.id);
  // この授業の教科（いくつかあるときは、宿題ごとに選ぶ）
  const subjects = SUBJECTS.filter((s) => s.name !== 'その他' && block.lesson!.name.includes(s.name)).map((s) => s.name);
  if (subjects.length === 0) subjects.push('その他');
  const [subject, setSubject] = useState(subjects[0]);
  const subjectNow = subjects.includes(subject) ? subject : subjects[0];
  const [title, setTitle] = useState('');
  const [minutes, setMinutes] = useState(30);
  const [editing, setEditing] = useState<Template | null>(null);

  // 次の授業（今日をふくむ）
  let next: string | null = null;
  for (let d = today; d <= addDays(today, 60); d = addDays(d, 1)) {
    if (occursOn(block, d) && subjectsOf(block).some((s) => lessonNoFor(data.blocks, block, d, s) !== null)) {
      next = d;
      break;
    }
  }
  // 次の授業の、教科ごとの回
  const noOf = (s: string) => (next ? lessonNoFor(data.blocks, block, next, s) : null);

  const add = () => {
    const tp: Template = {
      id: newId(),
      kidId: kid.id,
      subject: subjectNow,
      title: title.trim(),
      minutes,
      weekday: block.weekdays[0] ?? 1,
      order: data.templates.reduce((m, t) => Math.max(m, t.order + 1), 0),
      lessonBlockId: block.id,
      // 直近1週間の授業の分から作る
      since: addDays(today, -7),
    };
    apply([put('templates', tp)]);
    setTitle('');
  };

  return (
    <section className="card">
      <h2>
        {subjects.map((s) => (
          <span key={s} className="dot" style={{ background: subjectColor(s) }} />
        ))}
        {block.title} {block.lesson!.name}
        <span className="muted">
          {' '}
          （{block.weekdays.map((w) => WEEKDAYS[w]).join('・')} {fmtTime(block.start)}〜{fmtTime(block.end)}）
        </span>
      </h2>
      <p className="muted">
        {next ? `次の授業：${fmtDate(next)} ${blockLabel(block, next, data.blocks)}` : '次の授業が見つかりません（予定の期間や回の数え方を確かめてください）'}
      </p>

      {items.length === 0 && <p className="muted">毎回出る宿題はまだありません。</p>}
      {items.map((tp) =>
        editing?.id === tp.id ? (
          <div key={tp.id} className="subform">
            <SubjectChips subjects={subjects} value={editing.subject} onChange={(s) => setEditing({ ...editing, subject: s })} />
            <input value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
            <div className="row">
              <span>かかる時間</span>
              <MinutesSelect value={editing.minutes} onChange={(m) => setEditing({ ...editing, minutes: m })} />
              <button
                className="btn"
                disabled={!editing.title.trim()}
                onClick={() => {
                  apply([put('templates', { ...editing, title: editing.title.trim() })]);
                  setEditing(null);
                }}>
                保存
              </button>
              <button className="btn sub" onClick={() => setEditing(null)}>
                やめる
              </button>
            </div>
            <p className="muted small">直した内容は、これからできる付箋に使われます（もうできている付箋はそのままです）。</p>
          </div>
        ) : (
          <div key={tp.id} className="tpl-row">
            <span className="task-main">
              <span className="dot" style={{ background: subjectColor(tp.subject) }} />
              <b>{subjects.length > 1 && `${tp.subject} `}{tp.title}</b>
              <span className="muted">
                {' '}
                {fmtMinutes(tp.minutes)}
                {next && `　→ 次の付箋「${autoTitle(tp, noOf(tp.subject))}」`}
              </span>
            </span>
            <button className="btn sub small" onClick={() => setEditing(tp)}>
              直す
            </button>
            <button
              className="btn danger small"
              onClick={() => confirm(`「${tp.title}」をやめますか？（もうできている付箋は消えません）`) && apply([del('templates', tp.id)])}>
              消す
            </button>
          </div>
        ),
      )}

      <div className="subform">
        <div className="label">毎回出る宿題を追加</div>
        <SubjectChips subjects={subjects} value={subjectNow} onChange={setSubject} />
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="例：漢字　／　計算 第◯回のページ" />
        <div className="row">
          <span>かかる時間</span>
          <MinutesSelect value={minutes} onChange={setMinutes} />
          <button className="btn" disabled={!title.trim()} onClick={add}>
            追加
          </button>
        </div>
        {title.trim() && next && <p className="muted small">次の授業（{fmtDate(next)}）の付箋：「{autoTitle({ title: title.trim() } as Template, noOf(subjectNow))}」</p>}
      </div>
    </section>
  );
}

/** 授業に教科が2つ以上あるときだけ、どの教科の宿題かを選ぶ */
function SubjectChips({ subjects, value, onChange }: { subjects: string[]; value: string; onChange: (s: string) => void }) {
  if (subjects.length < 2) return null;
  return (
    <div className="row">
      {subjects.map((s) => (
        <button key={s} className={`chip ${value === s ? 'on' : ''}`} style={{ background: value === s ? subjectColor(s) : undefined }} onClick={() => onChange(s)}>
          {s}
        </button>
      ))}
    </div>
  );
}
