import { useState, type FormEvent } from 'react';
import { api } from '../lib/api';

export default function LoginPage({ linkError }: { linkError?: string | null }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(linkError ?? null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await api.signIn(email.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const forgot = async () => {
    if (!email.trim()) {
      setError('メールアドレスを入れてから押してください');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.sendPasswordReset(email.trim());
      setNotice('パスワード再設定のメールを送りました。メールのリンクを開いてください。');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <div className="login-mark" aria-hidden>
        <span className="dot dot-coral" />
        <span className="dot dot-blue" />
      </div>
      <h1>ふたりの予定</h1>
      <form onSubmit={submit} className="form">
        <label className="field">
          <span>メールアドレス</span>
          <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label className="field">
          <span>パスワード</span>
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required={!api.demo}
          />
        </label>
        {error && <p className="error">{error}</p>}
        {notice && <p className="notice">{notice}</p>}
        <button className="btn btn-primary" disabled={busy}>
          {busy ? '…' : 'ログイン'}
        </button>
        {!api.demo && (
          <button type="button" className="link-btn" onClick={forgot} disabled={busy}>
            パスワードを忘れた・まだ決めていない
          </button>
        )}
        {api.demo && (
          <p className="muted small">
            デモモード：どんなメールでも未芽としてログイン（"b" や "yuu" を含むとゆうくん）
          </p>
        )}
      </form>
    </div>
  );
}
