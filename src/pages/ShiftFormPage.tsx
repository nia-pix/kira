import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useApp } from '../lib/store';
import { calcPay, defaultBreakMinutes } from '../lib/pay';
import { formatDateJa, formatHours, formatRange, span, todayISO, yen } from '../lib/time';

export default function ShiftFormPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { me, workplaces, profiles } = useApp();

  const [loaded, setLoaded] = useState(!id);
  const [ownerId, setOwnerId] = useState(me.id);
  const [workplaceId, setWorkplaceId] = useState(workplaces[0]?.id ?? '');
  const [date, setDate] = useState(params.get('date') ?? todayISO());
  const [start, setStart] = useState('11:00');
  const [end, setEnd] = useState('17:00');
  const [breakMin, setBreakMin] = useState(0);
  const [breakTouched, setBreakTouched] = useState(!!id);
  const [memo, setMemo] = useState('');
  const [savedName, setSavedName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    api.getShift(id).then((s) => {
      if (!s) {
        setError('シフトが見つかりません');
        return;
      }
      setOwnerId(s.user_id);
      setSavedName(s.workplace_name);
      setWorkplaceId(s.workplace_id);
      setDate(s.date);
      setStart(s.start_time);
      setEnd(s.end_time);
      setBreakMin(s.break_minutes);
      setMemo(s.memo ?? '');
      setLoaded(true);
    });
  }, [id]);

  const wp = workplaces.find((w) => w.id === workplaceId);
  const valid = !!(wp && start && end);
  const duration = valid ? span(start, end)[1] - span(start, end)[0] : 0;

  // 休憩は手で変えるまで休憩ルールから自動
  useEffect(() => {
    if (!breakTouched && wp && valid) setBreakMin(defaultBreakMinutes(wp.break_rule, duration));
  }, [wp, duration, valid, breakTouched]);

  const pay = wp && valid ? calcPay(wp, start, end, breakMin) : null;
  const readOnly = ownerId !== me.id;
  const ownerName = profiles.find((p) => p.id === ownerId)?.display_name;

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!pay) return;
    setBusy(true);
    setError(null);
    try {
      await api.saveShift({
        id,
        user_id: me.id,
        workplace_id: workplaceId,
        date,
        start_time: start,
        end_time: end,
        break_minutes: breakMin,
        workplace_name: wp?.name ?? '',
        memo: memo.trim() || null,
      });
      navigate(`/day/${date}`, { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!id || !confirm('このシフトを削除しますか？')) return;
    setBusy(true);
    try {
      await api.deleteShift(id);
      navigate(`/day/${date}`, { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <header className="form-head">
        <button className="back" onClick={() => navigate(-1)}>‹ 戻る</button>
        <h1>{readOnly ? `${ownerName}のシフト` : id ? 'シフトを編集' : 'シフトを追加'}</h1>
      </header>
      {!loaded && !error ? (
        <p className="muted">読み込み中…</p>
      ) : readOnly ? (
        // 相手のシフト：日時と勤務先だけ（時給・給料は本人だけ）
        <section className="card">
          <p className="item-title">{savedName || 'バイト'}</p>
          <p>
            {formatDateJa(date)} {formatRange(start, end)}
          </p>
          {breakMin > 0 && <p className="muted small">休憩 {breakMin}分</p>}
          {memo && <p className="item-memo">{memo}</p>}
        </section>
      ) : (
        <form className="form" onSubmit={submit}>
          <fieldset className="fieldset">
            <div className="field">
              <span>勤務先</span>
              <div className="seg">
                {workplaces.map((w) => (
                  <button
                    type="button"
                    key={w.id}
                    className={`seg-btn ${workplaceId === w.id ? 'on' : ''}`}
                    onClick={() => setWorkplaceId(w.id)}
                  >
                    {w.name}
                  </button>
                ))}
              </div>
            </div>
            <label className="field">
              <span>日付</span>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
            </label>
            <div className="row">
              <label className="field">
                <span>開始</span>
                <input type="time" value={start} onChange={(e) => setStart(e.target.value)} required />
              </label>
              <label className="field">
                <span>終了</span>
                <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} required />
              </label>
            </div>
            <p className="muted small">終了が開始より前なら日付をまたぐ勤務として計算します（24:00 は 00:00 で入力）</p>
            <label className="field">
              <span>休憩（分）</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                step={5}
                value={breakMin}
                onChange={(e) => {
                  setBreakTouched(true);
                  setBreakMin(Math.max(0, Number(e.target.value) || 0));
                }}
              />
            </label>
            {pay && (
              <div className="card pay-preview">
                <span>
                  実働 {formatHours(pay.workMinutes)}
                  {pay.nightMinutes > 0 && `（うち深夜 ${formatHours(pay.nightMinutes)}）`}
                </span>
                <strong>{yen(pay.pay)}</strong>
              </div>
            )}
            <label className="field">
              <span>メモ</span>
              <textarea value={memo} onChange={(e) => setMemo(e.target.value)} rows={2} />
            </label>
          </fieldset>
          {error && <p className="error">{error}</p>}
          <button className="btn btn-primary" disabled={busy || !pay}>
            保存
          </button>
          {id && (
            <button type="button" className="btn btn-danger" onClick={remove} disabled={busy}>
              削除
            </button>
          )}
        </form>
      )}
    </div>
  );
}
