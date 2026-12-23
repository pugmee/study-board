import { useState } from 'react';

import { fmtDate, fmtTime, toKey, WEEKDAYS } from '../date';
import { Problems, TimeRange, WeekdayChips } from '../components/PlanParts';
import { newId } from '../logic';
import { jukuDraft, schoolDraft, specialDraft, termsOf, type JukuDraft, type SchoolDraft, type SpecialDraft, type TermInfo } from '../plan';
import { testName } from '../schedule';
import { del, put, useApp } from '../store';
import { termDraft, type TermDraft } from '../term';
import { DEADLINE_TEST, type Block } from '../types';
import { JukuEditor } from './JukuEditor';
import { SchoolEditor } from './SchoolEditor';
import { SpecialEditor } from './SpecialEditor';
import { TermEditor } from './TermEditor';
import { TestForm } from './TestForm';

const PRESETS = ['習い事', '夕ごはん', 'お風呂', '寝る', '病院', '行事'];
const ORDER = [1, 2, 3, 4, 5, 6, 0];

type View =
  | { kind: 'block'; block: Block; isNew: boolean }
  | { kind: 'test'; block: Block; isNew: boolean }
  | { kind: 'school'; draft: SchoolDraft }
  | { kind: 'juku'; draft: JukuDraft }
  | { kind: 'special'; draft: SpecialDraft }
  | { kind: 'legacy'; draft: TermDraft };

/** 予定：勉強できない時間（学校・塾・習い事・テストなど） */
export function Schedule() {
  const { data, kid, now } = useApp();
  const today = toKey(now);
  const [view, setView] = useState<View | null>(null);
  const [jukuMenu, setJukuMenu] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const mine = data.blocks.filter((b) => b.kidId === kid.id);
  const weekly = mine.filter((b) => !b.date && !b.dates && (!b.to || b.to >= today));
  const ended = mine.filter((b) => !b.date && !b.dates && b.to && b.to < today);
  const tests = mine.filter((b) => b.test && b.date && (showPast || b.date >= today)).sort((a, b) => a.date!.localeCompare(b.date!));
  const once = mine.filter((b) => !b.test && b.date && b.date >= today).sort((a, b) => a.date!.localeCompare(b.date!));
  const terms = termsOf(data.blocks, kid.id);
  const school = terms.filter((t) => t.kind === 'school');
  const regular = terms.filter((t) => t.kind === 'regular');
  const special = terms.filter((t) => t.kind === 'special');
  const legacy = terms.filter((t) => t.kind === null);

  const close = () => {
    setView(null);
    setJukuMenu(false);
  };
  if (view?.kind === 'block') return <BlockForm draft={view.block} isNew={view.isNew} onClose={close} />;
  if (view?.kind === 'test') return <TestForm draft={view.block} isNew={view.isNew} onClose={close} />;
  if (view?.kind === 'school') return <SchoolEditor draft={view.draft} onClose={close} />;
  if (view?.kind === 'juku') return <JukuEditor draft={view.draft} onClose={close} />;
  if (view?.kind === 'special') return <SpecialEditor draft={view.draft} onClose={close} />;
  if (view?.kind === 'legacy') return <TermEditor draft={view.draft} onClose={close} />;

  const openTerm = (t: { id: string; kind: TermInfo['kind'] }) => {
    if (t.kind === 'school') setView({ kind: 'school', draft: schoolDraft(data.blocks, kid.id, t.id) });
    else if (t.kind === 'regular') setView({ kind: 'juku', draft: jukuDraft(data.blocks, kid.id, t.id) });
    else if (t.kind === 'special') setView({ kind: 'special', draft: specialDraft(data.blocks, kid.id, t.id) });
    else setView({ kind: 'legacy', draft: termDraft(data.blocks, kid.id, { edit: t.id }) });
  };
  const open = (b: Block) => {
    if (b.test) setView({ kind: 'test', block: b, isNew: false });
    else if (b.termId && !b.date) openTerm({ id: b.termId, kind: b.termKind ?? null });
    else setView({ kind: 'block', block: b, isNew: false });
  };
  const newTest = (): Block => ({ id: newId(), kidId: kid.id, title: DEADLINE_TEST, start: 9 * 60, end: 12 * 60, weekdays: [], date: today, test: { kind: DEADLINE_TEST } });
  const newBlock = (): Block => ({ id: newId(), kidId: kid.id, title: '', start: 16 * 60, end: 18 * 60, weekdays: [] });

  const termItem = (t: TermInfo, detail: string) => {
    const state = t.to && t.to < today ? 'ended' : t.from <= today ? 'current' : '';
    return (
      <button key={t.id} className={`term-item ${state}`} onClick={() => openTerm(t)}>
        <span>
          <b>{t.name}</b>
          <span className="muted">
            {' '}
            {t.from && fmtDate(t.from)}〜{t.to && fmtDate(t.to)}
            {state === 'ended' ? '（終わった）' : state === 'current' ? '（今）' : ''}
          </span>
        </span>
        <span className="muted small">{detail}</span>
        <span className="term-open">見る・直す ›</span>
      </button>
    );
  };
  const schoolDetail = (t: TermInfo) =>
    ORDER.filter((wd) => t.blocks.some((b) => b.weekdays.includes(wd)))
      .map((wd) => {
        const b = t.blocks.find((x) => x.weekdays.includes(wd))!;
        return `${WEEKDAYS[wd]} ${fmtTime(b.start)}〜${fmtTime(b.end)}`;
      })
      .join('　');
  const jukuDetail = (t: TermInfo) =>
    [...t.blocks]
      .sort((a, b) => ORDER.indexOf(a.weekdays[0]) - ORDER.indexOf(b.weekdays[0]) || a.start - b.start)
      .map((b) => `${b.weekdays.map((w) => WEEKDAYS[w]).join('')} ${b.lesson?.name ?? ''} ${fmtTime(b.start)}〜${fmtTime(b.end)}`).join('　');
  const specialDetail = (t: TermInfo) => `${new Set(t.blocks.flatMap((b) => b.dates ?? [])).size}日`;

  const item = (b: Block) => (
    <button key={b.id} className={`block-row ${b.lesson ? 'lesson' : ''}`} onClick={() => open(b)}>
      <span className="block-time">
        {fmtTime(b.start)}〜{fmtTime(b.end)}
      </span>
      {b.title}
      {b.lesson && ` ${b.lesson.kind === 'special' ? '特別 ' : ''}${b.lesson.name}`}
      {b.termName ? (
        <span className="period-tag">{b.termName}</span>
      ) : (
        (b.from || b.to) && (
          <span className="period-tag">
            {b.from ? fmtDate(b.from) : ''}〜{b.to ? fmtDate(b.to) : ''}
          </span>
        )
      )}
    </button>
  );

  return (
    <>
      <section className="card">
        <h2>{kid.name}の予定</h2>
        <p className="muted">学校・塾・習い事・テストなどを入れると、「計画」で空いている時間がわかります。</p>
        <div className="row">
          <button className="btn" onClick={() => setView({ kind: 'block', block: newBlock(), isNew: true })}>
            ＋ 予定を追加
          </button>
          <button className="btn" onClick={() => setJukuMenu(!jukuMenu)}>
            ＋ 塾の予定を追加
          </button>
          <button className="btn" onClick={() => setView({ kind: 'school', draft: schoolDraft(data.blocks, kid.id) })}>
            ＋ 学校の予定を追加
          </button>
          <button className="btn" onClick={() => setView({ kind: 'test', block: newTest(), isNew: true })}>
            ＋ テストを追加
          </button>
        </div>
        {jukuMenu && (
          <div className="subform">
            <div className="label">どちらを入れますか？</div>
            <div className="row">
              <button className="btn sub" onClick={() => setView({ kind: 'juku', draft: jukuDraft(data.blocks, kid.id) })}>
                通常授業（前期・後期の時間割）
              </button>
              <button className="btn sub" onClick={() => setView({ kind: 'special', draft: specialDraft(data.blocks, kid.id) })}>
                特別授業（夏期講習など）
              </button>
            </div>
          </div>
        )}
        <p className="muted small">学校と塾は、学期や前期・後期のはじめに、まとめて入れます。習い事や病院などは「＋ 予定を追加」で入れます。</p>
      </section>

      <section className="card">
        <h2>学校の予定</h2>
        {school.length === 0 && <p className="muted">まだありません。「＋ 学校の予定を追加」で、学期ごとに入れます。</p>}
        {school.map((t) => termItem(t, schoolDetail(t)))}
      </section>

      <section className="card">
        <h2>塾の予定</h2>
        {regular.length + special.length === 0 && <p className="muted">まだありません。「＋ 塾の予定を追加」で、前期・後期の時間割や講習を入れます。</p>}
        {regular.length > 0 && <div className="label">通常授業</div>}
        {regular.map((t) => termItem(t, jukuDetail(t)))}
        {special.length > 0 && <div className="label">特別授業（講習）</div>}
        {special.map((t) => termItem(t, specialDetail(t)))}
      </section>

      {legacy.length > 0 && (
        <section className="card">
          <h2>前の入れ方で入れた予定</h2>
          <p className="muted small">前の「学期ごとの予定」の表で入れたものです。今までどおり見る・直すことができます。</p>
          {legacy.map((t) => termItem(t, `${t.blocks.length}件`))}
        </section>
      )}

      <section className="card">
        <h2>テスト</h2>
        <p className="muted">宿題の締め切りは、{DEADLINE_TEST}の前日になります。</p>
        {tests.length === 0 && <p className="muted">これからのテストはまだありません。</p>}
        {tests.map((b) => (
          <div key={b.id} className="week-day">
            <div className="wd wide">{fmtDate(b.date!)}</div>
            <div className="week-list">
              <button className={`block-row test ${b.test?.kind === DEADLINE_TEST ? 'deadline' : ''}`} onClick={() => open(b)}>
                <span className="block-time">
                  {fmtTime(b.start)}〜{fmtTime(b.end)}
                </span>
                {testName(b)}
              </button>
            </div>
          </div>
        ))}
        <button className="link left" onClick={() => setShowPast(!showPast)}>
          {showPast ? '終わったテストをかくす' : '終わったテストも見る'}
        </button>
      </section>

      <section className="card">
        <h2>毎週の予定</h2>
        {weekly.length === 0 && <p className="muted">まだありません。</p>}
        {ORDER.map((wd) => {
          const list = weekly.filter((b) => b.weekdays.includes(wd)).sort((a, b) => a.start - b.start);
          if (list.length === 0) return null;
          return (
            <div key={wd} className="week-day">
              <div className={`wd ${wd === 0 ? 'sun' : wd === 6 ? 'sat' : ''}`}>{WEEKDAYS[wd]}</div>
              <div className="week-list">{list.map(item)}</div>
            </div>
          );
        })}
        {ended.length > 0 && (
          <details>
            <summary className="muted">期間が終わった予定（{ended.length}件）</summary>
            <div className="week-list">{ended.map(item)}</div>
          </details>
        )}
      </section>

      <section className="card">
        <h2>1日だけの予定</h2>
        {once.length === 0 && <p className="muted">まだありません。（行事や病院など）</p>}
        {once.map((b) => (
          <div key={b.id} className="week-day">
            <div className="wd wide">{fmtDate(b.date!)}</div>
            <div className="week-list">{item(b)}</div>
          </div>
        ))}
      </section>
    </>
  );
}

/** 1つずつ入れる予定（習い事・病院・行事など） */
function BlockForm({ draft, isNew, onClose }: { draft: Block; isNew: boolean; onClose: () => void }) {
  const { data, kid, apply } = useApp();
  const [b, setB] = useState(draft);
  const [mode, setMode] = useState<'weekly' | 'once'>(draft.date ? 'once' : 'weekly');
  const [hasPeriod, setHasPeriod] = useState(!!(draft.from || draft.to));
  const others = data.kids.filter((k) => k.id !== kid.id);
  const [copyTo, setCopyTo] = useState<string[]>([]);

  const problems: string[] = [];
  if (!b.title.trim()) problems.push('名前を入れてください');
  if (b.end <= b.start) problems.push('おわりの時刻を、はじまりより後にしてください');
  if (mode === 'once' && !b.date) problems.push('日付を入れてください');
  if (mode === 'weekly' && b.weekdays.length === 0) problems.push('曜日を選んでください');
  if (mode === 'weekly' && hasPeriod && b.from && b.to && b.from > b.to) problems.push('「いつまで」を「いつから」より後にしてください');

  const build = (): Block =>
    mode === 'once'
      ? { ...b, title: b.title.trim(), weekdays: [], from: undefined, to: undefined, test: undefined }
      : {
          ...b,
          title: b.title.trim(),
          date: undefined,
          test: undefined,
          from: hasPeriod ? b.from || undefined : undefined,
          to: hasPeriod ? b.to || undefined : undefined,
        };

  const save = () => {
    const x = build();
    apply([put('blocks', x), ...copyTo.map((kidId) => put('blocks', { ...x, id: newId(), kidId }))]);
    onClose();
  };
  const toggleDay = (wd: number) => setB((v) => ({ ...v, weekdays: v.weekdays.includes(wd) ? v.weekdays.filter((x) => x !== wd) : [...v.weekdays, wd] }));

  return (
    <section className="card">
      <h2>{isNew ? '予定を追加' : '予定を直す'}</h2>
      <div className="row">
        <button className={`chip ${mode === 'weekly' ? 'on' : ''}`} onClick={() => setMode('weekly')}>
          毎週
        </button>
        <button className={`chip ${mode === 'once' ? 'on' : ''}`} onClick={() => setMode('once')}>
          1日だけ
        </button>
      </div>
      <div className="row">
        {PRESETS.map((p) => (
          <button key={p} className={`chip ${b.title === p ? 'on' : ''}`} onClick={() => setB({ ...b, title: p })}>
            {p}
          </button>
        ))}
      </div>
      <label>
        名前
        <input value={b.title} onChange={(e) => setB({ ...b, title: e.target.value })} placeholder="例：スイミング" />
      </label>
      <div className="label">時間</div>
      <TimeRange start={b.start} end={b.end} onChange={(start, end) => setB({ ...b, start, end })} />

      {mode === 'weekly' && (
        <>
          <div className="label">曜日</div>
          <WeekdayChips value={b.weekdays} onToggle={toggleDay} />
          <label className="check">
            <input type="checkbox" checked={hasPeriod} onChange={(e) => setHasPeriod(e.target.checked)} />
            期間を決める（夏休みだけ・夏休みの前まで、など）
          </label>
          {hasPeriod && (
            <div className="grid2">
              <label>
                いつから（空ならずっと前から）
                <input type="date" value={b.from ?? ''} onChange={(e) => setB({ ...b, from: e.target.value || undefined })} />
              </label>
              <label>
                いつまで（空ならずっと先まで）
                <input type="date" value={b.to ?? ''} onChange={(e) => setB({ ...b, to: e.target.value || undefined })} />
              </label>
            </div>
          )}
        </>
      )}
      {mode === 'once' && (
        <label>
          日付
          <input type="date" value={b.date ?? ''} onChange={(e) => setB({ ...b, date: e.target.value || undefined })} />
        </label>
      )}

      {(b.skips?.length ?? 0) > 0 && (
        <p className="muted small">
          休みにした日：
          {b.skips!.map((d) => (
            <span key={d} className="skip">
              {fmtDate(d)}
              <button className="link" onClick={() => setB({ ...b, skips: b.skips!.filter((x) => x !== d) })}>
                取り消す
              </button>
            </span>
          ))}
        </p>
      )}
      {Object.keys(b.overrides ?? {}).length > 0 && (
        <p className="muted small">
          この日だけ時間を変えた日：
          {Object.entries(b.overrides!)
            .sort(([x], [y]) => x.localeCompare(y))
            .map(([d, t]) => (
              <span key={d} className="skip">
                {fmtDate(d)} {fmtTime(t.start)}〜{fmtTime(t.end)}
                <button
                  className="link"
                  onClick={() => {
                    const overrides = { ...b.overrides };
                    delete overrides[d];
                    setB({ ...b, overrides });
                  }}>
                  取り消す
                </button>
              </span>
            ))}
        </p>
      )}

      {isNew &&
        others.map((k) => (
          <label key={k.id} className="check">
            <input type="checkbox" checked={copyTo.includes(k.id)} onChange={(e) => setCopyTo(e.target.checked ? [...copyTo, k.id] : copyTo.filter((x) => x !== k.id))} />
            {k.name}にも同じ予定を入れる
          </label>
        ))}

      <Problems list={problems} />
      <div className="row">
        <button className="btn" disabled={problems.length > 0} onClick={save}>
          保存
        </button>
        <button className="btn sub" onClick={onClose}>
          やめる
        </button>
        {!isNew && (
          <button
            className="btn danger small"
            onClick={() => {
              if (!confirm(`「${b.title}」を消しますか？`)) return;
              apply([del('blocks', b.id)]);
              onClose();
            }}>
            消す
          </button>
        )}
      </div>
    </section>
  );
}
