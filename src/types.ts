// 日付は 'YYYY-MM-DD'（端末の時刻）。時刻は 0:00 からの分（例：18:30 → 1110）。

export type Kid = { id: string; name: string; order: number };

/** 勉強できない時間（学校・塾・習い事・テストなど）。毎週くり返すか、1日だけ */
export type Block = {
  id: string;
  kidId: string;
  title: string;
  start: number;
  end: number;
  /** くり返す曜日（0=日〜6=土）。1日だけのときは空 */
  weekdays: number[];
  /** 1日だけのときの日付 */
  date?: string;
  /** えらんだ日だけ（講習など）。あるときは曜日を見ない */
  dates?: string[];
  /** 毎週の予定の期間（夏休みだけ、など）。なければずっと */
  from?: string;
  to?: string;
  /** 休みの日（この日はこの予定がない） */
  skips?: string[];
  /** この日だけ時間が違う（早く帰る日など） */
  overrides?: Record<string, { start: number; end: number }>;
  /** 塾の授業：回を自動で数える */
  lesson?: Lesson;
  /** テスト（1日だけの予定） */
  test?: TestInfo;
  /** 学期ごとにまとめて入れた予定なら、その学期（同じ学期の予定は同じ id） */
  termId?: string;
  termName?: string;
  /** まとめて入れた予定の種類：学校 / 塾の通常授業 / 塾の特別授業（講習）。古い学期の表で入れたものはなし */
  termKind?: TermKind;
};

export type TermKind = 'school' | 'regular' | 'special';

/** 授業の回の起点（この日の授業が第◯回。あとの授業はここから1つずつ進む） */
export type Anchor = { date: string; no: number };

export type Lesson = {
  /** regular=通常授業（回を数え、毎回の宿題を自動で作る） / special=特別授業。ないときは通常授業 */
  kind?: 'regular' | 'special';
  /** 授業の名前（国語など） */
  name: string;
  /** この日が第◯回（あとの回はここから数える）。日付の順 */
  anchors: Anchor[];
  /**
   * 教科ごとの回の起点（国語・算数…は別々に数える）。あるときは anchors を使わない。
   * 同じまとまり（termId）の、その教科の授業を日付の順に数える。まとまりの予定には同じものを入れておく
   */
  subjectAnchors?: Record<string, Anchor[]>;
};

export type TestInfo = {
  /** 育成テスト・公開模試など */
  kind: string;
  /** 第◯回 */
  no?: number;
};

/** 締め切りに使うテストの種類 */
export const DEADLINE_TEST = '育成テスト';

/** いつも出る宿題のひな形 */
export type Template = {
  id: string;
  kidId: string;
  subject: string;
  title: string;
  minutes: number;
  /** 宿題が出る曜日（授業の曜日） */
  weekday: number;
  /** 塾の授業（予定）のあとに毎回出る宿題なら、その予定の id。授業の日に自動で宿題を作る */
  lessonBlockId?: string;
  /** この日より前の授業の分は自動で作らない（ひな形を作った日の1週間前） */
  since?: string;
  order: number;
};

/** 宿題1つ。付箋のもと */
export type Task = {
  id: string;
  kidId: string;
  subject: string;
  title: string;
  minutes: number;
  /** 出された日（この日からできる） */
  issued: string;
  /** 締め切り（この日までに終わらせる） */
  due: string;
  /** 全部終わった */
  done: boolean;
  templateId?: string;
  /** 塾の授業から自動で作った宿題 */
  auto?: boolean;
  /** 名前・締め切りを手で直した（自動で直さない） */
  titleEdited?: boolean;
  dueEdited?: boolean;
  issuedEdited?: boolean;
  /** 消した（自動で作った宿題を、もう一度作らないために残す） */
  deleted?: boolean;
  createdAt: number;
};

/** 時間割に貼った付箋 */
export type Piece = {
  id: string;
  kidId: string;
  taskId: string;
  date: string;
  start: number;
  minutes: number;
  /** ふりかえりの結果 */
  status: PieceStatus;
  /** できたけど時間がかかった：かかった時間（分） */
  actual?: number;
  /** まだ途中：あとどのくらいかかるか（分） */
  left?: number;
};

/**
 * planned=予定（まだふりかえっていない） / done=時間内にできた / slow=できたけど時間がかかった
 * partial=まだ途中 / skipped=手を付けられなかった
 */
export type PieceStatus = 'planned' | 'done' | 'slow' | 'partial' | 'skipped';

export type Settings = {
  /** テストの日（どれか1回分の土曜日）。ここから2週間ごと */
  testDate: string;
  /** 時間割に出す時間 */
  dayStart: number;
  dayEnd: number;
};

export type FamilyData = {
  settings: Settings;
  kids: Kid[];
  blocks: Block[];
  templates: Template[];
  tasks: Task[];
  pieces: Piece[];
  /** 消した宿題の id（自動で作り直さないため）。tasks には入らない */
  hiddenTaskIds: string[];
  /** 消した印のついた宿題（リセットで本当に消すため） */
  hiddenTasks: Task[];
};

export type Col = 'kids' | 'blocks' | 'templates' | 'tasks' | 'pieces';
