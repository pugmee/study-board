import { useState } from 'react';

import { addDays, todayKey, WEEKDAYS } from '../date';
import { newId, SUBJECTS, subjectColor } from '../logic';
import { del, put, useApp } from '../store';
import type { Block, Template } from '../types';
import { MinutesSelect } from './MinutesSelect';

/** いつもの宿題（ひな形）の編集 */
export function Templates() {
  const { data, kid, apply } = useApp();
  const list = data.templates.filter((t) => t.kidId === kid.id);
  const [draft, setDraft] = useState<Template | null>(null);
  // 回を数えている塾の授業（毎週の予定）
  const lessons = data.blocks.filter((b) => b.kidId === kid.id && b.lesson && !b.date);

  const timing = (tp: Template) => {
    if (tp.lessonBlockId) {
      const b = data.blocks.find((x) => x.id === tp.lessonBlockId);
      return b ? `${b.title} ${b.lesson?.name ?? ''}の授業のあと（自動）` : '（授業の予定が見つかりません）';
    }
    return `${WEEKDAYS[tp.weekday]}曜に出る`;
  };

  const blank = (): Template => ({
    id: newId(),
    kidId: kid.id,
    subject: SUBJECTS[0].name,
    title: '',
    minutes: 30,
    weekday: SUBJECTS[0].weekday,
    order: list.reduce((m, t) => Math.max(m, t.order + 1), 0),
  });

  const save = (tp: Template) => {
    // 「授業のあと」にしたときは、直近1週間の授業の分から自動で作る（それより前のぶんは作らない）
    const before = data.templates.find((x) => x.id === tp.id);
    const since = tp.lessonBlockId && tp.lessonBlockId !== before?.lessonBlockId ? addDays(todayKey(), -7) : tp.since;
    apply([put('templates', { ...tp, since })]);
    setDraft(null);
  };

  return (
    <section className="card">
      <h2>いつもの宿題（ひな形）</h2>
      <p className="muted">
        毎回出る宿題を登録しておきます。出るタイミングを「塾の授業のあと」にすると、授業の日に付箋が自動でできます（2週間先の分まで）。
        「曜日」にすると、「まとめて登録」でテストごとに作れます。大きい宿題は「漢字ドリル①」「②」のように分けて登録すると、計画が立てやすくなります。
      </p>
      {lessons.length === 0 && (
        <p className="muted small">
          ※「塾の授業のあと」を選ぶには、先に「予定」タブで塾の予定を作り、「塾の授業（第◯回を自動で数える）」にチェックを入れてください。
        </p>
      )}
      {list.map((tp) =>
        draft?.id === tp.id ? (
          <TemplateForm key={tp.id} lessons={lessons} draft={draft} setDraft={setDraft} onSave={() => save(draft)} />
        ) : (
          <div key={tp.id} className="tpl-row">
            <span className="dot" style={{ background: subjectColor(tp.subject) }} />
            <span className="task-main">
              {tp.subject}：{tp.title}
              <span className="muted">
                {' '}
                {timing(tp)}・{tp.minutes}分
              </span>
            </span>
            <button className="btn sub small" onClick={() => setDraft(tp)}>
              直す
            </button>
            <button
              className="btn danger small"
              onClick={() => confirm(`ひな形「${tp.title}」を消しますか？（登録ずみの宿題は消えません）`) && apply([del('templates', tp.id)])}>
              消す
            </button>
          </div>
        ),
      )}
      {draft && !list.some((t) => t.id === draft.id) ? (
        <TemplateForm lessons={lessons} draft={draft} setDraft={setDraft} onSave={() => save(draft)} />
      ) : (
        <button className="btn sub" onClick={() => setDraft(blank())}>
          ＋ ひな形を追加
        </button>
      )}
    </section>
  );
}

function TemplateForm({
  lessons,
  draft,
  setDraft,
  onSave,
}: {
  lessons: Block[];
  draft: Template;
  setDraft: (t: Template | null) => void;
  onSave: () => void;
}) {
  const value = draft.lessonBlockId ? `L:${draft.lessonBlockId}` : `W:${draft.weekday}`;
  return (
    <div className="subform">
      <div className="row">
        {SUBJECTS.map((s) => (
          <button
            key={s.name}
            className={`chip ${draft.subject === s.name ? 'on' : ''}`}
            style={{ background: draft.subject === s.name ? s.color : undefined }}
            onClick={() => {
              // 教科を選ぶと、その教科の授業があれば「授業のあと」にする
              const lesson = lessons.find((b) => b.lesson?.name.includes(s.name));
              setDraft({ ...draft, subject: s.name, weekday: s.weekday, lessonBlockId: lesson?.id });
            }}>
            {s.name}
          </button>
        ))}
      </div>
      <input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="例：漢字ドリル" />
      <div className="grid2">
        <label>
          出るタイミング
          <select
            value={value}
            onChange={(e) => {
              const [kind, v] = e.target.value.split(':');
              setDraft(kind === 'L' ? { ...draft, lessonBlockId: v } : { ...draft, lessonBlockId: undefined, weekday: Number(v) });
            }}>
            {lessons.length > 0 && (
              <optgroup label="塾の授業のあと（自動で作る）">
                {lessons.map((b) => (
                  <option key={b.id} value={`L:${b.id}`}>
                    {b.title} {b.lesson?.name}（{b.weekdays.map((w) => WEEKDAYS[w]).join('・')}）
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="曜日（まとめて登録で作る）">
              {WEEKDAYS.map((w, i) => (
                <option key={i} value={`W:${i}`}>
                  {w}曜に出る
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        <label>
          かかる時間
          <MinutesSelect value={draft.minutes} onChange={(minutes) => setDraft({ ...draft, minutes })} />
        </label>
      </div>
      <div className="row">
        <button className="btn" disabled={!draft.title.trim()} onClick={onSave}>
          保存
        </button>
        <button className="btn sub" onClick={() => setDraft(null)}>
          やめる
        </button>
      </div>
    </div>
  );
}
