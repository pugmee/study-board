import { useState } from 'react';

import { fmtDate, parseTime, testOnOrAfter, timeValue, todayKey, weekday } from '../date';
import { familyLink } from '../family';
import { newId } from '../logic';
import { put, useApp } from '../store';

/** 設定：子ども・テストの日・時間割の時間・家族の端末 */
export function SettingsView({ onLeave }: { onLeave: () => void }) {
  const { fid, data, apply } = useApp();
  const { settings } = data;
  const [newKid, setNewKid] = useState('');
  const [message, setMessage] = useState('');
  const link = familyLink(fid);
  const nextTest = testOnOrAfter(settings.testDate, todayKey());

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setMessage('リンクをコピーしました。');
    } catch {
      setMessage('コピーできませんでした。リンクを長押ししてコピーしてください。');
    }
  };
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'べんきょう計画', text: 'べんきょう計画（家族用）', url: link });
        return;
      } catch {
        // 閉じられたときなど
      }
    }
    await copy();
  };

  return (
    <>
      <section className="card">
        <h2>子ども</h2>
        {data.kids.map((k) => (
          <label key={k.id}>
            <input
              defaultValue={k.name}
              onBlur={(e) => {
                const name = e.target.value.trim();
                if (name && name !== k.name) apply([put('kids', { ...k, name })]);
              }}
            />
          </label>
        ))}
        <div className="row" style={{ flexWrap: 'nowrap' }}>
          <input value={newKid} onChange={(e) => setNewKid(e.target.value)} placeholder="子どもを追加" />
          <button
            className="btn sub"
            disabled={!newKid.trim()}
            onClick={() => {
              apply([put('kids', { id: newId(), name: newKid.trim(), order: data.kids.length })]);
              setNewKid('');
            }}>
            追加
          </button>
        </div>
      </section>

      <section className="card">
        <h2>テストの日</h2>
        <p className="muted">
          2週間ごとの土曜日にテストがある前提です。どれか1回分のテストの日を入れてください。次のテストは {fmtDate(nextTest)} です。
        </p>
        <input
          type="date"
          value={settings.testDate}
          onChange={(e) => {
            const d = e.target.value;
            if (!d) return;
            if (weekday(d) !== 6 && !confirm('土曜日ではありませんが、この日にしますか？')) return;
            apply([{ op: 'settings', settings: { ...settings, testDate: d } }]);
          }}
        />
        <p className="muted small">変えても、登録ずみの宿題の締め切りは変わりません（宿題を直すと変えられます）。</p>
      </section>

      <section className="card">
        <h2>時間割に出す時間</h2>
        <div className="grid2">
          <label>
            はじまり
            <input
              type="time"
              step={3600}
              value={timeValue(settings.dayStart)}
              onChange={(e) => {
                const m = parseTime(e.target.value);
                if (m !== null && m < settings.dayEnd)
                  apply([{ op: 'settings', settings: { ...settings, dayStart: Math.floor(m / 60) * 60 } }]);
              }}
            />
          </label>
          <label>
            おわり
            <input
              type="time"
              step={3600}
              value={timeValue(settings.dayEnd)}
              onChange={(e) => {
                const m = parseTime(e.target.value);
                if (m !== null && m > settings.dayStart)
                  apply([{ op: 'settings', settings: { ...settings, dayEnd: Math.ceil(m / 60) * 60 } }]);
              }}
            />
          </label>
        </div>
      </section>

      <section className="card">
        <h2>家族の端末で使う</h2>
        <p className="muted">
          ほかの iPad や iPhone で同じ記録を使うときは、このリンクを送って、その端末の Safari で開いてください。
          このリンクを知っている人は、誰でも記録を見たり直したりできるので、家族の外には出さないでください。
        </p>
        <div className="linkbox">{link}</div>
        <div className="row">
          <button className="btn" onClick={() => void share()}>
            リンクを送る
          </button>
          <button className="btn sub" onClick={() => void copy()}>
            コピー
          </button>
        </div>
        {message && <p className="muted">{message}</p>}
        <p className="muted small">
          ホーム画面に追加したアプリで記録が出ないときは、「この端末から外す」→ はじめの画面の「参加する」にリンクを貼ってください。
        </p>
        <button
          className="btn danger small"
          onClick={() => {
            if (confirm('この端末から外しますか？（記録は消えません。リンクがあればまた開けます。外す前にリンクをコピーしておいてください）'))
              onLeave();
          }}>
          この端末から外す
        </button>
      </section>
    </>
  );
}
