import { describe, expect, it } from 'vitest';
import { cleanAuthParams, parseAuthRedirect } from './authRedirect';

const base = 'https://kira.example.app';

describe('parseAuthRedirect', () => {
  it('returns null for a normal URL', () => {
    expect(parseAuthRedirect(`${base}/?m=2026-12`)).toBeNull();
    expect(parseAuthRedirect(`${base}/day/2026-12-02`)).toBeNull();
  });
  it('implicit invite / recovery / magiclink', () => {
    for (const type of ['invite', 'recovery', 'magiclink'] as const) {
      expect(parseAuthRedirect(`${base}/#access_token=AT&expires_in=3600&refresh_token=RT&token_type=bearer&type=${type}`)).toEqual({
        kind: 'tokens',
        accessToken: 'AT',
        refreshToken: 'RT',
        type,
      });
    }
  });
  it('PKCE code', () => {
    expect(parseAuthRedirect(`${base}/?code=abc`)).toEqual({ kind: 'code', code: 'abc', type: 'unknown' });
  });
  it('token_hash links', () => {
    expect(parseAuthRedirect(`${base}/auth/confirm?token_hash=th&type=invite`)).toEqual({ kind: 'otp', tokenHash: 'th', type: 'invite' });
  });
  it('errors in hash or query', () => {
    const r = parseAuthRedirect(`${base}/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired`);
    expect(r).toMatchObject({ kind: 'error', code: 'otp_expired' });
    expect(parseAuthRedirect(`${base}/?error=server_error&error_description=boom`)).toMatchObject({ kind: 'error' });
  });
});

describe('cleanAuthParams', () => {
  it('strips tokens and auth paths but keeps other params', () => {
    expect(cleanAuthParams(`${base}/#access_token=AT&refresh_token=RT&type=invite`)).toBe('/');
    expect(cleanAuthParams(`${base}/auth/confirm?token_hash=th&type=invite`)).toBe('/');
    expect(cleanAuthParams(`${base}/?code=abc&m=2026-12`)).toBe('/?m=2026-12');
  });
});
