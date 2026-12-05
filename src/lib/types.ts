export type Color = 'coral' | 'blue';
export type Category = '仕事' | '学校' | '二人' | 'その他';
export const CATEGORIES: Category[] = ['仕事', '学校', '二人', 'その他'];

export interface Profile {
  id: string;
  display_name: string;
  color: Color;
  has_shifts: boolean;
}

export interface BreakRule {
  /** 勤務時間（拘束時間）がこの分数以上なら */
  atLeast: number;
  /** この分数の休憩 */
  break: number;
}

/** バイト先。時給を含むので本人だけが読める（RLS） */
export interface Workplace {
  id: string;
  user_id: string;
  name: string;
  keyword: string;
  hourly_wage: number;
  late_night_rate: number;
  break_rule: BreakRule[];
  default_start: string | null;
  default_end: string | null;
  sort_order: number;
}

export interface CalEvent {
  id: string;
  /** null = 二人の予定 */
  owner_id: string | null;
  title: string;
  category: Category;
  /** YYYY-MM-DD（複数日なら初日） */
  date: string;
  /** 複数日の予定の最終日。null = 1日だけ */
  end_date: string | null;
  /** HH:MM / null = 終日。複数日なら start は初日、end は最終日の時刻 */
  start_time: string | null;
  end_time: string | null;
  memo: string | null;
  created_by?: string | null;
}

export interface Shift {
  id: string;
  user_id: string;
  workplace_id: string;
  date: string;
  start_time: string;
  end_time: string;
  break_minutes: number;
  /** 勤務先の名前（相手のカレンダー表示用。相手はバイト先テーブル＝時給を読めないため） */
  workplace_name: string;
  memo: string | null;
}

export type NewEvent = Omit<CalEvent, 'id'> & { id?: string };
export type NewWorkplace = Omit<Workplace, 'id' | 'user_id'> & { id?: string };
export type NewShift = Omit<Shift, 'id'> & { id?: string };
