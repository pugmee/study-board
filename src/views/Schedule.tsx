import { useState } from 'react';

import { addDays, fmtDate, fmtTime, parseTime, timeValue, todayKey, toKey, weekday, WEEKDAYS } from '../date';
import { NumberInput } from '../components/NumberInput';
import { newId, SUBJECTS } from '../logic';
import { lessonNo, testName } from '../schedule';
import { del, put, useApp } from '../store';
import { termDraft, type TermDraft } from '../term';
import { TermEditor } from './TermEditor';
import { DEADLINE_TEST, type Block } from '../types';

const PRESETS = ['学校', '塾', '習い事', '夕ごはん', 'お風呂', '寝る'];
const TEST_KINDS = [DEADLINE_TEST, '公開模試', '組分けテスト'];
const ORDER = [1, 2, 3, 4, 5, 6, 0];

type Mode = 'weekly' | 'once' | 'test';

/** 予定：勉強できない時間（学校・塾・習い事・テストなど） */
export function Schedule() {
  const { data, kid, now } = useApp();
  const today = toKey(now);
  const [draft, setDraft] = useState<{ block: Block; mode: Mode } | null>(null);
  const [showPast, setShowPast] = useState(false);
  const [term, setTerm] = useState<TermDraft | null>(null);
  const mine = data.blocks.filter((b) => b.kidId === kid.id);
  const weekly = mine.filter((b) => !b.date && (!b.to || b.to >= today));
  const ended = mine.filter((b) => !b.date && b.to && b.to < today);
  const tests = mine
    .filter((b) => b.test && b.date && (showPast || b.date >= today))
    .sort((a, b) => a.date!.localeCompare(b.date!));
  const once = mine.filter((b) => !b.test && b.date && b.date >= today).sort((a, b) => a.date!.localeCompare(b.date!));

  const blank = (mode: Mode): Block =>
    mode === 'test'
      ? { id: newId(), kidId: kid.id, title: DEADLINE_TEST, start: 9 * 60, end: 12 * 60, weekdays: [], date: today, test: { kind: DEADLINE_TEST } }
      : { id: newId(), kidId: kid.id, title: '', start: 16 * 60, end: 18 * 60, weekdays: [] };

  const open = (b: Block) => setDraft({ block: b, mode: b.test ? 'test' : b.date ? 'once' : 'weekly' });

  if (term) return <TermEditor draft={term} onClose={() => setTerm(null)} />;

  // 学期ごとにまとめた予定
  const terms = [...new Map(mine.filter((b) => b.termId && !b.date).map((b) => [b.termId!, b])).values()]
    .map((b) => ({ id: b.termId!, name: b.termName ?? '', from: b.from ?? '', to: b.to ?? '', count: mine.filter((x) => x.termId === b.termId).length }))
    .sort((a, b) => a.from.localeCompare(b.from));
  const lastTerm = terms[terms.length - 1];

  if (draft)
    return (
      <BlockForm
        draft={draft.block}
        initialMode={draft.mode}
        isNew={!mine.some((b) => b.id === draft.block.id)}
        onClose={() => setDraft(null)}
      />
    );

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
          <button className="btn" onClick={() => setDraft({ block: blank('weekly'), mode: 'weekly' })}>
            ＋ 予定を1つ追加
          </button>
          <button
            className="btn"
            onClick={() =>
              setDraft({
                block: { ...blank('weekly'), title: '塾', start: 17 * 60, end: 19 * 60, lesson: { name: '国語', kind: 'regular', anchors: [{ date: today, no: 1 }] } },
                mode: 'weekly',
              })
            }>
            ＋ 塾の授業を追加
          </button>
          <button className="btn" onClick={() => setDraft({ block: blank('test'), mode: 'test' })}>
            ＋ テストを追加
          </button>
        </div>
      </section>

      <section className="card">
        <h2>学期ごとの予定</h2>
        <p className="muted">学校・塾・習い事などの毎週の予定を、学期ごとに表でまとめて入れられます。</p>
        {terms.map((t) => (
          <div key={t.id} className={`term-item ${t.to && t.to < today ? 'ended' : t.from <= today ? 'current' : ''}`}>
            <div>
              <b>{t.name}</b>
              <span className="muted">
                {' '}
                {t.from && fmtDate(t.from)}〜{t.to && fmtDate(t.to)}・{t.count}件{t.to && t.to < today ? '（終わった学期）' : t.from <= today ? '（今の学期）' : ''}
              </span>
            </div>
            <div className="row">
              <button className="btn sub small" onClick={() => setTerm(termDraft(data.blocks, kid.id, { edit: t.id }))}>
                見る・直す
              </button>
              <button className="btn sub small" onClick={() => setTerm(termDraft(data.blocks, kid.id, { copy: t.id }))}>
                コピーして次の学期を作る
              </button>
            </div>
          </div>
        ))}
        <div className="row">
          <button className="btn" onClick={() => setTerm(termDraft(data.blocks, kid.id, lastTerm ? { copy: lastTerm.id } : 'new'))}>
            ＋ 学期の予定をまとめて入れる
          </button>
          {lastTerm && (
            <button className="btn sub" onClick={() => setTerm(termDraft(data.blocks, kid.id, 'new'))}>
              ＋ 空の表から入れる
            </button>
          )}
        </div>
        {lastTerm && <p className="muted small">「＋ 学期の予定をまとめて入れる」は、いちばん新しい学期（{lastTerm.name}）の予定をコピーして始めます。</p>}
      </section>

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

function TimeInput({ label, value, onChange }: { label: string; value: number; onChange: (m: number) => void }) {
  return (
    <label>
      {label}
      <input
        type="time"
        step={300}
        value={timeValue(value)}
        onChange={(e) => {
          const m = parseTime(e.target.value);
          if (m !== null) onChange(m);
        }}
      />
    </label>
  );
}

function BlockForm({
  draft,
  initialMode,
  isNew,
  onClose,
}: {
  draft: Block;
  initialMode: Mode;
  isNew: boolean;
  onClose: () => void;
}) {
  const { data, kid, apply } = useApp();
  const [b, setB] = useState(draft);
  const [mode, setMode] = useState<Mode>(initialMode);
  const [hasPeriod, setHasPeriod] = useState(!!(draft.from || draft.to));
  const [repeat, setRepeat] = useState(1);
  const others = data.kids.filter((k) => k.id !== kid.id);
  const [copyTo, setCopyTo] = useState<string[]>([]);
  const anchors = b.lesson?.anchors ?? [];
  const firstAnchor = [...anchors].sort((x, y) => x.date.localeCompare(y.date))[0];

  const testKind = b.test?.kind ?? DEADLINE_TEST;
  // 保存できない理由（保存ボタンの下に出す）
  const problems: string[] = [];
  if (b.end <= b.start) problems.push('おわりの時刻を、はじまりより後にしてください');
  if (mode === 'test') {
    if (!b.date) problems.push('テストの日付を入れてください');
    if (!testKind.trim()) problems.push('テストの種類を入れてください');
  } else {
    if (!b.title.trim()) problems.push('名前を入れてください');
    if (mode === 'once' && !b.date) problems.push('日付を入れてください');
    if (mode === 'weekly' && b.weekdays.length === 0) problems.push('曜日を選んでください');
    if (mode === 'weekly' && b.lesson) {
      if (!b.lesson.name.trim()) problems.push('授業の名前（国語など）を入れてください');
      if ((b.lesson.kind !== 'special' && anchors.length === 0) || anchors.some((a) => !a.date)) problems.push('「この日の授業が第◯回」の日付を入れてください');
    }
    if (mode === 'weekly' && hasPeriod && b.from && b.to && b.from > b.to) problems.push('「いつまで」を「いつから」より後にしてください');
  }
  const valid = problems.length === 0;

  const build = (): Block[] => {
    if (mode === 'test') {
      const base: Block = { ...b, title: testKind, weekdays: [], from: undefined, to: undefined, lesson: undefined, test: { ...b.test, kind: testKind.trim() } };
      // 2週間ごとにくり返して登録（回も1つずつ進める）
      return Array.from({ length: isNew ? repeat : 1 }, (_, i) => ({
        ...base,
        id: i === 0 ? base.id : newId(),
        date: addDays(base.date!, i * 14),
        test: { ...base.test!, no: base.test!.no ? base.test!.no + i : undefined },
      }));
    }
    if (mode === 'once') return [{ ...b, title: b.title.trim(), weekdays: [], from: undefined, to: undefined, lesson: undefined, test: undefined }];
    return [
      {
        ...b,
        title: b.title.trim(),
        date: undefined,
        test: undefined,
        lesson: b.lesson ? { ...b.lesson, name: b.lesson.name.trim(), anchors: [...anchors].sort((x, y) => x.date.localeCompare(y.date)) } : undefined,
        from: hasPeriod ? b.from || undefined : undefined,
        to: hasPeriod ? b.to || undefined : undefined,
      },
    ];
  };

  const save = () => {
    const items = build();
    apply([
      ...items.map((x) => put('blocks', x)),
      ...copyTo.flatMap((kidId) => items.map((x) => put('blocks', { ...x, id: newId(), kidId }))),
    ]);
    onClose();
  };

  const toggleDay = (wd: number) =>
    setB({ ...b, weekdays: b.weekdays.includes(wd) ? b.weekdays.filter((x) => x !== wd) : [...b.weekdays, wd] });

  const setAnchor = (i: number, patch: Partial<{ date: string; no: number }>) => {
    if (!b.lesson) return;
    setB({ ...b, lesson: { ...b.lesson, anchors: anchors.map((a, j) => (j === i ? { ...a, ...patch } : a)) } });
  };
  // 授業の日（いちばん近い過去の授業の曜日）。なければ今日
  const lastLessonDay = () => {
    const today = todayKey();
    for (let i = 0; i < 7; i++) {
      const d = addDays(today, -i);
      if (b.weekdays.includes(weekday(d))) return d;
    }
    return today;
  };

  return (
    <section className="card">
      <h2>{mode === 'test' ? (isNew ? 'テストを追加' : 'テストを直す') : isNew ? '予定を追加' : '予定を直す'}</h2>

      {mode !== 'test' && (
        <>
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
        </>
      )}

      {mode === 'test' && (
        <>
          <div className="label">テストの種類</div>
          <div className="row">
            {TEST_KINDS.map((k) => (
              <button key={k} className={`chip ${testKind === k ? 'on' : ''}`} onClick={() => setB({ ...b, test: { ...b.test, kind: k } })}>
                {k}
              </button>
            ))}
          </div>
          <div className="grid2">
            <label>
              種類（ほかのテストのときは書きかえる）
              <input value={testKind} onChange={(e) => setB({ ...b, test: { ...b.test, kind: e.target.value } })} />
            </label>
            <label>
              第何回（なければ空）
              <NumberInput value={b.test?.no ?? null} onChange={(n) => setB({ ...b, test: { kind: testKind, no: n ?? undefined } })} />
            </label>
          </div>
          <p className="muted small">表示：{testName({ ...b, test: { kind: testKind, no: b.test?.no } })}</p>
        </>
      )}

      <div className="grid2">
        <TimeInput label="はじまり" value={b.start} onChange={(start) => setB({ ...b, start })} />
        <TimeInput label="おわり" value={b.end} onChange={(end) => setB({ ...b, end })} />
      </div>
      {b.end <= b.start && <p className="warn">おわりの時刻を、はじまりより後にしてください。</p>}

      {mode === 'weekly' && (
        <>
          <div className="row">
            {ORDER.map((wd) => (
              <button key={wd} className={`chip day ${b.weekdays.includes(wd) ? 'on' : ''}`} onClick={() => toggleDay(wd)}>
                {WEEKDAYS[wd]}
              </button>
            ))}
          </div>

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
          {hasPeriod && b.from && b.to && b.from > b.to && <p className="warn">「いつまで」を「いつから」より後にしてください。</p>}

          <div className="label">塾の授業</div>
          <div className="row">
            <button className={`chip ${!b.lesson ? 'on' : ''}`} onClick={() => setB({ ...b, lesson: undefined })}>
              授業ではない
            </button>
            <button
              className={`chip ${b.lesson && b.lesson.kind !== 'special' ? 'on' : ''}`}
              onClick={() =>
                setB({
                  ...b,
                  lesson: {
                    name: b.lesson?.name ?? SUBJECTS[0].name,
                    kind: 'regular',
                    anchors: b.lesson?.anchors.length ? b.lesson.anchors : [{ date: lastLessonDay(), no: 1 }],
                  },
                })
              }>
              通常授業
            </button>
            <button
              className={`chip ${b.lesson?.kind === 'special' ? 'on' : ''}`}
              onClick={() => setB({ ...b, lesson: { name: b.lesson?.name ?? '', kind: 'special', anchors: b.lesson?.anchors ?? [] } })}>
              特別授業
            </button>
          </div>
          <p className="muted small">
            {!b.lesson
              ? ''
              : b.lesson.kind === 'special'
                ? '特別授業は予定として表示します（毎回の宿題は作りません）。第◯回を数えることもできます。'
                : '通常授業は第◯回を自動で数えます。「宿題」タブの「塾の授業の宿題」で、毎回出る宿題を決めると、授業の日に付箋が自動でできます。'}
          </p>
          {b.lesson && (
            <div className="subform">
              <div className="row">
                {SUBJECTS.filter((s) => s.name !== 'その他').map((s) => (
                  <button
                    key={s.name}
                    className={`chip ${b.lesson!.name.includes(s.name) ? 'on' : ''}`}
                    style={{ background: b.lesson!.name.includes(s.name) ? s.color : undefined }}
                    onClick={() => setB({ ...b, lesson: { ...b.lesson!, name: toggleSubject(b.lesson!.name, s.name) } })}>
                    {s.name}
                  </button>
                ))}
              </div>
              <label>
                授業の名前（教科はいくつでも選べます）
                <input value={b.lesson.name} onChange={(e) => setB({ ...b, lesson: { ...b.lesson!, name: e.target.value } })} />
              </label>
              {b.lesson.kind === 'special' && (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={anchors.length > 0}
                    onChange={(e) =>
                      setB({ ...b, lesson: { ...b.lesson!, anchors: e.target.checked ? [{ date: lastLessonDay(), no: 1 }] : [] } })
                    }
                  />
                  第◯回を数える
                </label>
              )}
              {anchors.length > 0 && <div className="label">回の数え方（学期が変わって第1回にもどる日なども、ここに追加します）</div>}
              {anchors.map((a, i) => (
                <div key={i} className="row anchor-row">
                  <input
                    type="date"
                    className="date-input"
                    value={a.date}
                    onChange={(e) => setAnchor(i, { date: e.target.value })}
                  />
                  <span>の授業が 第</span>
                  <NumberInput className="no-input" value={a.no} onChange={(n) => n !== null && setAnchor(i, { no: n })} />
                  <span>回</span>
                  {anchors.length > 1 && (
                    <button
                      className="link"
                      onClick={() => setB({ ...b, lesson: { ...b.lesson!, anchors: anchors.filter((_, j) => j !== i) } })}>
                      消す
                    </button>
                  )}
                </div>
              ))}
              {anchors.length > 0 && (
              <button
                className="btn sub small left"
                onClick={() =>
                  setB({ ...b, lesson: { ...b.lesson!, anchors: [...anchors, { date: lastLessonDay(), no: 1 }] } })
                }>
                ＋ この日から数え直す（学期が変わったときなど）
              </button>
              )}
              <p className="muted small">
                あとは毎週1回ずつ進みます。休みの週は「計画」でその日の予定をタップして「この日は休み」にしてください。
                {firstAnchor?.date &&
                  (() => {
                    const lesson = { ...b, date: undefined };
                    const next = Array.from({ length: 4 }, (_, i) => addDays(firstAnchor.date, i * 7)).map(
                      (d) => `${fmtDate(d)} 第${lessonNo(lesson, d) ?? "-"}回`,
                    );
                    return ` 例：${next.join("、")}`;
                  })()}
              </p>
            </div>
          )}
        </>
      )}

      {(mode === 'once' || mode === 'test') && (
        <label>
          日付
          <input type="date" value={b.date ?? ''} onChange={(e) => setB({ ...b, date: e.target.value || undefined })} />
        </label>
      )}

      {mode === 'test' && isNew && (
        <label>
          くり返し
          <select value={repeat} onChange={(e) => setRepeat(Number(e.target.value))}>
            <option value={1}>この1回だけ</option>
            {Array.from({ length: 11 }, (_, i) => i + 2).map((n) => (
              <option key={n} value={n}>
                2週間ごとに {n} 回分（{b.test?.no ? `第${b.test.no}〜${b.test.no + n - 1}回、` : ''}〜{b.date ? fmtDate(addDays(b.date, (n - 1) * 14)) : ''}）
              </option>
            ))}
          </select>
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
            <input
              type="checkbox"
              checked={copyTo.includes(k.id)}
              onChange={(e) => setCopyTo(e.target.checked ? [...copyTo, k.id] : copyTo.filter((x) => x !== k.id))}
            />
            {k.name}にも同じ予定を入れる
          </label>
        ))}

      {problems.length > 0 && (
        <ul className="problems">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      <div className="row">
        <button className="btn" disabled={!valid} onClick={save}>
          保存
        </button>
        <button className="btn sub" onClick={onClose}>
          やめる
        </button>
        {!isNew && (
          <button
            className="btn danger small"
            onClick={() => {
              if (!confirm(`「${mode === 'test' ? testName(b) : b.title}」を消しますか？`)) return;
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

/** 授業の教科を足したり外したりする（「国語・算数」のように並べる） */
function toggleSubject(name: string, subject: string): string {
  const all = SUBJECTS.map((s) => s.name).filter((n) => n !== 'その他');
  const on = all.filter((n) => name.includes(n));
  const next = on.includes(subject) ? on.filter((n) => n !== subject) : all.filter((n) => on.includes(n) || n === subject);
  return next.join('・');
}
