// オフラインでも開けるようにする Service Worker。
// ビルドのときに vite.config.ts が、版とファイルの一覧を下の2か所に埋めて dist/sw.js として書き出す。
/* global self, caches, fetch */

const CACHE = 'study-board-__VERSION__';
const FILES = __FILES__;

// 新しい版を入れるとき、アプリのファイルを全部 端末の中に保存しておく
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES))
      .then(() => self.skipWaiting()),
  );
});

// 古い版の保存分を消す
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  // ページ本体：ネットにつながれば最新を、つながらなければ保存しておいたものを使う
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(() => caches.match('./', { ignoreSearch: true })));
    return;
  }

  // それ以外（プログラム・アイコンなど）：保存しておいたものを先に使う
  event.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit ?? fetch(req)));
});
