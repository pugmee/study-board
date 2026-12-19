import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'

import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/**
 * オフライン用の Service Worker（dist/sw.js）を書き出す。
 * ビルドでできたファイルと public のファイルを、すべて保存対象にする。
 */
function offlineServiceWorker(): Plugin {
  return {
    name: 'offline-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const files = ['./', ...Object.keys(bundle).map((f) => `./${f}`), ...readdirSync('public').map((f) => `./${f}`)]
      // ファイルの中身から版を決める。中身が変われば新しい Service Worker になる
      const hash = createHash('sha256')
      for (const [name, item] of Object.entries(bundle)) {
        hash.update(name)
        hash.update(item.type === 'chunk' ? item.code : item.source)
      }
      const source = readFileSync('src/sw-template.js', 'utf8')
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace('__FILES__', JSON.stringify(files, null, 2))
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  plugins: [react(), offlineServiceWorker()],
  // GitHub Pages では https://<ユーザー名>.github.io/study-board/ に置くので、本番だけ base を合わせる
  base: command === 'build' ? '/study-board/' : '/',
}))
