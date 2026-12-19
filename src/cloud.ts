// 家族の記録を Firebase（Firestore）に置いて、家族の端末で読み書きする。
//
// 置き方（家族の合言葉 = fid）:
//   families/{fid}                     { settings, createdAt }
//   families/{fid}/kids/{id}           Kid
//   families/{fid}/blocks/{id}         Block（勉強できない時間）
//   families/{fid}/templates/{id}      Template（宿題のひな形）
//   families/{fid}/tasks/{id}          Task（宿題）
//   families/{fid}/pieces/{id}         Piece（貼った付箋）
// 1件ずつ別に置くので、2台で同時に別のものを直しても消し合わない。

import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  indexedDBLocalPersistence,
  initializeAuth,
  onAuthStateChanged,
  signInAnonymously,
} from 'firebase/auth';
import {
  collection,
  doc,
  initializeFirestore,
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  serverTimestamp,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';

import { firebaseConfig } from './firebase-config';
import type { Col, FamilyData, Settings } from './types';

let db: Firestore | null = null;
let signedIn: Promise<void> | null = null;

/** Firebase を使う準備。ログインは名前なし（匿名）で、端末に覚えておく */
function init(): { db: Firestore; signedIn: Promise<void> } {
  if (!db || !signedIn) {
    const app = initializeApp(firebaseConfig);
    // 電波がないときも読み書きできるように、端末の中にも保存しておく
    db = initializeFirestore(app, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      ignoreUndefinedProperties: true,
    });
    // getAuth は Safari で、ログイン画面用の部品（別サイトの iframe）を先に読み込もうとして止まることがある。
    // 匿名ログインしか使わないので、その部品なしで準備する
    const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
    signedIn = new Promise((resolve, reject) => {
      const stop = onAuthStateChanged(auth, (user) => {
        if (user) {
          stop();
          resolve();
        } else {
          signInAnonymously(auth).catch((e: unknown) => {
            stop();
            reject(e);
          });
        }
      });
    });
  }
  return { db, signedIn };
}

/** 推測されない長い合言葉（英数字 24 文字） */
function newFamilyId(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

const COLS: Col[] = ['kids', 'blocks', 'templates', 'tasks', 'pieces'];

// ------------------------------------------------------------ 読む

export type FamilyState =
  | { status: 'loading'; step: 'auth' | 'data' }
  | { status: 'ready'; data: FamilyData; offline: boolean }
  | { status: 'error'; reason: 'notFound' | 'offlineFirst' | 'other'; message: string };

/** 家族の記録を見張り、変わるたびに onChange を呼ぶ。止めるときは返り値を呼ぶ */
export function subscribeFamily(fid: string, onChange: (s: FamilyState) => void): () => void {
  const { db, signedIn } = init();
  let settings: Settings | null = null;
  let exists: boolean | null = null;
  let rootFromCache = true;
  const lists: Partial<Record<Col, unknown[]>> = {};
  const cached: Partial<Record<Col, boolean>> = {};
  const stops: (() => void)[] = [];
  let stopped = false;

  const fail = (e: unknown) =>
    onChange({ status: 'error', reason: 'other', message: e instanceof Error ? e.message : String(e) });

  const emit = () => {
    if (exists === false) {
      onChange(
        rootFromCache
          ? { status: 'error', reason: 'offlineFirst', message: 'はじめて開くときは、ネットにつながった状態で開いてください。' }
          : { status: 'error', reason: 'notFound', message: '家族の記録が見つかりませんでした。リンクが正しいか確かめてください。' },
      );
      return;
    }
    if (!settings || COLS.some((c) => !lists[c])) return;
    const data = { settings, ...lists } as FamilyData;
    data.kids = [...data.kids].sort((a, b) => a.order - b.order);
    data.templates = [...data.templates].sort((a, b) => a.order - b.order);
    // 消した宿題は、印だけ残して一覧からは外す
    data.hiddenTasks = data.tasks.filter((t) => t.deleted);
    data.hiddenTaskIds = data.hiddenTasks.map((t) => t.id);
    data.tasks = data.tasks.filter((t) => !t.deleted);
    onChange({ status: 'ready', data, offline: rootFromCache || COLS.some((c) => cached[c]) });
  };

  onChange({ status: 'loading', step: 'auth' });
  signedIn
    .then(() => {
      if (stopped) return;
      onChange({ status: 'loading', step: 'data' });
      stops.push(
        onSnapshot(
          doc(db, 'families', fid),
          { includeMetadataChanges: true },
          (snap) => {
            rootFromCache = snap.metadata.fromCache;
            exists = snap.exists();
            if (exists) settings = (snap.data() as { settings: Settings }).settings;
            emit();
          },
          fail,
        ),
      );
      for (const c of COLS) {
        stops.push(
          onSnapshot(
            collection(db, 'families', fid, c),
            { includeMetadataChanges: true },
            (snap) => {
              cached[c] = snap.metadata.fromCache;
              lists[c] = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
              emit();
            },
            fail,
          ),
        );
      }
    })
    .catch(fail);

  return () => {
    stopped = true;
    for (const s of stops) s();
  };
}

// ------------------------------------------------------------ 書く

export type Change =
  | { op: 'put'; col: Col; item: { id: string } }
  | { op: 'delete'; col: Col; id: string }
  | { op: 'settings'; settings: Settings };

/** まとめて書く。電波がないときは端末に置いておき、つながったら送られる */
export function write(fid: string, changes: Change[], onError: (e: unknown) => void) {
  const { db, signedIn } = init();
  // はじめての端末では、ログインが済む前に送ると断られるので待つ
  signedIn
    .then(() => {
      const batches = [];
      for (let i = 0; i < changes.length; i += 450) {
        const b = writeBatch(db);
        for (const ch of changes.slice(i, i + 450)) {
          if (ch.op === 'put') {
            const { id, ...rest } = ch.item;
            b.set(doc(db, 'families', fid, ch.col, id), rest);
          } else if (ch.op === 'delete') b.delete(doc(db, 'families', fid, ch.col, ch.id));
          else b.update(doc(db, 'families', fid), { settings: ch.settings });
        }
        batches.push(b.commit());
      }
      return Promise.all(batches);
    })
    .catch(onError);
}

/** 家族の記録を作る。合言葉を返す */
export function createFamily(settings: Settings, changes: Change[], onError: (e: unknown) => void): string {
  const fid = newFamilyId();
  const { db, signedIn } = init();
  signedIn
    .then(() => {
      const b = writeBatch(db);
      b.set(doc(db, 'families', fid), { settings, createdAt: serverTimestamp() });
      return b.commit();
    })
    .catch(onError);
  write(fid, changes, onError);
  return fid;
}
