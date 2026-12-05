import { useState, type FormEvent } from 'react';
import { api } from '../lib/api';

const MIN_LENGTH = 8;

export default function SetPasswordPage({
  reason,
  email,
  onDone,
}: {
  reason: 'invite' | 'recovery';
  email: string | null;
  onDone: () => void;
}) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < MIN_LENGTH) {
      setError(`${MIN_LENGTH}文字以上にしてください`);
      return;
    }
    if (password !== confirm) {
      setError('2回入力したパスワードが違います');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.updatePassword(password);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <div className="login-mark" aria-hidden>
        <span className="dot dot-coral" />
        <span className="dot dot-blue" />
      </div>
      <h1>{reason === 'invite' ? 'パスワードを決めてください' : '新しいパスワード'}</h1>
      <form onSubmit={submit} className="form">
        {email && <p className="muted small center">{email}</p>}
        {/* パスワードマネージャーがメールと紐づけて保存できるように */}
        <input type="email" autoComplete="username" value={email ?? ''} readOnly hidden />
        <label className="field">
          <span>パスワード（{MIN_LENGTH}文字以上）</span>
          <input
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoFocus
          />
        </label>
        <label className="field">
          <span>もう一度</span>
          <input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="btn btn-primary" disabled={busy}>
          {busy ? '設定中…' : '設定してはじめる'}
        </button>
        <p className="muted small center">次からはこのメールアドレスとパスワードでログインできます</p>
      </form>
    </div>
  );
}
