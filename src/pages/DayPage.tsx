import { useMemo } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApp } from '../lib/store';
import { useRangeData } from '../lib/useRangeData';
import { buildItems, busyIntervals, type DayItem } from '../lib/items';
import { commonFreeSlots } from '../lib/freeTime';
import { formatDateJa, fromMinutes, parseISODate, toISODate } from '../lib/time';

/** 「二人とも空き」を探す時間帯 */
const DAY_FROM = 9 * 60;
const DAY_TO = 24 * 60;

export default function DayPage() {
  const { date = '' } = useParams();
  const navigate = useNavigate();
  const { me, partner, profiles, workplaces } = useApp();
  const { events, shifts, loading, error } = useRangeData(date, date);
  const items = useMemo(() => buildItems(events, shifts, profiles, workplaces).get(date) ?? [], [events, shifts, profiles, workplaces, date]);

  const shiftDay = (delta: number) => {
    const d = parseISODate(date);
    d.setDate(d.getDate() + delta);
    navigate(`/day/${toISODate(d)}`, { replace: true });
  };

  const free = useMemo(() => {
    if (!partner) return null;
    return commonFreeSlots(busyIntervals(items, me.id), busyIntervals(items, partner.id), {
      from: DAY_FROM,
      to: DAY_TO,
      minLength: 60,
    });
  }, [items, me.id, partner]);
  const allFree = free?.length === 1 && free[0][0] === DAY_FROM && free[0][1] === DAY_TO;

  const ordered = [...profiles].sort((a, b) => (a.color === 'coral' ? 0 : 1) - (b.color === 'coral' ? 0 : 1));
  const month = date.slice(0, 7);

  return (
    <div className="page">
      <header className="day-head">
        <Link to={`/?m=${month}`} className="back">‹ {Number(date.slice(5, 7))}月</Link>
        <div className="day-nav">
          <button className="icon-btn" onClick={() => shiftDay(-1)} aria-label="前の日">‹</button>
          <h1>{formatDateJa(date)}</h1>
          <button className="icon-btn" onClick={() => shiftDay(1)} aria-label="次の日">›</button>
        </div>
      </header>

      {error && <p className="error">{error}</p>}

      {free && !loading && (
        <section className={`card free ${free.length ? 'has-free' : ''}`}>
          {allFree ? (
            <p className="free-title">二人とも1日空いてる</p>
          ) : free.length ? (
            <>
              <p className="free-title">二人とも空いてる時間</p>
              <p className="free-slots">
                {free.map(([s, e]) => (
                  <span key={s} className="free-slot">
                    {fromMinutes(s)}〜{e >= 1440 ? '24:00' : fromMinutes(e)}
                  </span>
                ))}
              </p>
            </>
          ) : (
            <p className="free-title muted">二人そろって空いてる時間はなさそう</p>
          )}
        </section>
      )}

      {ordered.map((p) => {
        const mine = items.filter((it) => it.ownerId === p.id);
        return (
          <section key={p.id} className="day-section">
            <h2>
              <span className={`dot dot-${p.color}`} /> {p.display_name}
            </h2>
            {mine.length ? <ItemList items={mine} /> : <p className="muted small empty">{loading ? '…' : '予定なし'}</p>}
          </section>
        );
      })}
      {items.some((it) => it.ownerId === null) && (
        <section className="day-section">
          <h2>
            <span className="dot dot-both" /> 二人
          </h2>
          <ItemList items={items.filter((it) => it.ownerId === null)} />
        </section>
      )}

      <div className="actions">
        <Link className="btn btn-primary" to={`/event/new?date=${date}`}>
          ＋ 予定を追加
        </Link>
        {workplaces.length > 0 && (
          <Link className="btn" to={`/shift/new?date=${date}`}>
            ＋ シフトを追加
          </Link>
        )}
      </div>
    </div>
  );
}

function ItemList({ items }: { items: DayItem[] }) {
  return (
    <ul className="item-list">
      {items.map((it) => (
        <li key={it.key}>
          <Link to={`/${it.kind}/${it.id}`} className={`item tone-${it.tone} ${it.hue ?? ''}`}>
            <span className="item-time">{it.label}</span>
            <span className="item-body">
              <span className="item-title">{it.title}</span>
              {it.sub && <span className="item-sub">{it.sub}</span>}
              {it.memo && <span className="item-memo">{it.memo}</span>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
