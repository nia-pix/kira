import { Link } from 'react-router-dom';
import { useApp } from '../lib/store';
import { yen } from '../lib/time';
import type { BreakRule } from '../lib/types';

export function breakRuleText(rules: BreakRule[]): string {
  if (!rules.length) return '休憩なし';
  return rules
    .map((r) => {
      const h = Math.floor(r.atLeast / 60);
      const m = r.atLeast % 60;
      // 361分 = 「6時間を超えたら」
      const when = m === 1 ? `${h}時間を超えたら` : m === 0 ? `${h}時間以上で` : `${h}時間${m}分以上で`;
      return `${when}${r.break}分休憩`;
    })
    .join('・');
}

export default function SettingsPage() {
  const { me, workplaces, signOut } = useApp();

  return (
    <div className="page">
      <header className="form-head">
        <h1>設定</h1>
      </header>

      <section className="settings-section">
        <h2>バイト先と時給</h2>
        <ul className="item-list">
          {workplaces.map((w) => (
            <li key={w.id}>
              <Link to={`/workplace/${w.id}`} className="item tone-coral wp-item">
                <span className="item-body">
                  <span className="item-title">{w.name}</span>
                  <span className="item-sub">
                    キーワード「{w.keyword}」・{breakRuleText(w.break_rule)}
                    {w.default_start && w.default_end && `・固定 ${w.default_start.slice(0, 5)}〜${w.default_end.slice(0, 5)}`}
                  </span>
                </span>
                <span className="wp-wage">
                  {yen(w.hourly_wage)}
                  <span className="item-sub">深夜 ×{w.late_night_rate}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <Link to="/workplace/new" className="btn" style={{ width: '100%', marginTop: 8 }}>
          ＋ バイト先を追加
        </Link>
        <p className="muted small">時給を変えると、登録済みのシフトの給料見込みもすぐ計算し直されます。</p>
      </section>

      <section className="settings-section">
        <h2>アカウント</h2>
        <p className="small">
          <span className={`dot dot-${me.color}`} /> {me.display_name}
        </p>
        <button
          className="btn btn-danger"
          style={{ width: '100%' }}
          onClick={() => {
            if (confirm('ログアウトしますか？')) void signOut();
          }}
        >
          ログアウト
        </button>
      </section>
    </div>
  );
}
