import type { Category, Workplace } from './types';
import { daysInMonth, fromMinutes, span } from './time';
import { defaultBreakMinutes } from './pay';

/**
 * シフト貼り付けテキストのパーサー。
 *
 *   1 学校
 *   2 11:30~17:00 バズ 19:00~24:00 カラオケ
 *   3 ゆうくん
 *   6 11:30~17:00 バズ ゆうくん
 *
 * - 行頭の数字が日。"2(火)" "2日" も可。日がない行は直前の日の続き
 * - "12月" "2026年12月" だけの行は対象月の切り替え
 * - 時刻範囲 + 勤務先キーワード → シフト
 * - 勤務先キーワードだけ → 勤務先の固定時間（未設定なら時刻を空欄で要入力）
 * - 二人キーワード（ゆうくん 等）→ 終日の「二人の予定」
 * - 学校/大学 → 終日の学校予定、それ以外の単語 → 終日の予定（時刻が前にあれば時刻付き）
 * - 休 / 休み / × / OFF は何も登録しない
 */

export type ParsedRow =
  | {
      kind: 'shift';
      line: number;
      date: string;
      workplace_id: string;
      start_time: string;
      end_time: string;
      break_minutes: number;
    }
  | {
      kind: 'event';
      line: number;
      date: string;
      title: string;
      category: Category;
      together: boolean;
      start_time: string | null;
      end_time: string | null;
    };

export interface ParseError {
  line: number;
  text: string;
  message: string;
}

export interface ParseOptions {
  year: number;
  month: number;
  workplaces: Workplace[];
  /** 「二人の予定」として扱う単語（相手の呼び名など） */
  togetherKeywords: string[];
}

const TIME = String.raw`(\d{1,2})(?::(\d{2}))?`;
const DASH = String.raw`[~〜～\-−ー–—]`;
const RANGE_RE = new RegExp(String.raw`${TIME}\s*${DASH}\s*${TIME}`, 'g');
const RANGE_ONLY_RE = new RegExp(String.raw`^${TIME}\s*${DASH}\s*${TIME}$`);
const DAY_RE = /^(\d{1,2})\s*(?:日)?\s*(?:[(（][^)）]*[)）])?\s*/;
const MONTH_RE = /^(?:(\d{4})\s*年\s*)?(\d{1,2})\s*月(?:分)?(?:\s*シフト)?\s*$/;
const OFF_WORDS = new Set(['休', '休み', '×', '✕', 'x', 'X', 'OFF', 'off', '-', '−', 'ー']);
const SCHOOL_WORDS = ['学校', '大学', '授業', 'ゼミ'];

const pad = (n: number) => String(n).padStart(2, '0');

function normalize(s: string): string {
  // 全角英数・コロン・チルダなどを半角に
  return s.normalize('NFKC').replace(/　/g, ' ').trim();
}

function toHHMM(h: string, m: string | undefined): string | null {
  const hh = Number(h);
  const mm = m ? Number(m) : 0;
  if (hh > 30 || mm > 59) return null;
  return fromMinutes(hh * 60 + mm);
}

function matchWorkplace(token: string, workplaces: Workplace[]): Workplace | undefined {
  // 長いキーワードを優先
  return [...workplaces]
    .sort((a, b) => b.keyword.length - a.keyword.length)
    .find((w) => token.includes(w.keyword) || token.includes(w.name));
}

export function parseShiftText(text: string, opts: ParseOptions): { rows: ParsedRow[]; errors: ParseError[] } {
  const rows: ParsedRow[] = [];
  const errors: ParseError[] = [];
  let { year, month } = opts;
  let currentDay: number | null = null;

  const lines = text.split(/\r?\n/);
  lines.forEach((raw, idx) => {
    const lineNo = idx + 1;
    let line = normalize(raw);
    if (!line) return;

    const mm = line.match(MONTH_RE);
    if (mm) {
      if (mm[1]) year = Number(mm[1]);
      month = Number(mm[2]);
      currentDay = null;
      return;
    }

    const dm = line.match(DAY_RE);
    // "11:30~17:00 バズ" のように時刻で始まる行は日付ではない
    if (dm && !RANGE_ONLY_RE.test(line.split(/\s+/)[0]) && !/^\d{1,2}:/.test(line)) {
      currentDay = Number(dm[1]);
      line = line.slice(dm[0].length);
    }
    if (currentDay == null) {
      errors.push({ line: lineNo, text: raw, message: '日付が読み取れません' });
      return;
    }
    if (currentDay < 1 || currentDay > daysInMonth(year, month)) {
      errors.push({ line: lineNo, text: raw, message: `${month}月に${currentDay}日はありません` });
      return;
    }
    const date = `${year}-${pad(month)}-${pad(currentDay)}`;

    // 時刻範囲の前後に空白を入れて分割（"11:30~17:00バズ" 対策）
    const tokens = line
      .replace(RANGE_RE, (m) => ` ${m.replace(/\s+/g, '')} `)
      .split(/[\s、,／/]+/)
      .filter(Boolean);

    let pending: { start: string; end: string } | null = null;

    const flushPendingAsError = () => {
      if (pending) {
        errors.push({ line: lineNo, text: raw, message: `${pending.start}〜${pending.end} の内容がありません` });
        pending = null;
      }
    };

    for (const token of tokens) {
      const rm = token.match(RANGE_ONLY_RE);
      if (rm) {
        flushPendingAsError();
        const start = toHHMM(rm[1], rm[2]);
        const end = toHHMM(rm[3], rm[4]);
        if (!start || !end) {
          errors.push({ line: lineNo, text: raw, message: `時刻が不正です: ${token}` });
        } else {
          pending = { start, end };
        }
        continue;
      }
      if (OFF_WORDS.has(token)) {
        pending = null;
        continue;
      }

      const wp = matchWorkplace(token, opts.workplaces);
      if (wp) {
        const start = pending?.start ?? wp.default_start?.slice(0, 5) ?? '';
        const end = pending?.end ?? wp.default_end?.slice(0, 5) ?? '';
        const dur = start && end ? span(start, end)[1] - span(start, end)[0] : 0;
        rows.push({
          kind: 'shift',
          line: lineNo,
          date,
          workplace_id: wp.id,
          start_time: start,
          end_time: end,
          break_minutes: defaultBreakMinutes(wp.break_rule, dur),
        });
        pending = null;
        continue;
      }

      const together = opts.togetherKeywords.some((k) => k && token.includes(k));
      const school = SCHOOL_WORDS.some((k) => token.includes(k));
      const category: Category = together ? '二人' : school ? '学校' : 'その他';
      rows.push({
        kind: 'event',
        line: lineNo,
        date,
        title: together ? `${token}と` : token,
        category,
        together,
        start_time: pending?.start ?? null,
        end_time: pending?.end ?? null,
      });
      pending = null;
    }
    flushPendingAsError();
  });

  return { rows, errors };
}
