import { useEffect, useMemo, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { api, type SessionUser } from './lib/api';
import { AppContext, type AppData } from './lib/store';
import type { Profile, Workplace } from './lib/types';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';
import MonthPage from './pages/MonthPage';
import DayPage from './pages/DayPage';
import EventFormPage from './pages/EventFormPage';
import ShiftFormPage from './pages/ShiftFormPage';
import ImportPage from './pages/ImportPage';

type State =
  | { status: 'loading' }
  | { status: 'signedOut' }
  | { status: 'notMember'; user: SessionUser }
  | { status: 'error'; message: string }
  | { status: 'ready'; profiles: Profile[]; workplaces: Workplace[]; me: Profile };

export default function App() {
  const [user, setUser] = useState<SessionUser | null | undefined>(undefined);
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    api.getUser().then(setUser);
    return api.onAuthChange(setUser);
  }, []);

  // undefined（確認中）/ null（未ログイン）/ ユーザーID を区別して再読み込みする
  const userKey = user === undefined ? '?' : (user?.id ?? '-');
  useEffect(() => {
    if (user === undefined) return;
    if (user === null) {
      setState({ status: 'signedOut' });
      return;
    }
    let cancelled = false;
    setState({ status: 'loading' });
    Promise.all([api.listProfiles(), api.listWorkplaces()])
      .then(([profiles, workplaces]) => {
        if (cancelled) return;
        const me = profiles.find((p) => p.id === user.id);
        if (!me) setState({ status: 'notMember', user });
        else setState({ status: 'ready', profiles, workplaces, me });
      })
      .catch((e) => !cancelled && setState({ status: 'error', message: String(e?.message ?? e) }));
    return () => {
      cancelled = true;
    };
  }, [userKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const ctx = useMemo<AppData | null>(() => {
    if (state.status !== 'ready') return null;
    return {
      me: state.me,
      partner: state.profiles.find((p) => p.id !== state.me.id) ?? null,
      profiles: state.profiles,
      workplaces: state.workplaces,
      signOut: () => api.signOut(),
    };
  }, [state]);

  if (state.status === 'loading') return <div className="center-screen muted">読み込み中…</div>;
  if (state.status === 'signedOut') return <LoginPage />;
  if (state.status === 'error')
    return (
      <div className="center-screen">
        <p>読み込みに失敗しました</p>
        <p className="muted small">{state.message}</p>
        <button className="btn" onClick={() => location.reload()}>再読み込み</button>
      </div>
    );
  if (state.status === 'notMember')
    return (
      <div className="center-screen">
        <p>このアカウントはまだ登録されていません。</p>
        <p className="muted small">{state.user.email}</p>
        <button className="btn" onClick={() => api.signOut()}>ログアウト</button>
      </div>
    );

  return (
    <AppContext.Provider value={ctx}>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<MonthPage />} />
          <Route path="/day/:date" element={<DayPage />} />
          <Route path="/event/new" element={<EventFormPage />} />
          <Route path="/event/:id" element={<EventFormPage />} />
          <Route path="/shift/new" element={<ShiftFormPage />} />
          <Route path="/shift/:id" element={<ShiftFormPage />} />
          <Route path="/import" element={<ImportPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </AppContext.Provider>
  );
}
