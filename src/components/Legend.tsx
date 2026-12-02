import { useApp } from '../lib/store';

export default function Legend() {
  const { profiles } = useApp();
  const rank = (c: string) => (c === 'coral' ? 0 : 1);
  const sorted = [...profiles].sort((a, b) => rank(a.color) - rank(b.color));
  return (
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
  );
}
