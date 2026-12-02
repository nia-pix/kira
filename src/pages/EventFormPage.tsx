import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useApp } from '../lib/store';
import { CATEGORIES, type Category } from '../lib/types';
import { todayISO } from '../lib/time';

type OwnerChoice = string | 'both';

export default function EventFormPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { me, profiles } = useApp();

  const [loaded, setLoaded] = useState(!id);
  const [title, setTitle] = useState('');
  const [owner, setOwner] = useState<OwnerChoice>(me.id);
  const [category, setCategory] = useState<Category>('その他');
  const [date, setDate] = useState(params.get('date') ?? todayISO());
  const [allDay, setAllDay] = useState(false);
  const [start, setStart] = useState('10:00');
  const [end, setEnd] = useState('12:00');
  const [memo, setMemo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    api.getEvent(id).then((e) => {
      if (!e) {
        setError('予定が見つかりません');
        return;
      }
      setTitle(e.title);
      setOwner(e.owner_id ?? 'both');
      setCategory(e.category);
      setDate(e.date);
      setAllDay(!e.start_time);
      if (e.start_time) setStart(e.start_time);
      if (e.end_time) setEnd(e.end_time);
      setMemo(e.memo ?? '');
      setLoaded(true);
    });
  }, [id]);

  const pickOwner = (o: OwnerChoice) => {
    setOwner(o);
    if (o === 'both') setCategory('二人');
    else if (category === '二人') setCategory('その他');
  };

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.saveEvent({
        id,
        title: title.trim(),
        owner_id: owner === 'both' ? null : owner,
        category,
        date,
        start_time: allDay ? null : start,
        end_time: allDay ? null : end || null,
        memo: memo.trim() || null,
      });
      navigate(`/day/${date}`, { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!id || !confirm('この予定を削除しますか？')) return;
    setBusy(true);
    try {
      await api.deleteEvent(id);
      navigate(`/day/${date}`, { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  const ordered = [...profiles].sort((a, b) => (a.color === 'coral' ? 0 : 1) - (b.color === 'coral' ? 0 : 1));

  return (
    <div className="page">
      <header className="form-head">
        <button className="back" onClick={() => navigate(-1)}>‹ 戻る</button>
        <h1>{id ? '予定を編集' : '予定を追加'}</h1>
      </header>
      {!loaded && !error ? (
        <p className="muted">読み込み中…</p>
      ) : (
        <form className="form" onSubmit={submit}>
          <div className="field">
            <span>誰の予定</span>
            <div className="seg">
              {ordered.map((p) => (
                <button
                  type="button"
                  key={p.id}
                  className={`seg-btn tone-${p.color} ${owner === p.id ? 'on' : ''}`}
                  onClick={() => pickOwner(p.id)}
                >
                  {p.display_name}
                </button>
              ))}
              <button type="button" className={`seg-btn tone-both ${owner === 'both' ? 'on' : ''}`} onClick={() => pickOwner('both')}>
                二人
              </button>
            </div>
          </div>
          <label className="field">
            <span>タイトル</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="例：ごはん" />
          </label>
          <div className="field">
            <span>カテゴリ</span>
            <div className="seg">
              {CATEGORIES.map((c) => (
                <button type="button" key={c} className={`seg-btn ${category === c ? 'on' : ''}`} onClick={() => setCategory(c)}>
                  {c}
                </button>
              ))}
            </div>
          </div>
          <label className="field">
            <span>日付</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </label>
          <label className="check">
            <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />
            終日
          </label>
          {!allDay && (
            <div className="row">
              <label className="field">
                <span>開始</span>
                <input type="time" value={start} onChange={(e) => setStart(e.target.value)} required />
              </label>
              <label className="field">
                <span>終了</span>
                <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
              </label>
            </div>
          )}
          <label className="field">
            <span>メモ</span>
            <textarea value={memo} onChange={(e) => setMemo(e.target.value)} rows={3} />
          </label>
          {error && <p className="error">{error}</p>}
          <button className="btn btn-primary" disabled={busy}>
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
