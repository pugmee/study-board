import { useState } from 'react';

import { addDays, fmtDate, fmtMinutes, fromKey, nowMinutes, toKey, WEEKDAYS } from '../date';
import { freeIntervals, progress, RESULTS, spent, SUBJECTS, subjectColor, sumFree } from '../logic';
import { blocksOn, followingTest, nextTest, prevTest, testName } from '../schedule';
import { put, useApp } from '../store';
import type { Task } from '../types';

/** 進捗：テストまでの進み具合と、かかった時間（おうちの人向け） */
export function Progress() {
  const { data, kid, now, apply } = useApp();
  const today = toKey(now);
  const [test, setTest] = useState(() => nextTest(data, kid.id, today));
  const prev = prevTest(data, kid.id, test);
  const testBlock = blocksOn(data.blocks, kid.id, test).find((b) => b.test);
  const title = testBlock ? testName(testBlock) : 'テスト';

  // このテストに向けた宿題
  const rows = data.tasks
    .filter((t) => t.kidId === kid.id && t.due > prev && t.due <= test)
    .map((t) => ({ t, pr: progress(t, data.pieces) }))
    .sort((a, b) => a.t.due.localeCompare(b.t.due) || a.t.subject.localeCompare(b.t.subject));
  const doneMin = rows.reduce((s, r) => s + r.pr.doneMin, 0);
  const remaining = rows.reduce((s, r) => s + r.pr.remaining, 0);
  const finishedCount = rows.filter((r) => r.pr.remaining === 0).length;

  // 締め切り（テストの前日）までの空き時間
  let free = 0;
  for (let d = today; d < test; d = addDays(d, 1)) {
    free += sumFree(freeIntervals(data, kid.id, d, false), d === today ? nowMinutes(now) : 0);
  }

  const bySubject = SUBJECTS.map((s) => {
    const list = rows.filter((r) => r.t.subject === s.name);
    return {
      ...s,
      done: list.reduce((sum, r) => sum + r.pr.doneMin, 0),
      left: list.reduce((sum, r) => sum + r.pr.remaining, 0),
      count: list.length,
    };
  }).filter((s) => s.count > 0);
  const maxSubject = Math.max(1, ...bySubject.map((s) => s.done + s.left));

  // 最近2週間の毎日の勉強時間とふりかえり
  const recent = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  const mine = data.pieces.filter((p) => p.kidId === kid.id);
  const daily = recent.map((d) => {
    const list = mine.filter((p) => p.date === d);
    return { d, studied: list.reduce((s, p) => s + spent(p), 0), planned: list.reduce((s, p) => s + p.minutes, 0) };
  });
  const maxDaily = Math.max(60, ...daily.map((x) => x.studied));
  const reviewed = mine.filter((p) => p.date >= recent[0] && p.date <= today && p.status !== 'planned');
  const unreviewed = mine.filter((p) => p.date >= recent[0] && p.date < today && p.status === 'planned').length;

  // ひな形ごとの、見積もりと実際（終わった宿題から）
  const finishedAll = data.tasks
    .filter((t) => t.kidId === kid.id && t.templateId)
    .map((t) => ({ t, pr: progress(t, data.pieces) }))
    .filter((r) => r.pr.remaining === 0 && r.pr.doneMin > 0);
  const byTemplate = data.templates
    .filter((tp) => tp.kidId === kid.id)
    .map((tp) => {
      const list = finishedAll.filter((r) => r.t.templateId === tp.id);
      const avg = list.length ? Math.round(list.reduce((s, r) => s + r.pr.doneMin, 0) / list.length / 5) * 5 : null;
      return { tp, n: list.length, avg };
    })
    .filter((x) => x.n > 0);

  return (
    <>
      <div className="period">
        <button className="btn sub small" onClick={() => setTest(prevTest(data, kid.id, test))}>
          ◀ 前
        </button>
        <div className="period-title">
          {title} {fmtDate(test)} までの進み具合
        </div>
        <button className="btn sub small" onClick={() => setTest(followingTest(data, kid.id, test))}>
          次 ▶
        </button>
      </div>

      <section className="card">
        <h2>まとめ</h2>
        <div className="kpis">
          <Kpi value={`${finishedCount} / ${rows.length}`} label="終わった宿題" />
          <Kpi value={`${Math.round((doneMin / Math.max(1, doneMin + remaining)) * 100)}%`} label="進み（時間）" />
          <Kpi value={fmtMinutes(remaining)} label="残りの見込み" />
          <Kpi value={test > today ? fmtMinutes(free) : '-'} label="締め切りまでの空き" />
        </div>
        {test > today && remaining > free && (
          <p className="advice danger">残りの宿題が、締め切りまでの空き時間より多くなっています。</p>
        )}
        {test > today && remaining <= free && remaining > free * 0.6 && (
          <p className="advice warn">空き時間の半分以上を使う見込みです。早めに進めましょう。</p>
        )}
      </section>

      {bySubject.length > 0 && (
        <section className="card">
          <h2>教科ごと</h2>
          {bySubject.map((s) => (
            <div key={s.name} className="subject-bar">
              <span className="subject-name">{s.name}</span>
              <span className="subject-track stacked" title={`${s.name}：できた ${fmtMinutes(s.done)}、残り ${fmtMinutes(s.left)}`}>
                <span style={{ width: `${(s.done / maxSubject) * 100}%`, background: s.color }} />
                <span className="rest" style={{ width: `${(s.left / maxSubject) * 100}%` }} />
              </span>
              <span className="subject-min wide">
                {fmtMinutes(s.done)} / 残り {fmtMinutes(s.left)}
              </span>
            </div>
          ))}
          <p className="muted small">濃いところ：勉強した時間　うすいところ：残りの見込み</p>
        </section>
      )}

      <section className="card">
        <h2>宿題ごと</h2>
        {rows.length === 0 && <p className="muted">このテストに向けた宿題はまだありません。</p>}
        {rows.length > 0 && (
          <div className="table-wrap">
            <table className="ptable">
              <thead>
                <tr>
                  <th>宿題</th>
                  <th>締め切り</th>
                  <th className="num">見積もり</th>
                  <th className="num">かかった</th>
                  <th>状態</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ t, pr }) => (
                  <tr key={t.id}>
                    <td>
                      <span className="dot" style={{ background: subjectColor(t.subject) }} />
                      {t.subject}：{t.title}
                    </td>
                    <td>{fmtDate(t.due)}</td>
                    <td className="num">{fmtMinutes(t.minutes)}</td>
                    <td className={`num ${pr.doneMin > t.minutes * 1.3 ? 'over' : ''}`}>{pr.doneMin > 0 ? fmtMinutes(pr.doneMin) : '-'}</td>
                    <td>{stateLabel(t, pr, today)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted small">「かかった」が見積もりより3割以上多いものは赤で表示しています。</p>
      </section>

      <section className="card">
        <h2>毎日の勉強時間（最近2週間）</h2>
        <div className="daily">
          {daily.map((x) => {
            const wd = fromKey(x.d).getDay();
            return (
              <div key={x.d} className="daily-col" title={`${fmtDate(x.d)}：勉強 ${fmtMinutes(x.studied)}（予定 ${fmtMinutes(x.planned)}）`}>
                <span className="daily-val">{x.studied > 0 ? x.studied : ''}</span>
                <span className="daily-track">
                  <span className="daily-bar" style={{ height: `${(x.studied / maxDaily) * 100}%` }} />
                </span>
                <span className={`daily-day ${x.d === today ? 'today' : ''} ${wd === 0 ? 'sun' : wd === 6 ? 'sat' : ''}`}>
                  {fromKey(x.d).getDate()}
                  <br />
                  {WEEKDAYS[wd]}
                </span>
              </div>
            );
          })}
        </div>
        <p className="muted small">棒の上の数字は分。合計 {fmtMinutes(daily.reduce((s, x) => s + x.studied, 0))}</p>
      </section>

      <section className="card">
        <h2>ふりかえりの内訳（最近2週間）</h2>
        <div className="kpis">
          {RESULTS.map((r) => {
            const n = reviewed.filter((p) => p.status === r.status).length;
            return (
              <div key={r.status} className={`kpi result-kpi ${r.status}`}>
                <div className="kpi-value">
                  {r.icon} {n}
                </div>
                <div className="kpi-label">
                  {r.label}
                  {reviewed.length > 0 && `（${Math.round((n / reviewed.length) * 100)}%）`}
                </div>
              </div>
            );
          })}
        </div>
        {unreviewed > 0 && <p className="muted">まだふりかえっていない付箋が {unreviewed} 枚あります。</p>}
      </section>

      <section className="card">
        <h2>いつもの宿題の、かかった時間</h2>
        {byTemplate.length === 0 ? (
          <p className="muted">ひな形から作った宿題が終わると、平均でかかった時間がここに出ます。</p>
        ) : (
          byTemplate.map(({ tp, n, avg }) => (
            <div key={tp.id} className="tpl-row">
              <span className="dot" style={{ background: subjectColor(tp.subject) }} />
              <span className="task-main">
                {tp.subject}：{tp.title}
                <span className="muted">
                  {' '}
                  見積もり {fmtMinutes(tp.minutes)} → 平均 {fmtMinutes(avg!)}（{n}回）
                </span>
              </span>
              {avg !== null && Math.abs(avg - tp.minutes) >= 5 && (
                <button
                  className="btn sub small"
                  onClick={() => {
                    if (confirm(`ひな形「${tp.title}」の時間を ${fmtMinutes(avg)} にしますか？（これから作る宿題に使われます）`))
                      apply([put('templates', { ...tp, minutes: avg })]);
                  }}>
                  {fmtMinutes(avg)}にする
                </button>
              )}
            </div>
          ))
        )}
      </section>
    </>
  );
}

function Kpi({ value, label }: { value: string; label: string }) {
  return (
    <div className="kpi">
      <div className="kpi-value">{value}</div>
      <div className="kpi-label">{label}</div>
    </div>
  );
}

function stateLabel(t: Task, pr: ReturnType<typeof progress>, today: string): string {
  if (pr.remaining === 0) return '✓ 終わり';
  if (today > t.due) return '！締め切りすぎ';
  if (pr.doneMin > 0) return `途中（残り${fmtMinutes(pr.remaining)}）`;
  if (pr.plannedMin > 0) return '予定あり';
  return 'まだ';
}
