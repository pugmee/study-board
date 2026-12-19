# べんきょう計画

子どもが自分で学習計画を立てるのを手助けするウェブアプリ。
宿題を付箋にして、勉強できない時間（学校・塾・習い事）をよけた空き時間に貼っていく。

- 公開先: https://pugmee.github.io/study-board/
- 家族の端末どうしの共有: Firebase（Firestore、匿名ログイン）。ルールは `firestore.rules`（麻雀成績アプリと同じプロジェクトなので、両方のルールを1つにまとめてある）
- `npm run dev` で開発、`npm run build` でビルド、`main` に push すると GitHub Pages に公開
