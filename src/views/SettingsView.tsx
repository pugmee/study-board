import { useState } from 'react';

import { parseTime, timeValue } from '../date';
import { familyLink } from '../family';
import { newId } from '../logic';
import { del, put, useApp } from '../store';

/** 設定：子ども・テストの日・時間割の時間・家族の端末 */
export function SettingsView({ onLeave }: { onLeave: () => void }) {
  const { fid, data, apply } = useApp();
  const { settings } = data;
  const [newKid, setNewKid] = useState('');
  const [message, setMessage] = useState('');
  const link = familyLink(fid);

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

      <ResetCard />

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

/** 予定・宿題のリセット（選んでいる子どもの分だけ。2回確かめてから消す） */
function ResetCard() {
  const { data, kid, apply } = useApp();
  const [message, setMessage] = useState('');

  const twice = (what: string) =>
    confirm(`${kid.name}の${what}を、全部消しますか？`) &&
    confirm(`本当に消しますか？\n${kid.name}の${what}は元にもどせません。\nほかの端末からも消えます。`);

  const resetSchedule = () => {
    if (!twice('予定（学校・塾・習い事・テスト）')) return;
    const blocks = data.blocks.filter((b) => b.kidId === kid.id);
    const ids = new Set(blocks.map((b) => b.id));
    // その授業に結びついた「塾の授業の宿題」の設定も消す
    const lessonTemplates = data.templates.filter((t) => t.lessonBlockId && ids.has(t.lessonBlockId));
    apply([...blocks.map((b) => del('blocks', b.id)), ...lessonTemplates.map((t) => del('templates', t.id))]);
    setMessage(`予定を ${blocks.length} 件消しました。`);
  };

  const resetTasks = () => {
    if (!twice('宿題と、貼った付箋（ふりかえりの記録も）')) return;
    const tasks = [...data.tasks, ...data.hiddenTasks].filter((t) => t.kidId === kid.id);
    const pieces = data.pieces.filter((p) => p.kidId === kid.id);
    apply([...tasks.map((t) => del('tasks', t.id)), ...pieces.map((p) => del('pieces', p.id))]);
    setMessage(`宿題を ${tasks.length} 件、付箋を ${pieces.length} 枚消しました。`);
  };

  return (
    <section className="card">
      <h2>リセット（{kid.name}）</h2>
      <p className="muted">
        選んでいる子ども（{kid.name}）の分だけ消します。2回確認してから消します。消したものは元にもどせません。
      </p>
      <div className="row">
        <button className="btn danger" onClick={resetSchedule}>
          予定を全部消す
        </button>
        <button className="btn danger" onClick={resetTasks}>
          宿題と付箋を全部消す
        </button>
      </div>
      <p className="muted small">
        ※「宿題と付箋を全部消す」のあとも、塾の通常授業の宿題は、直近の授業の分から自動でまたできます。いらないときは「塾の授業の宿題」の設定も消してください。
      </p>
      {message && <p className="message good">{message}</p>}
    </section>
  );
}
