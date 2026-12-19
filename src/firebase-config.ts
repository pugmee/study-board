import type { FirebaseOptions } from 'firebase/app';

/**
 * Firebase の設定値。Firebase コンソールの「プロジェクトの設定 → マイアプリ」に出ている値を入れる。
 * この値は公開されても問題ない（誰が何をできるかは firestore.rules で決めている）。
 */
export const firebaseConfig: FirebaseOptions = {
  apiKey: 'AIzaSyB6vt4tXDASZOjVaExfzaC4limIArYDySc',
  authDomain: 'mahjong-log-yokohama.firebaseapp.com',
  projectId: 'mahjong-log-yokohama',
  storageBucket: 'mahjong-log-yokohama.firebasestorage.app',
  messagingSenderId: '944587392925',
  appId: '1:944587392925:web:e6417db3a9eb1c0644d174',
};
