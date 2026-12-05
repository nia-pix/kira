import { describe, expect, it } from 'vitest';
import { parseShiftText } from './shiftParser';
import { calcPay, defaultBreakMinutes } from './pay';
import { commonFreeSlots } from './freeTime';
import type { Workplace } from './types';

const wps: Workplace[] = [
  { id: 'buzz', user_id: 'a', name: 'バズストア', keyword: 'バズ', hourly_wage: 1500, late_night_rate: 1.25, break_rule: [{ atLeast: 361, break: 45 }], default_start: null, default_end: null, sort_order: 1 },
  { id: 'kara', user_id: 'a', name: 'カラオケ', keyword: 'カラオケ', hourly_wage: 1250, late_night_rate: 1.25, break_rule: [{ atLeast: 480, break: 30 }], default_start: null, default_end: null, sort_order: 2 },
  { id: 'niko', user_id: 'a', name: 'ニコラシカ', keyword: 'ニコラシカ', hourly_wage: 1500, late_night_rate: 1.25, break_rule: [], default_start: '18:00', default_end: '23:00', sort_order: 3 },
];
const opts = { year: 2026, month: 12, workplaces: wps, togetherKeywords: ['ゆうくん'] };

describe('parseShiftText', () => {
  it('parses the sample from the spec', () => {
    const { rows, errors } = parseShiftText(
      '1 学校\n2 11:30~17:00 バズ 19:00~24:00 カラオケ\n3 ゆうくん\n6 11:30~17:00 バズ ゆうくん',
      opts,
    );
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(6);
    expect(rows[0]).toMatchObject({ kind: 'event', date: '2026-12-01', category: '学校', start_time: null });
    expect(rows[1]).toMatchObject({ kind: 'shift', date: '2026-12-02', workplace_id: 'buzz', start_time: '11:30', end_time: '17:00', break_minutes: 0 });
    expect(rows[2]).toMatchObject({ kind: 'shift', workplace_id: 'kara', start_time: '19:00', end_time: '00:00' });
    expect(rows[3]).toMatchObject({ kind: 'event', date: '2026-12-03', category: '二人', together: true });
    expect(rows[4]).toMatchObject({ kind: 'shift', date: '2026-12-06' });
    expect(rows[5]).toMatchObject({ kind: 'event', date: '2026-12-06', together: true });
  });

  it('handles full-width, no spaces, weekday suffixes, month headers and off days', () => {
    const { rows, errors } = parseShiftText(
      '1月\n２（金）　１１：３０〜１７：００バズ\n3 休み\n4日 ニコラシカ\n 10~18 ゼミ',
      opts,
    );
    expect(errors).toEqual([]);
    expect(rows.map((r) => [r.kind, r.date])).toEqual([
      ['shift', '2026-01-02'],
      ['shift', '2026-01-04'],
      ['event', '2026-01-04'],
    ]);
    expect(rows[1]).toMatchObject({ start_time: '18:00', end_time: '23:00' });
    expect(rows[2]).toMatchObject({ category: '学校', start_time: '10:00', end_time: '18:00' });
  });

  it('reports errors', () => {
    const { errors } = parseShiftText('32 バズ\nバズ\n5 11:00~15:00', opts);
    expect(errors.map((e) => e.line)).toEqual([1, 2, 3]);
  });
});

describe('pay', () => {
  it('break rules', () => {
    expect(defaultBreakMinutes(wps[0].break_rule, 360)).toBe(0);
    expect(defaultBreakMinutes(wps[0].break_rule, 390)).toBe(45);
    expect(defaultBreakMinutes(wps[1].break_rule, 479)).toBe(0);
    expect(defaultBreakMinutes(wps[1].break_rule, 480)).toBe(30);
  });
  it('day shift', () => {
    expect(calcPay(wps[0], '11:30', '17:00', 0).pay).toBe(8250);
  });
  it('late night across midnight', () => {
    // 19-22 normal 3h, 22-24 night 2h
    const r = calcPay(wps[1], '19:00', '00:00', 0);
    expect(r.nightMinutes).toBe(120);
    expect(r.pay).toBe(3 * 1250 + 2 * 1250 * 1.25);
  });
  it('break taken from normal time first', () => {
    const r = calcPay(wps[1], '16:00', '00:00', 30);
    expect(r.workMinutes).toBe(450);
    expect(r.pay).toBe(5.5 * 1250 + 2 * 1250 * 1.25);
  });
});

describe('commonFreeSlots', () => {
  it('finds shared free time', () => {
    const slots = commonFreeSlots(
      [[11 * 60 + 30, 17 * 60], [19 * 60, 24 * 60]],
      [[9 * 60, 18 * 60]],
      { from: 9 * 60, to: 24 * 60, minLength: 60 },
    );
    expect(slots).toEqual([[18 * 60, 19 * 60]]);
  });
});
