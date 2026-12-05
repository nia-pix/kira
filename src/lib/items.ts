import type { CalEvent, Color, Profile, Shift, Workplace } from './types';
import { formatRange, parseISODate, span, toISODate, toMinutes } from './time';
import type { Interval } from './freeTime';
import { shiftPay } from './pay';
import { assignHues } from './palette';

export type Tone = Color | 'both';

/** カレンダー表示用に予定とシフトをまとめた1件（複数日の予定は日ごとに1件ずつ） */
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
  /** その日の中での開始・終了（null = その日の頭から／終わりまで） */
  start: string | null;
  end: string | null;
  /** 終日扱い（時刻なし、または複数日の途中の日） */
  allDay: boolean;
  /** 複数日の予定の一部 */
  multiDay: boolean;
  /** 複数日の予定の2日目以降 */
  continued: boolean;
  memo: string | null;
  sub?: string;
  /** 背景色の種類（バイト先ごと hue-0〜5、学校 hue-school）。なければ人の色 */
  hue?: string;
}

const md = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;

function eventDays(e: CalEvent): string[] {
  if (!e.end_date || e.end_date <= e.date) return [e.date];
  const days: string[] = [];
  const end = parseISODate(e.end_date);
  for (const d = parseISODate(e.date); d <= end && days.length < 62; d.setDate(d.getDate() + 1)) days.push(toISODate(d));
  return days;
}

function eventItems(e: CalEvent, tone: Tone): DayItem[] {
  const hue = e.category === '学校' && tone !== 'both' ? 'hue-school' : undefined;
  const days = eventDays(e);
  const multi = days.length > 1;
  return days.map((day, i) => {
    const first = i === 0;
    const last = i === days.length - 1;
    const start = multi ? (first ? e.start_time : null) : e.start_time;
    const end = multi ? (last ? e.end_time : null) : e.end_time;
    let label = formatRange(e.start_time, e.end_time);
    if (multi) {
      const range = `${md(e.date)}〜${md(e.end_date!)}`;
      label = first && start ? `${start}〜（${range}）` : last && end ? `〜${end}（${range}）` : `終日（${range}）`;
    }
    return {
      key: `e-${e.id}-${day}`,
      kind: 'event' as const,
      id: e.id,
      date: day,
      tone,
      ownerId: e.owner_id,
      title: e.title,
      label,
      start,
      end,
      allDay: !start && !end,
      multiDay: multi,
      continued: !first,
      memo: e.memo,
      hue,
      sub: multi ? `${e.category}・${days.length}日間` : e.category,
    };
  });
}

export function buildItems(
  events: CalEvent[],
  shifts: Shift[],
  profiles: Profile[],
  workplaces: Workplace[],
): Map<string, DayItem[]> {
  const hues = assignHues([...workplaces.map((w) => w.name), ...shifts.map((s) => s.workplace_name)]);
  const color = (id: string | null): Tone => (id == null ? 'both' : profiles.find((p) => p.id === id)?.color ?? 'coral');
  const all: DayItem[] = [
    ...events.flatMap((e) => eventItems(e, color(e.owner_id))),
    ...shifts.map<DayItem>((s) => {
      const pay = shiftPay(s, workplaces);
      return {
        key: `s-${s.id}`,
        kind: 'shift',
        id: s.id,
        date: s.date,
        tone: color(s.user_id),
        ownerId: s.user_id,
        title: s.workplace_name || 'バイト',
        label: formatRange(s.start_time, s.end_time),
        start: s.start_time,
        end: s.end_time,
        allDay: false,
        multiDay: false,
        continued: false,
        memo: s.memo,
        hue: hues.has(s.workplace_name) ? `hue-${hues.get(s.workplace_name)}` : undefined,
        // 給料は本人にだけ（相手の勤務先＝時給は読めないので pay は null）
        sub: pay == null ? 'シフト' : `シフト・${pay.toLocaleString('ja-JP')}円見込み`,
      };
    }),
  ];
  // 終日・複数日 → 時刻順
  all.sort((a, b) => Number(b.allDay) - Number(a.allDay) || (a.start ?? '').localeCompare(b.start ?? ''));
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
    .map<Interval>((it) => {
      if (it.start && it.end) return span(it.start, it.end);
      if (it.start) {
        // 開始だけ：複数日の初日なら日の終わりまで、1日の予定なら1時間とみなす
        const s = toMinutes(it.start);
        return [s, it.multiDay ? 1440 : s + 60];
      }
      if (it.end) return [0, toMinutes(it.end)];
      return [0, 1440];
    });
}
