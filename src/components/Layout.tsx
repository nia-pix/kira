import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useApp } from '../lib/store';
import { api } from '../lib/api';
import { todayISO } from '../lib/time';

export default function Layout() {
  const { me, signOut } = useApp();
  const loc = useLocation();
  const dayMatch = loc.pathname.match(/^\/day\/(\d{4}-\d{2}-\d{2})/);
  const newDate = dayMatch?.[1] ?? todayISO();

  return (
    <div className="app">
      {api.demo && <div className="demo-banner">デモモード（データはこの端末だけに保存）</div>}
      <main className="main">
        <Outlet />
      </main>
      <nav className="tabbar">
        <NavLink to="/" end className="tab">
          <span className="tab-icon" aria-hidden>▦</span>
          カレンダー
        </NavLink>
        <NavLink to={`/event/new?date=${newDate}`} className="tab">
          <span className="tab-icon" aria-hidden>＋</span>
          予定を追加
        </NavLink>
        {me.has_shifts && (
          <NavLink to="/import" className="tab">
            <span className="tab-icon" aria-hidden>⇣</span>
            シフト取込
          </NavLink>
        )}
        <button
          className="tab"
          onClick={() => {
            if (confirm('ログアウトしますか？')) void signOut();
          }}
        >
          <span className={`tab-icon dot dot-${me.color}`} aria-hidden />
          {me.display_name}
        </button>
      </nav>
    </div>
  );
}
