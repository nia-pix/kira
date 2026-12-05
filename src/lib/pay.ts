import type { BreakRule, Shift, Workplace } from './types';
import { span } from './time';

export interface PayInput {
  hourly_wage: number;
  late_night_rate: number;
}

/** 深夜帯（22:00〜翌5:00）。日またぎ・早朝開始の両方を拾えるよう 2 日分並べる */
const NIGHT_WINDOWS: [number, number][] = [
  [0, 5 * 60],
  [22 * 60, 29 * 60],
  [46 * 60, 53 * 60],
];

function overlap(a: [number, number], b: [number, number]): number {
  return Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0]));
}

/** 拘束時間（分）に対する休憩時間をルールから決める */
export function defaultBreakMinutes(rules: BreakRule[], durationMinutes: number): number {
  let br = 0;
  for (const r of rules) if (durationMinutes >= r.atLeast) br = Math.max(br, r.break);
  return br;
}

export interface PayBreakdown {
  /** 拘束時間 */
  durationMinutes: number;
  /** 実働 */
  workMinutes: number;
  /** 実働のうち深夜割増の分 */
  nightMinutes: number;
  pay: number;
}

/**
 * 給料の見込み。休憩は通常時間帯から先に差し引く（休憩をいつ取るかは不明なので近似）。
 */
export function calcPay(wp: PayInput, start: string, end: string, breakMinutes: number): PayBreakdown {
  const sp = span(start, end);
  const duration = sp[1] - sp[0];
  const nightRaw = NIGHT_WINDOWS.reduce((sum, w) => sum + overlap(sp, w), 0);
  const normalRaw = duration - nightRaw;
  const br = Math.min(Math.max(0, breakMinutes), duration);
  const normal = Math.max(0, normalRaw - br);
  const night = nightRaw - Math.max(0, br - normalRaw);
  const pay = (normal / 60) * wp.hourly_wage + (night / 60) * wp.hourly_wage * wp.late_night_rate;
  return { durationMinutes: duration, workMinutes: normal + night, nightMinutes: night, pay: Math.round(pay) };
}

/**
 * シフトの給料見込み。時給を後から変えても反映されるよう、今の勤務先設定で計算する。
 * 相手のシフトは勤務先（時給）が読めないので null。
 */
export function shiftPay(s: Shift, workplaces: Workplace[]): number | null {
  const wp = workplaces.find((w) => w.id === s.workplace_id);
  return wp ? calcPay(wp, s.start_time, s.end_time, s.break_minutes).pay : null;
}
