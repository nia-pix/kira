import { useMemo } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/store';
import { useRangeData } from '../lib/useRangeData';
import { buildItems, type DayItem } from '../lib/items';
import { addMonths, calendarGrid, monthRange, parseMonthKey, toISODate, todayISO, WEEKDAYS } from '../lib/time';
import PaySummary from '../components/PaySummary';
import Legend from '../components/Legend';

const MAX_CHIPS = 3;

export default function MonthPage() {
  const { profiles, workplaces } = useApp();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { year, month } = parseMonthKey(params.get('m'));
  const grid = useMemo(() => calendarGrid(year, month), [year, month]);
  const from = toISODate(grid[0]);
  const to = toISODate(grid[grid.length - 1]);
  const { events, shifts, error } = useRangeData(from, to);
  const byDate = useMemo(() => buildItems(events, shifts, profiles, workplaces), [events, shifts, profiles, workplaces]);
  const range = monthRange(year, month);
  const monthShifts = shifts.filter((s) => s.date >= range.from && s.date <= range.to);
  const today = todayISO();

  const go = (delta: number) => {
    const m = addMonths(year, month, delta);
    setParams({ m: `${m.year}-${String(m.month).padStart(2, '0')}` }, { replace: true });
  };

  return (
    <div className="page">
      <header className="month-head">
        <button className="icon-btn" onClick={() => go(-1)} aria-label="前の月">‹</button>
        <h1>
          {year}年 {month}月
        </h1>
        <button className="icon-btn" onClick={() => go(1)} aria-label="次の月">›</button>
        <button className="btn btn-small today-btn" onClick={() => setParams({}, { replace: true })}>
          今日
        </button>
      </header>
      <Legend items={[...byDate.entries()].filter(([d]) => d >= range.from && d <= range.to).flatMap(([, v]) => v)} />
      {error && <p className="error">{error}</p>}

      <div className="cal">
        {WEEKDAYS.map((w, i) => (
          <div key={w} className={`cal-wd ${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}`}>
            {w}
          </div>
        ))}
        {grid.map((d) => {
          const iso = toISODate(d);
          const items = byDate.get(iso) ?? [];
          const outside = d.getMonth() + 1 !== month;
          const tones = new Set(items.map((i) => i.tone));
          const overlap = tones.has('both') || (tones.has('coral') && tones.has('blue'));
          return (
            <button
              key={iso}
              className={`cal-day ${outside ? 'outside' : ''} ${iso === today ? 'today' : ''} ${overlap ? 'overlap' : ''}`}
              onClick={() => navigate(`/day/${iso}`)}
            >
              <span className={`cal-num ${d.getDay() === 0 ? 'sun' : d.getDay() === 6 ? 'sat' : ''}`}>{d.getDate()}</span>
              <span className="cal-chips">
                {items.slice(0, MAX_CHIPS).map((it) => (
                  <Chip key={it.key} item={it} />
                ))}
                {items.length > MAX_CHIPS && <span className="cal-more">+{items.length - MAX_CHIPS}</span>}
              </span>
            </button>
          );
        })}
      </div>

      <PaySummary shifts={monthShifts} month={month} />
      <p className="center">
        <Link to={`/day/${today}`} className="muted small">
          今日の予定を見る
        </Link>
      </p>
    </div>
  );
}

function Chip({ item }: { item: DayItem }) {
  const time = item.start ? item.start.replace(/^0/, '') : '';
  return (
    <span className={`chip tone-${item.tone} ${item.hue ?? ''}`}>
      {item.continued && <span className="chip-time">→</span>}
      {/* 名前が切れないよう名前を先に、時刻は後ろに小さく */}
      {item.title}
      {time && <span className="chip-time after">{time}</span>}
    </span>
  );
}
