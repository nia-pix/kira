import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useApp } from '../lib/store';
import { calcPay } from '../lib/pay';
import { yen } from '../lib/time';
import type { BreakRule } from '../lib/types';

type RuleRow = { hours: string; minutes: string; mode: 'atLeast' | 'over'; brk: string };

function toRows(rules: BreakRule[]): RuleRow[] {
  return rules.map((r) => {
    // 361分のような「〜を超えたら」は、6時間・超えたら として表示
    const over = r.atLeast % 60 === 1;
    const base = over ? r.atLeast - 1 : r.atLeast;
    return { hours: String(Math.floor(base / 60)), minutes: String(base % 60), mode: over ? 'over' : 'atLeast', brk: String(r.break) };
  });
}

function toRules(rows: RuleRow[]): BreakRule[] {
  return rows
    .filter((r) => r.hours !== '' && r.brk !== '')
    .map((r) => {
      const base = Number(r.hours) * 60 + Number(r.minutes || 0);
      return { atLeast: r.mode === 'over' ? base + 1 : base, break: Number(r.brk) };
    })
    .sort((a, b) => a.atLeast - b.atLeast);
}

export default function WorkplaceFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { workplaces, reloadWorkplaces } = useApp();
  const existing = workplaces.find((w) => w.id === id);

  const [name, setName] = useState(existing?.name ?? '');
  const [keyword, setKeyword] = useState(existing?.keyword ?? '');
  const [wage, setWage] = useState(existing ? String(existing.hourly_wage) : '');
  const [rate, setRate] = useState(existing ? String(existing.late_night_rate) : '1.25');
  const [rules, setRules] = useState<RuleRow[]>(toRows(existing?.break_rule ?? []));
  const [fixed, setFixed] = useState(!!(existing?.default_start && existing?.default_end));
  const [fixedStart, setFixedStart] = useState(existing?.default_start?.slice(0, 5) ?? '18:00');
  const [fixedEnd, setFixedEnd] = useState(existing?.default_end?.slice(0, 5) ?? '23:00');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (id && !existing) {
    return (
      <div className="page">
        <p className="muted">バイト先が見つかりません</p>
      </div>
    );
  }

  const wageNum = Number(wage);
  const rateNum = Number(rate);
  const valid = name.trim() && keyword.trim() && wageNum > 0 && rateNum >= 1;
  // 例として 18:00〜23:00 の5時間で計算
  const example = valid ? calcPay({ hourly_wage: wageNum, late_night_rate: rateNum }, '18:00', '23:00', 0).pay : null;

  const setRule = (i: number, patch: Partial<RuleRow>) => setRules((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      await api.saveWorkplace({
        id,
        name: name.trim(),
        keyword: keyword.trim(),
        hourly_wage: Math.round(wageNum),
        late_night_rate: rateNum,
        break_rule: toRules(rules),
        default_start: fixed ? fixedStart : null,
        default_end: fixed ? fixedEnd : null,
        sort_order: existing?.sort_order ?? Math.max(0, ...workplaces.map((w) => w.sort_order)) + 1,
      });
      await reloadWorkplaces();
      navigate('/settings', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!id || !confirm(`${existing?.name}を削除しますか？`)) return;
    setBusy(true);
    setError(null);
    try {
      await api.deleteWorkplace(id);
      await reloadWorkplaces();
      navigate('/settings', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <header className="form-head">
        <button className="back" onClick={() => navigate(-1)}>‹ 戻る</button>
        <h1>{id ? 'バイト先を編集' : 'バイト先を追加'}</h1>
      </header>
      <form className="form" onSubmit={submit}>
        <label className="field">
          <span>名前</span>
          <input value={name} onChange={(e) => setName(e.target.value)} required placeholder="例：バズストア" />
        </label>
        <label className="field">
          <span>シフト取り込みのキーワード</span>
          <input value={keyword} onChange={(e) => setKeyword(e.target.value)} required placeholder="例：バズ" />
        </label>
        <div className="row">
          <label className="field">
            <span>時給（円）</span>
            <input type="number" inputMode="numeric" min={1} value={wage} onChange={(e) => setWage(e.target.value)} required />
          </label>
          <label className="field">
            <span>深夜（22時〜）の倍率</span>
            <input type="number" inputMode="decimal" min={1} step={0.05} value={rate} onChange={(e) => setRate(e.target.value)} required />
          </label>
        </div>
        {example != null && <p className="muted small">例：18:00〜23:00 だと {yen(example)}</p>}

        <div className="field">
          <span>休憩ルール</span>
          {rules.length === 0 && <p className="muted small" style={{ margin: 0 }}>休憩なし</p>}
          {rules.map((r, i) => (
            <div key={i} className="rule-row">
              <input type="number" inputMode="numeric" min={0} value={r.hours} onChange={(e) => setRule(i, { hours: e.target.value })} aria-label="時間" />
              時間
              <input type="number" inputMode="numeric" min={0} max={59} value={r.minutes} onChange={(e) => setRule(i, { minutes: e.target.value })} aria-label="分" />
              分
              <select value={r.mode} onChange={(e) => setRule(i, { mode: e.target.value as RuleRow['mode'] })}>
                <option value="atLeast">以上で</option>
                <option value="over">を超えたら</option>
              </select>
              <input type="number" inputMode="numeric" min={0} step={5} value={r.brk} onChange={(e) => setRule(i, { brk: e.target.value })} aria-label="休憩（分）" />
              分休憩
              <button
                type="button"
                className="link-btn rule-remove"
                aria-label="この休憩ルールを消す"
                onClick={() => setRules((rs) => rs.filter((_, j) => j !== i))}
              >
                ✕
              </button>
            </div>
          ))}
          <button type="button" className="link-btn" style={{ alignSelf: 'flex-start' }} onClick={() => setRules((rs) => [...rs, { hours: '6', minutes: '0', mode: 'over', brk: '45' }])}>
            ＋ 休憩ルールを追加
          </button>
        </div>

        <label className="check">
          <input type="checkbox" checked={fixed} onChange={(e) => setFixed(e.target.checked)} />
          固定シフト（取り込みで時間を省略できる）
        </label>
        {fixed && (
          <div className="row">
            <label className="field">
              <span>開始</span>
              <input type="time" value={fixedStart} onChange={(e) => setFixedStart(e.target.value)} required />
            </label>
            <label className="field">
              <span>終了</span>
              <input type="time" value={fixedEnd} onChange={(e) => setFixedEnd(e.target.value)} required />
            </label>
          </div>
        )}

        {error && <p className="error">{error}</p>}
        <button className="btn btn-primary" disabled={busy || !valid}>
          保存
        </button>
        {id && (
          <button type="button" className="btn btn-danger" onClick={remove} disabled={busy}>
            削除
          </button>
        )}
      </form>
    </div>
  );
}
