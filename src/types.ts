// 日付は 'YYYY-MM-DD'（端末の時刻）。時刻は 0:00 からの分（例：18:30 → 1110）。

export type Kid = { id: string; name: string; order: number };

/** 勉強できない時間（学校・塾・習い事など）。毎週くり返すか、1日だけ */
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
};

/** いつも出る宿題のひな形 */
export type Template = {
  id: string;
  kidId: string;
  subject: string;
  title: string;
  minutes: number;
  /** 宿題が出る曜日（授業の曜日） */
  weekday: number;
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
  /** planned=予定 / done=できた */
  status: 'planned' | 'done';
};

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
};

export type Col = 'kids' | 'blocks' | 'templates' | 'tasks' | 'pieces';
