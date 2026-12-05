import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useApp } from '../lib/store';
import { parseShiftText, type ParseError, type ParsedRow } from '../lib/shiftParser';
import { calcPay, defaultBreakMinutes } from '../lib/pay';
import { addMonths, daysInMonth, monthRange, parseISODate, span, WEEKDAYS, yen } from '../lib/time';
import type { NewEvent, NewShift, Workplace } from '../lib/types';

type Row = ParsedRow & { key: number; include: boolean };

const SAMPLE = `1 学校
2 11:30~17:00 バズ 19:00~24:00 カラオケ
3 ゆうくん
6 11:30~17:00 バズ ゆうくん`;

const pad = (n: number) => String(n).padStart(2, '0');

function rowPay(row: Row, workplaces: Workplace[]) {
  if (row.kind !== 'shift' || !row.start_time || !row.end_time) return null;
  const wp = workplaces.find((w) => w.id === row.workplace_id);
  return wp ? calcPay(wp, row.start_time, row.end_time, row.break_minutes) : null;
}

export default function ImportPage() {
  const { me, partner, workplaces } = useApp();
  const navigate = useNavigate();
  const now = new Date();
  // シフトは月ごとに先に決まるので、月の後半なら翌月を初期値にする
  const initial = now.getDate() >= 15 ? addMonths(now.getFullYear(), now.getMonth() + 1, 1) : { year: now.getFullYear(), month: now.getMonth() + 1 };
  const [ym, setYm] = useState(`${initial.year}-${pad(initial.month)}`);
  const [text, setText] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [errors, setErrors] = useState<ParseError[]>([]);
  const [replace, setReplace] = useState(true);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [year, month] = ym.split('-').map(Number);
  const monthOptions = useMemo(
    () => [-1, 0, 1, 2].map((d) => addMonths(now.getFullYear(), now.getMonth() + 1, d)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const parse = () => {
    const res = parseShiftText(text, {
      year,
      month,
      workplaces,
      togetherKeywords: ['ゆうくん', partner?.display_name ?? ''].filter(Boolean),
    });
    setRows(res.rows.map((r, i) => ({ ...r, key: i, include: true })));
    setErrors(res.errors);
    setSaveError(null);
  };

  const update = (key: number, patch: Partial<Row>) =>
    setRows((rs) =>
      rs!.map((r) => {
        if (r.key !== key) return r;
        const next = { ...r, ...patch } as Row;
        // 時刻・勤務先が変わったら休憩を自動で引き直す（休憩を直接いじった時は除く）
        if (next.kind === 'shift' && !('break_minutes' in patch) && next.start_time && next.end_time) {
          const wp = workplaces.find((w) => w.id === next.workplace_id);
          const [s, e] = span(next.start_time, next.end_time);
          if (wp) next.break_minutes = defaultBreakMinutes(wp.break_rule, e - s);
        }
        return next;
      }),
    );

  const included = rows?.filter((r) => r.include) ?? [];
  const invalid = included.filter((r) => r.kind === 'shift' && (!r.start_time || !r.end_time));
  const total = included.reduce((sum, r) => sum + (rowPay(r, workplaces)?.pay ?? 0), 0);
  const nShifts = included.filter((r) => r.kind === 'shift').length;
  const nEvents = included.length - nShifts;
  // 取り込み結果の月（テキスト内の "1月" 見出しで変わることがある）
  const months = [...new Set(included.map((r) => r.date.slice(0, 7)))].sort();

  const save = async () => {
    if (!rows || invalid.length) return;
    setBusy(true);
    setSaveError(null);
    try {
      const shifts: NewShift[] = [];
      const events: NewEvent[] = [];
      for (const r of included) {
        if (r.kind === 'shift') {
          shifts.push({
            user_id: me.id,
            workplace_id: r.workplace_id,
            date: r.date,
            start_time: r.start_time,
            end_time: r.end_time,
            break_minutes: r.break_minutes,
            workplace_name: workplaces.find((w) => w.id === r.workplace_id)?.name ?? '',
            memo: null,
          });
        } else {
          events.push({
            owner_id: r.together ? null : me.id,
            title: r.title,
            category: r.together ? '二人' : r.category,
            date: r.date,
            end_date: null,
            start_time: r.start_time,
            end_time: r.end_time,
            memo: null,
          });
        }
      }
      const shiftMonths = [...new Set(shifts.map((s) => s.date.slice(0, 7)))].sort();
      let replaceShiftsOf;
      if (replace && shiftMonths.length) {
        const first = shiftMonths[0].split('-').map(Number);
        const last = shiftMonths[shiftMonths.length - 1].split('-').map(Number);
        replaceShiftsOf = {
          userId: me.id,
          from: monthRange(first[0], first[1]).from,
          to: monthRange(last[0], last[1]).to,
        };
      }
      await api.importBatch({ shifts, events, replaceShiftsOf });
      navigate(`/?m=${months[0] ?? ym}`);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <header className="form-head">
        <h1>シフト取り込み</h1>
      </header>

      <div className="form">
        <label className="field">
          <span>何月のシフト？</span>
          <select value={ym} onChange={(e) => setYm(e.target.value)}>
            {monthOptions.map((m) => (
              <option key={`${m.year}-${m.month}`} value={`${m.year}-${pad(m.month)}`}>
                {m.year}年{m.month}月
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>シフトを貼り付け</span>
          <textarea
            className="mono"
            rows={8}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={SAMPLE}
          />
        </label>
        <p className="muted small">
          1行に「日 時間 勤務先」。キーワード：{workplaces.map((w) => w.keyword).join('／')}・学校・ゆうくん（二人の予定）・休み
        </p>
        <button className="btn btn-primary" onClick={parse} disabled={!text.trim()}>
          読み取る
        </button>
      </div>

      {errors.length > 0 && (
        <section className="card errors">
          <h2>読み取れなかった行</h2>
          <ul>
            {errors.map((e, i) => (
              <li key={i}>
                <span className="muted small">{e.line}行目</span> <code>{e.text.trim()}</code> — {e.message}
              </li>
            ))}
          </ul>
        </section>
      )}

      {rows && (
        <section className="preview">
          <h2>
            確認（{nShifts}件のシフト・{nEvents}件の予定）
          </h2>
          {rows.length === 0 && <p className="muted">登録するものがありません</p>}
          <ul className="preview-list">
            {rows.map((r) => (
              <PreviewRow key={r.key} row={r} workplaces={workplaces} onChange={(p) => update(r.key, p)} />
            ))}
          </ul>

          {nShifts > 0 && (
            <div className="card pay-preview">
              <span>この取り込みの給料見込み</span>
              <strong>{yen(total)}</strong>
            </div>
          )}
          {nShifts > 0 && (
            <label className="check">
              <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
              {months.map((m) => `${Number(m.slice(5))}月`).join('・')}の登録済みシフトを置き換える
            </label>
          )}
          {invalid.length > 0 && <p className="error">時間が空のシフトがあります。入力するか、チェックを外してください。</p>}
          {saveError && <p className="error">{saveError}</p>}
          <button className="btn btn-primary" onClick={save} disabled={busy || !included.length || invalid.length > 0}>
            {busy ? '登録中…' : `${included.length}件を登録`}
          </button>
        </section>
      )}
    </div>
  );
}

function PreviewRow({
  row,
  workplaces,
  onChange,
}: {
  row: Row;
  workplaces: Workplace[];
  onChange: (p: Partial<Row>) => void;
}) {
  const d = parseISODate(row.date);
  const pay = rowPay(row, workplaces);
  const rowYear = d.getFullYear();
  const rowMonth = d.getMonth() + 1;
  const tone = row.kind === 'shift' ? 'coral' : row.together ? 'both' : 'coral';

  return (
    <li className={`preview-row tone-${tone} ${row.include ? '' : 'excluded'}`}>
      <div className="preview-top">
        <input
          type="checkbox"
          checked={row.include}
          onChange={(e) => onChange({ include: e.target.checked })}
          aria-label="登録する"
        />
        <select
          className="day-select"
          value={d.getDate()}
          onChange={(e) => onChange({ date: `${rowYear}-${pad(rowMonth)}-${pad(Number(e.target.value))}` })}
        >
          {Array.from({ length: daysInMonth(rowYear, rowMonth) }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>
              {rowMonth}/{n}（{WEEKDAYS[new Date(rowYear, rowMonth - 1, n).getDay()]}）
            </option>
          ))}
        </select>
        {row.kind === 'shift' ? (
          <select value={row.workplace_id} onChange={(e) => onChange({ workplace_id: e.target.value })}>
            {workplaces.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        ) : (
          <input className="title-input" value={row.title} onChange={(e) => onChange({ title: e.target.value })} />
        )}
      </div>
      <div className="preview-bottom">
        <input
          type="time"
          value={row.start_time ?? ''}
          onChange={(e) => onChange({ start_time: e.target.value || (row.kind === 'shift' ? '' : null) })}
          aria-label="開始"
        />
        <span>〜</span>
        <input
          type="time"
          value={row.end_time ?? ''}
          onChange={(e) => onChange({ end_time: e.target.value || (row.kind === 'shift' ? '' : null) })}
          aria-label="終了"
        />
        {row.kind === 'shift' ? (
          <>
            <label className="break-input">
              休憩
              <input
                type="number"
                inputMode="numeric"
                min={0}
                step={5}
                value={row.break_minutes}
                onChange={(e) => onChange({ break_minutes: Math.max(0, Number(e.target.value) || 0) })}
              />
              分
            </label>
            <span className="preview-pay">{pay ? yen(pay.pay) : '時間を入力'}</span>
          </>
        ) : (
          <span className="preview-tag">{row.together ? '二人の予定' : row.category}{!row.start_time && '・終日'}</span>
        )}
      </div>
    </li>
  );
}
