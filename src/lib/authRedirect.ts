/**
 * Supabase の認証メール（招待・マジックリンク・パスワード再設定）から戻ってきた URL を解析する。
 *
 * 対応する形:
 *   implicit:  /#access_token=...&refresh_token=...&type=invite
 *   PKCE:      /?code=...
 *   token_hash /auth/confirm?token_hash=...&type=invite （メールテンプレートをカスタムした場合）
 *   エラー:     /#error=access_denied&error_code=otp_expired&error_description=...
 */

export type AuthLinkType = 'invite' | 'recovery' | 'magiclink' | 'signup' | 'email_change' | 'email' | 'unknown';

export type AuthRedirect =
  | { kind: 'tokens'; accessToken: string; refreshToken: string; type: AuthLinkType }
  | { kind: 'code'; code: string; type: AuthLinkType }
  | { kind: 'otp'; tokenHash: string; type: Exclude<AuthLinkType, 'unknown'> }
  | { kind: 'error'; code: string | null; message: string };

const KNOWN: AuthLinkType[] = ['invite', 'recovery', 'magiclink', 'signup', 'email_change', 'email'];

function toType(v: string | null): AuthLinkType {
  return v && (KNOWN as string[]).includes(v) ? (v as AuthLinkType) : 'unknown';
}

function errorMessage(code: string | null, description: string | null): string {
  if (code === 'otp_expired') return 'リンクの有効期限が切れているか、すでに使われています。もう一度メールを送ってもらってください。';
  if (description) return `ログインできませんでした（${description.replace(/\+/g, ' ')}）`;
  return 'ログインできませんでした。もう一度メールのリンクを開いてください。';
}

export function parseAuthRedirect(href: string): AuthRedirect | null {
  const url = new URL(href);
  const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
  const query = url.searchParams;
  const get = (k: string) => hash.get(k) ?? query.get(k);

  if (get('error') || get('error_code') || get('error_description')) {
    return { kind: 'error', code: get('error_code'), message: errorMessage(get('error_code'), get('error_description')) };
  }

  const accessToken = hash.get('access_token');
  const refreshToken = hash.get('refresh_token');
  if (accessToken && refreshToken) {
    return { kind: 'tokens', accessToken, refreshToken, type: toType(hash.get('type')) };
  }

  const tokenHash = query.get('token_hash');
  const type = toType(query.get('type'));
  if (tokenHash && type !== 'unknown') return { kind: 'otp', tokenHash, type };

  const code = query.get('code');
  if (code) return { kind: 'code', code, type };

  return null;
}

/** 認証パラメータを URL から消す（トークンを履歴やスクショに残さない） */
export function cleanAuthParams(href: string): string {
  const url = new URL(href);
  for (const k of ['code', 'token_hash', 'type', 'error', 'error_code', 'error_description']) url.searchParams.delete(k);
  url.hash = '';
  // /auth/confirm などの受け口パスはトップに戻す
  if (url.pathname.startsWith('/auth/')) url.pathname = '/';
  return url.pathname + url.search;
}

/** パスワード設定が必要な入り方か */
export function needsPassword(type: AuthLinkType): boolean {
  return type === 'invite' || type === 'recovery';
}
