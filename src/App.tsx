import { useEffect, useState } from 'react';

import { autoTaskChanges } from './auto';
import { createFamily, subscribeFamily, write, type Change, type FamilyState } from './cloud';
import { addDays, todayKey, weekday } from './date';
import { loadFamily, loadKid, parseFamilyId, saveFamily, saveKid, takeFamilyIdFromUrl } from './family';
import { newId } from './logic';
import { AppContext, put, type App as AppValue } from './store';
import type { Settings } from './types';
import { Board } from './views/Board';
import { Progress } from './views/Progress';
import { Records } from './views/Records';
import { Schedule } from './views/Schedule';
import { SettingsView } from './views/SettingsView';
import { Tasks } from './views/Tasks';
import { Today } from './views/Today';

// 招待リンクで開かれたときは、その家族の記録を使う
const invited = takeFamilyIdFromUrl();
if (invited) saveFamily(invited);

export default function App() {
  const [fid, setFid] = useState<string | null>(() => loadFamily());
  const choose = (id: string | null) => {
    saveFamily(id);
    setFid(id);
  };
  if (!fid) return <Welcome onStart={choose} />;
  return <FamilyApp key={fid} fid={fid} onLeave={() => choose(null)} />;
}

// ------------------------------------------------------------ はじめの画面

function nextSaturday(): string {
  const t = todayKey();
  return addDays(t, (6 - weekday(t) + 7) % 7);
}

function Welcome({ onStart }: { onStart: (fid: string) => void }) {
  const [names, setNames] = useState(['', '']);
  const [testDate, setTestDate] = useState(nextSaturday);
  const [link, setLink] = useState('');
  const [error, setError] = useState('');

  const start = () => {
    const settings: Settings = { testDate, dayStart: 6 * 60, dayEnd: 22 * 60 };
    const kids = names
      .map((n) => n.trim())
      .filter(Boolean)
      .map((name, order): Change => put('kids', { id: newId(), name, order }));
    const fid = createFamily(settings, kids, (e) => setError(`作れませんでした：${String(e)}`));
    onStart(fid);
  };

  const join = () => {
    const id = parseFamilyId(link);
    if (!id) return setError('リンクを読み取れませんでした。招待リンクをそのまま貼ってください。');
    onStart(id);
  };

  return (
    <main className="welcome">
      <h1>べんきょう計画</h1>
      <p className="muted">宿題を付箋にして、空いている時間に貼って、自分で計画を立てよう。</p>

      <section className="card">
        <h2>はじめて使う</h2>
        <p className="muted">家族の記録を作ります。ネットにつながった状態で始めてください。</p>
        {names.map((n, i) => (
          <label key={i}>
            {i + 1}人目の名前
            <input value={n} onChange={(e) => setNames(names.map((x, j) => (j === i ? e.target.value : x)))} />
          </label>
        ))}
        <label>
          次のテストの日（土曜日）
          <input type="date" value={testDate} onChange={(e) => setTestDate(e.target.value)} />
        </label>
        <button className="btn" disabled={!names.some((n) => n.trim()) || !testDate} onClick={start}>
          はじめる
        </button>
      </section>

      <section className="card">
        <h2>家族の記録に参加する</h2>
        <p className="muted">ほかの端末で作った記録を使うときは、そこで出した招待リンクを貼ってください。</p>
        <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="招待リンクを貼る" />
        <button className="btn sub" disabled={!link.trim()} onClick={join}>
          参加する
        </button>
      </section>
      {error && <p className="warn">{error}</p>}
    </main>
  );
}

// ------------------------------------------------------------ 家族の記録を開いたあと

type Tab = 'today' | 'board' | 'tasks' | 'progress' | 'records' | 'schedule' | 'settings';
const TABS: { id: Tab; label: string }[] = [
  { id: 'today', label: '今日' },
  { id: 'board', label: '計画' },
  { id: 'tasks', label: '宿題' },
  { id: 'progress', label: '進捗' },
  { id: 'records', label: '記録' },
  { id: 'schedule', label: '予定' },
  { id: 'settings', label: '設定' },
];

function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function FamilyApp({ fid, onLeave }: { fid: string; onLeave: () => void }) {
  const [state, setState] = useState<FamilyState>({ status: 'loading', step: 'auth' });
  const [slow, setSlow] = useState(false);
  const [writeError, setWriteError] = useState('');
  const [tab, setTab] = useState<Tab>('today');
  const [kidId, setKidId] = useState<string | null>(() => loadKid());
  const now = useNow();

  useEffect(() => subscribeFamily(fid, setState), [fid]);

  // 塾の授業のあとに出る宿題を、自動で作る（ネットにつながって最新の記録があるときだけ）
  useEffect(() => {
    if (state.status !== 'ready' || state.offline) return;
    const changes = autoTaskChanges(state.data, todayKey());
    if (changes.length > 0) write(fid, changes, (e) => setWriteError(String(e)));
  }, [state, fid]);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 12_000);
    return () => clearTimeout(t);
  }, []);

  if (state.status !== 'ready') {
    return (
      <main className="welcome">
        <section className="card">
          {state.status === 'loading' ? (
            <>
              <p>{state.step === 'auth' ? '準備しています…（ログイン中）' : '記録を読み込んでいます…'}</p>
              {slow && (
                <>
                  <p className="warn">
                    時間がかかっています。ネットにつながっているか確かめて、「もう一度読み込む」を押してください。
                    （止まっている場所：{state.step === 'auth' ? 'ログイン' : '記録の読み込み'}）
                  </p>
                  <button className="btn sub" onClick={() => location.reload()}>
                    もう一度読み込む
                  </button>
                </>
              )}
            </>
          ) : (
            <>
              <p className="warn">{state.message}</p>
              <button className="btn sub" onClick={() => location.reload()}>
                もう一度読み込む
              </button>
              <button
                className="btn danger small"
                onClick={() => {
                  if (confirm('はじめの画面にもどりますか？（記録は消えません。リンクがあればまた開けます）')) onLeave();
                }}>
                はじめの画面にもどる
              </button>
            </>
          )}
        </section>
      </main>
    );
  }

  const { data, offline } = state;
  const kid = data.kids.find((k) => k.id === kidId) ?? data.kids[0];
  const app: AppValue | null = kid
    ? { fid, data, kid, now, apply: (changes) => write(fid, changes, (e) => setWriteError(String(e))) }
    : null;

  const selectKid = (id: string) => {
    saveKid(id);
    setKidId(id);
  };

  return (
    <>
      <header className="topbar">
        <div className="kids">
          {data.kids.map((k) => (
            <button key={k.id} className={`kid ${k.id === kid?.id ? 'on' : ''}`} onClick={() => selectKid(k.id)}>
              {k.name}
            </button>
          ))}
        </div>
        {offline && <span className="badge">オフライン</span>}
      </header>
      {writeError && (
        <p className="warn banner" onClick={() => setWriteError('')}>
          保存できませんでした：{writeError}（タップで閉じる）
        </p>
      )}
      <main className={tab === 'board' ? 'wide' : ''}>
        {app ? (
          <AppContext.Provider value={app}>
            {tab === 'today' && <Today goBoard={() => setTab('board')} />}
            {tab === 'board' && <Board />}
            {tab === 'tasks' && <Tasks />}
            {tab === 'progress' && <Progress />}
            {tab === 'records' && <Records />}
            {tab === 'schedule' && <Schedule />}
            {tab === 'settings' && <SettingsView onLeave={onLeave} />}
          </AppContext.Provider>
        ) : (
          <NoKids fid={fid} onError={setWriteError} />
        )}
      </main>
      <nav className="tabs">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>
    </>
  );
}

/** 子どもがまだいないとき */
function NoKids({ fid, onError }: { fid: string; onError: (e: string) => void }) {
  const [name, setName] = useState('');
  return (
    <section className="card">
      <h2>子どもを登録</h2>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="名前" />
      <button
        className="btn"
        disabled={!name.trim()}
        onClick={() => write(fid, [put('kids', { id: newId(), name: name.trim(), order: 0 })], (e) => onError(String(e)))}>
        登録
      </button>
    </section>
  );
}
