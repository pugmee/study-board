import { useState } from 'react';

import { WEEKDAYS } from '../date';
import { newId, SUBJECTS, subjectColor } from '../logic';
import { del, put, useApp } from '../store';
import type { Template } from '../types';
import { MinutesSelect } from './MinutesSelect';

/** いつもの宿題（ひな形）の編集 */
export function Templates() {
  const { data, kid, apply } = useApp();
  const list = data.templates.filter((t) => t.kidId === kid.id);
  const [draft, setDraft] = useState<Template | null>(null);

  const blank = (): Template => ({
    id: newId(),
    kidId: kid.id,
    subject: SUBJECTS[0].name,
    title: '',
    minutes: 30,
    weekday: SUBJECTS[0].weekday,
    order: list.reduce((m, t) => Math.max(m, t.order + 1), 0),
  });

  return (
    <section className="card">
      <h2>いつもの宿題（ひな形）</h2>
      <p className="muted">
        毎回出る宿題を登録しておくと、「まとめて登録」でテストごとに自動で作れます。宿題が出る曜日は授業の曜日です。
        大きい宿題は「漢字ドリル①」「漢字ドリル②」のように分けて登録すると、計画が立てやすくなります。
      </p>
      {list.map((tp) =>
        draft?.id === tp.id ? (
          <TemplateForm key={tp.id} draft={draft} setDraft={setDraft} onSave={() => (apply([put('templates', draft)]), setDraft(null))} />
        ) : (
          <div key={tp.id} className="tpl-row">
            <span className="dot" style={{ background: subjectColor(tp.subject) }} />
            <span className="task-main">
              {tp.subject}：{tp.title}
              <span className="muted">
                {' '}
                {WEEKDAYS[tp.weekday]}曜に出る・{tp.minutes}分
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
        <TemplateForm draft={draft} setDraft={setDraft} onSave={() => (apply([put('templates', draft)]), setDraft(null))} />
      ) : (
        <button className="btn sub" onClick={() => setDraft(blank())}>
          ＋ ひな形を追加
        </button>
      )}
    </section>
  );
}

function TemplateForm({
  draft,
  setDraft,
  onSave,
}: {
  draft: Template;
  setDraft: (t: Template | null) => void;
  onSave: () => void;
}) {
  return (
    <div className="subform">
      <div className="row">
        {SUBJECTS.map((s) => (
          <button
            key={s.name}
            className={`chip ${draft.subject === s.name ? 'on' : ''}`}
            style={{ background: draft.subject === s.name ? s.color : undefined }}
            onClick={() => setDraft({ ...draft, subject: s.name, weekday: s.weekday })}>
            {s.name}
          </button>
        ))}
      </div>
      <input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="例：漢字ドリル" />
      <div className="grid2">
        <label>
          出る曜日
          <select value={draft.weekday} onChange={(e) => setDraft({ ...draft, weekday: Number(e.target.value) })}>
            {WEEKDAYS.map((w, i) => (
              <option key={i} value={i}>
                {w}曜
              </option>
            ))}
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
