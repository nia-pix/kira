import { useApp } from '../lib/store';
import type { DayItem } from '../lib/items';

/** 人の色（左の線）と、その月に出てくるバイト先・学校の色（背景） */
export default function Legend({ items = [] }: { items?: DayItem[] }) {
  const { profiles } = useApp();
  const rank = (c: string) => (c === 'coral' ? 0 : 1);
  const sorted = [...profiles].sort((a, b) => rank(a.color) - rank(b.color));

  const kinds = new Map<string, string>();
  for (const it of items) {
    if (!it.hue) continue;
    const label = it.hue === 'hue-school' ? '学校' : it.title;
    if (!kinds.has(label)) kinds.set(label, it.hue);
  }
  const kindList = [...kinds.entries()].sort((a, b) => a[1].localeCompare(b[1]));

  return (
    <div className="legend-wrap">
      <div className="legend">
        {sorted.map((p) => (
          <span key={p.id} className="legend-item">
            <span className={`swatch tone-${p.color}`} />
            {p.display_name}
          </span>
        ))}
        <span className="legend-item">
          <span className="swatch tone-both" />
          二人
        </span>
      </div>
      {kindList.length > 0 && (
        <div className="legend legend-kinds">
          {kindList.map(([label, hue]) => (
            <span key={label} className="legend-item">
              <span className={`swatch-bg ${hue}`} />
              {label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
