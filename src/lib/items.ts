import type { CalEvent, Color, Profile, Shift, Workplace } from './types';
import { formatRange, span } from './time';
import type { Interval } from './freeTime';
import { shiftPay } from './pay';

export type Tone = Color | 'both';

/** カレンダー表示用に予定とシフトをまとめた1件 */
export interface DayItem {
  key: string;
  kind: 'event' | 'shift';
  id: string;
  date: string;
  tone: Tone;
  /** 予定の持ち主（null = 二人） */
  ownerId: string | null;
  title: string;
  label: string;
  start: string | null;
  end: string | null;
  memo: string | null;
  sub?: string;
}

export function buildItems(
  events: CalEvent[],
  shifts: Shift[],
  profiles: Profile[],
  workplaces: Workplace[],
): Map<string, DayItem[]> {
  const color = (id: string | null): Tone => (id == null ? 'both' : profiles.find((p) => p.id === id)?.color ?? 'coral');
  const all: DayItem[] = [
    ...events.map<DayItem>((e) => ({
      key: `e-${e.id}`,
      kind: 'event',
      id: e.id,
      date: e.date,
      tone: color(e.owner_id),
      ownerId: e.owner_id,
      title: e.title,
      label: formatRange(e.start_time, e.end_time),
      start: e.start_time,
      end: e.end_time,
      memo: e.memo,
      sub: e.category,
    })),
    ...shifts.map<DayItem>((s) => {
      const wp = workplaces.find((w) => w.id === s.workplace_id);
      return {
        key: `s-${s.id}`,
        kind: 'shift',
        id: s.id,
        date: s.date,
        tone: color(s.user_id),
        ownerId: s.user_id,
        title: wp?.name ?? 'バイト',
        label: formatRange(s.start_time, s.end_time),
        start: s.start_time,
        end: s.end_time,
        memo: s.memo,
        sub: `シフト・${shiftPay(s, workplaces).toLocaleString('ja-JP')}円見込み`,
      };
    }),
  ];
  all.sort((a, b) => (a.start ?? '').localeCompare(b.start ?? ''));
  const byDate = new Map<string, DayItem[]>();
  for (const it of all) {
    const list = byDate.get(it.date) ?? [];
    list.push(it);
    byDate.set(it.date, list);
  }
  return byDate;
}

/** その人が埋まっている区間（二人の予定は両方とも埋まり扱い、終日は1日中） */
export function busyIntervals(items: DayItem[], profileId: string): Interval[] {
  return items
    .filter((it) => it.ownerId === profileId || it.ownerId === null)
    .map<Interval>((it) => (it.start && it.end ? span(it.start, it.end) : it.start ? [toMin(it.start), toMin(it.start) + 60] : [0, 1440]));
}

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
