import { createContext, useContext } from 'react';

import type { Change } from './cloud';
import type { Col, FamilyData, Kid } from './types';

export type App = {
  fid: string;
  data: FamilyData;
  /** 選んでいる子ども */
  kid: Kid;
  /** 今の時刻（1分ごとに変わる） */
  now: Date;
  /** まとめて書きかえる */
  apply: (changes: Change[]) => void;
};

export const AppContext = createContext<App | null>(null);

export function useApp(): App {
  const app = useContext(AppContext);
  if (!app) throw new Error('AppContext がありません');
  return app;
}

export const put = <T extends { id: string }>(col: Col, item: T): Change => ({ op: 'put', col, item });
export const del = (col: Col, id: string): Change => ({ op: 'delete', col, id });
