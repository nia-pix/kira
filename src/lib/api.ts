import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { CalEvent, NewEvent, NewShift, NewWorkplace, Profile, Shift, Workplace } from './types';
import { shortTime } from './time';
import { cleanAuthParams, parseAuthRedirect, type AuthLinkType } from './authRedirect';

/** 起動時の URL。supabase-js や router が書き換える前に控えておく */
const initialHref = typeof window !== 'undefined' ? window.location.href : 'http://localhost/';

export type AuthRedirectResult =
  | { ok: true; type: AuthLinkType; cleanedPath: string }
  | { ok: false; error: string; cleanedPath: string };

export interface SessionUser {
  id: string;
  email: string | null;
}

export interface Api {
  readonly demo: boolean;
  getUser(): Promise<SessionUser | null>;
  onAuthChange(cb: (u: SessionUser | null, event: string) => void): () => void;
  /** 招待・マジックリンク・再設定メールのリンクから来ていればセッションを確立する（来ていなければ null） */
  handleAuthRedirect(): Promise<AuthRedirectResult | null>;
  signIn(email: string, password: string): Promise<void>;
  updatePassword(password: string): Promise<void>;
  sendPasswordReset(email: string): Promise<void>;
  signOut(): Promise<void>;
  listProfiles(): Promise<Profile[]>;
  listWorkplaces(): Promise<Workplace[]>;
  saveWorkplace(w: NewWorkplace): Promise<void>;
  deleteWorkplace(id: string): Promise<void>;
  listEvents(from: string, to: string): Promise<CalEvent[]>;
  getEvent(id: string): Promise<CalEvent | null>;
  getShift(id: string): Promise<Shift | null>;
  saveEvent(e: NewEvent): Promise<void>;
  deleteEvent(id: string): Promise<void>;
  listShifts(from: string, to: string): Promise<Shift[]>;
  saveShift(s: NewShift): Promise<void>;
  deleteShift(id: string): Promise<void>;
  /** 取り込み: 必要なら期間内の自分のシフトを消してから一括登録 */
  importBatch(args: {
    shifts: NewShift[];
    events: NewEvent[];
    replaceShiftsOf?: { userId: string; from: string; to: string };
  }): Promise<void>;
}

const normEvent = (e: CalEvent): CalEvent => ({
  ...e,
  start_time: shortTime(e.start_time),
  end_time: shortTime(e.end_time),
});
const normShift = (s: Shift): Shift => ({
  ...s,
  start_time: shortTime(s.start_time)!,
  end_time: shortTime(s.end_time)!,
});

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

class SupabaseApi implements Api {
  readonly demo = false;
  constructor(private sb: SupabaseClient) {}

  async getUser() {
    const { data } = await this.sb.auth.getSession();
    const u = data.session?.user;
    return u ? { id: u.id, email: u.email ?? null } : null;
  }
  onAuthChange(cb: (u: SessionUser | null, event: string) => void) {
    const { data } = this.sb.auth.onAuthStateChange((event, session) => {
      const u = session?.user;
      cb(u ? { id: u.id, email: u.email ?? null } : null, event);
    });
    return () => data.subscription.unsubscribe();
  }
  private redirectPromise: Promise<AuthRedirectResult | null> | null = null;
  handleAuthRedirect() {
    // StrictMode で effect が2回走ってもトークンを2回使わないよう1回だけ実行
    this.redirectPromise ??= this.consumeRedirect();
    return this.redirectPromise;
  }
  private async consumeRedirect(): Promise<AuthRedirectResult | null> {
    const r = parseAuthRedirect(initialHref);
    if (!r) return null;
    const cleanedPath = cleanAuthParams(initialHref);
    window.history.replaceState(window.history.state, '', cleanedPath);
    if (r.kind === 'error') return { ok: false, error: r.message, cleanedPath };
    let error: { message: string; code?: string } | null = null;
    if (r.kind === 'tokens') {
      ({ error } = await this.sb.auth.setSession({ access_token: r.accessToken, refresh_token: r.refreshToken }));
    } else if (r.kind === 'otp') {
      ({ error } = await this.sb.auth.verifyOtp({ token_hash: r.tokenHash, type: r.type }));
    } else {
      ({ error } = await this.sb.auth.exchangeCodeForSession(r.code));
    }
    if (error) {
      const expired = error.code === 'otp_expired' || /expired|invalid/i.test(error.message);
      return {
        ok: false,
        cleanedPath,
        error: expired
          ? 'リンクの有効期限が切れているか、すでに使われています。もう一度メールを送ってもらってください。'
          : `ログインできませんでした（${error.message}）`,
      };
    }
    return { ok: true, type: r.type, cleanedPath };
  }
  async signIn(email: string, password: string) {
    const { error } = await this.sb.auth.signInWithPassword({ email, password });
    if (error) throw new Error('メールアドレスかパスワードが違います');
  }
  async updatePassword(password: string) {
    const { error } = await this.sb.auth.updateUser({ password });
    if (!error) return;
    if (error.code === 'weak_password') throw new Error('パスワードが弱すぎます。もっと長く、英数字を混ぜてください。');
    if (error.code === 'same_password') throw new Error('今と同じパスワードです。別のパスワードにしてください。');
    throw new Error(`パスワードを設定できませんでした（${error.message}）`);
  }
  async sendPasswordReset(email: string) {
    const { error } = await this.sb.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
    if (!error) return;
    // Supabase 標準のメール送信は1時間あたりの通数がとても少ない
    if (error.code === 'over_email_send_rate_limit' || /rate limit/i.test(error.message))
      throw new Error('メールの送りすぎで一時的に止められています。1時間ほど待ってから、1回だけ押してください。');
    if (error.status === 429)
      throw new Error('続けて押しすぎました。1分ほど待ってからもう一度押してください。');
    throw new Error(`メールを送れませんでした（${error.message}）`);
  }
  async signOut() {
    await this.sb.auth.signOut();
  }
  async listProfiles() {
    return check(await this.sb.from('profiles').select('*')) as Profile[];
  }
  async listWorkplaces() {
    const rows = check(await this.sb.from('workplaces').select('*').order('sort_order')) as Workplace[];
    return rows.map((w) => ({ ...w, late_night_rate: Number(w.late_night_rate) }));
  }
  async saveWorkplace(w: NewWorkplace) {
    const { id, ...rest } = w;
    const res = id ? await this.sb.from('workplaces').update(rest).eq('id', id) : await this.sb.from('workplaces').insert(rest);
    if (res.error?.code === '23505') throw new Error('同じキーワードのバイト先がもうあります');
    check(res);
    // 名前を変えたら、相手のカレンダーに出る名前（shifts.workplace_name）も合わせる
    if (id) check(await this.sb.from('shifts').update({ workplace_name: rest.name }).eq('workplace_id', id));
  }
  async deleteWorkplace(id: string) {
    const res = await this.sb.from('workplaces').delete().eq('id', id);
    if (res.error?.code === '23503') throw new Error('このバイト先のシフトが登録されているので削除できません');
    check(res);
  }
  async listEvents(from: string, to: string) {
    const rows = check(
      await this.sb
        .from('events')
        .select('*')
        // 期間と重なる予定（複数日の予定は初日が期間より前でも拾う）
        .lte('date', to)
        .or(`date.gte.${from},end_date.gte.${from}`)
        .order('date')
        .order('start_time', { nullsFirst: true }),
    ) as CalEvent[];
    return rows.map(normEvent);
  }
  async getEvent(id: string) {
    const row = check(await this.sb.from('events').select('*').eq('id', id).maybeSingle()) as CalEvent | null;
    return row ? normEvent(row) : null;
  }
  async getShift(id: string) {
    const row = check(await this.sb.from('shifts').select('*').eq('id', id).maybeSingle()) as Shift | null;
    return row ? normShift(row) : null;
  }
  async saveEvent(e: NewEvent) {
    const { id, ...rest } = e;
    if (id) check(await this.sb.from('events').update(rest).eq('id', id));
    else check(await this.sb.from('events').insert(rest));
  }
  async deleteEvent(id: string) {
    check(await this.sb.from('events').delete().eq('id', id));
  }
  async listShifts(from: string, to: string) {
    const rows = check(
      await this.sb.from('shifts').select('*').gte('date', from).lte('date', to).order('date').order('start_time'),
    ) as Shift[];
    return rows.map(normShift);
  }
  async saveShift(s: NewShift) {
    const { id, ...rest } = s;
    if (id) check(await this.sb.from('shifts').update(rest).eq('id', id));
    else check(await this.sb.from('shifts').insert(rest));
  }
  async deleteShift(id: string) {
    check(await this.sb.from('shifts').delete().eq('id', id));
  }
  async importBatch({ shifts, events, replaceShiftsOf }: Parameters<Api['importBatch']>[0]) {
    if (replaceShiftsOf) {
      check(
        await this.sb
          .from('shifts')
          .delete()
          .eq('user_id', replaceShiftsOf.userId)
          .gte('date', replaceShiftsOf.from)
          .lte('date', replaceShiftsOf.to),
      );
    }
    if (shifts.length) check(await this.sb.from('shifts').insert(shifts));
    if (events.length) check(await this.sb.from('events').insert(events));
  }
}

// ---------------------------------------------------------------------------
// デモ: Supabase なしでブラウザの localStorage だけで動く
// ---------------------------------------------------------------------------
const DEMO_KEY = 'kira-demo-v1';
const DEMO_PROFILES: Profile[] = [
  { id: 'demo-a', display_name: '未芽', color: 'coral', has_shifts: true },
  { id: 'demo-b', display_name: 'ゆうくん', color: 'blue', has_shifts: false },
];
const DEMO_WORKPLACES: Workplace[] = [
  { id: 'wp-buzz', user_id: 'demo-a', name: 'バズストア', keyword: 'バズ', hourly_wage: 1500, late_night_rate: 1.25, break_rule: [{ atLeast: 361, break: 45 }], default_start: null, default_end: null, sort_order: 1 },
  { id: 'wp-kara', user_id: 'demo-a', name: 'カラオケ', keyword: 'カラオケ', hourly_wage: 1250, late_night_rate: 1.25, break_rule: [{ atLeast: 480, break: 30 }], default_start: null, default_end: null, sort_order: 2 },
  { id: 'wp-niko', user_id: 'demo-a', name: 'ニコラシカ', keyword: 'ニコラシカ', hourly_wage: 1500, late_night_rate: 1.25, break_rule: [], default_start: null, default_end: null, sort_order: 3 },
];

interface DemoState {
  userId: string | null;
  workplaces?: Workplace[];
  events: CalEvent[];
  shifts: Shift[];
}

const uid = () => Math.random().toString(36).slice(2, 10);

class DemoApi implements Api {
  readonly demo = true;
  private listeners = new Set<(u: SessionUser | null, event: string) => void>();

  private load(): DemoState {
    try {
      const raw = localStorage.getItem(DEMO_KEY);
      if (raw) return JSON.parse(raw) as DemoState;
    } catch {
      /* ignore */
    }
    return { userId: null, events: [], shifts: [] };
  }
  private save(s: DemoState) {
    try {
      localStorage.setItem(DEMO_KEY, JSON.stringify(s));
    } catch {
      /* ignore */
    }
  }
  private user(s: DemoState): SessionUser | null {
    return s.userId ? { id: s.userId, email: null } : null;
  }

  async getUser() {
    return this.user(this.load());
  }
  onAuthChange(cb: (u: SessionUser | null, event: string) => void) {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }
  async signIn(email: string) {
    const s = this.load();
    // デモでは "b" を含むメールならゆうくん、それ以外は未芽としてログイン
    s.userId = /(^|[^a-z])b|yuu/i.test(email) ? 'demo-b' : 'demo-a';
    this.save(s);
    this.listeners.forEach((l) => l(this.user(s), 'SIGNED_IN'));
  }
  async handleAuthRedirect() {
    return null;
  }
  async updatePassword() {}
  async sendPasswordReset() {}
  async signOut() {
    const s = this.load();
    s.userId = null;
    this.save(s);
    this.listeners.forEach((l) => l(null, 'SIGNED_OUT'));
  }
  async listProfiles() {
    return DEMO_PROFILES;
  }
  async listWorkplaces() {
    // 本番の RLS と同じく、自分のバイト先だけ
    const s = this.load();
    return (s.workplaces ?? DEMO_WORKPLACES).filter((w) => w.user_id === s.userId).sort((a, b) => a.sort_order - b.sort_order);
  }
  async saveWorkplace(w: NewWorkplace) {
    const s = this.load();
    const list = s.workplaces ?? [...DEMO_WORKPLACES];
    const me = s.userId ?? '';
    if (list.some((x) => x.user_id === me && x.keyword === w.keyword && x.id !== w.id)) throw new Error('同じキーワードのバイト先がもうあります');
    s.workplaces = w.id ? list.map((x) => (x.id === w.id ? ({ ...x, ...w } as Workplace) : x)) : [...list, { ...w, id: uid(), user_id: me }];
    if (w.id) s.shifts = s.shifts.map((x) => (x.workplace_id === w.id ? { ...x, workplace_name: w.name } : x));
    this.save(s);
  }
  async deleteWorkplace(id: string) {
    const s = this.load();
    if (s.shifts.some((x) => x.workplace_id === id)) throw new Error('このバイト先のシフトが登録されているので削除できません');
    s.workplaces = (s.workplaces ?? DEMO_WORKPLACES).filter((x) => x.id !== id);
    this.save(s);
  }
  async listEvents(from: string, to: string) {
    return this.load()
      .events.filter((e) => e.date <= to && (e.end_date ?? e.date) >= from)
      .sort((a, b) => (a.date + (a.start_time ?? '')).localeCompare(b.date + (b.start_time ?? '')));
  }
  async getEvent(id: string) {
    return this.load().events.find((e) => e.id === id) ?? null;
  }
  async getShift(id: string) {
    return this.load().shifts.find((x) => x.id === id) ?? null;
  }
  async saveEvent(e: NewEvent) {
    const s = this.load();
    if (e.id) s.events = s.events.map((x) => (x.id === e.id ? ({ ...x, ...e } as CalEvent) : x));
    else s.events.push({ ...e, id: uid(), created_by: s.userId });
    this.save(s);
  }
  async deleteEvent(id: string) {
    const s = this.load();
    s.events = s.events.filter((e) => e.id !== id);
    this.save(s);
  }
  async listShifts(from: string, to: string) {
    return this.load()
      .shifts.filter((x) => x.date >= from && x.date <= to)
      .sort((a, b) => (a.date + a.start_time).localeCompare(b.date + b.start_time));
  }
  async saveShift(sh: NewShift) {
    const s = this.load();
    if (sh.id) s.shifts = s.shifts.map((x) => (x.id === sh.id ? ({ ...x, ...sh } as Shift) : x));
    else s.shifts.push({ ...sh, id: uid() });
    this.save(s);
  }
  async deleteShift(id: string) {
    const s = this.load();
    s.shifts = s.shifts.filter((x) => x.id !== id);
    this.save(s);
  }
  async importBatch({ shifts, events, replaceShiftsOf }: Parameters<Api['importBatch']>[0]) {
    const s = this.load();
    if (replaceShiftsOf) {
      const r = replaceShiftsOf;
      s.shifts = s.shifts.filter((x) => !(x.user_id === r.userId && x.date >= r.from && x.date <= r.to));
    }
    s.shifts.push(...shifts.map((x) => ({ ...x, id: uid() })));
    s.events.push(...events.map((x) => ({ ...x, id: uid(), created_by: s.userId })));
    this.save(s);
  }
}

function createApi(): Api {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (import.meta.env.VITE_DEMO === '1' || !url || !key) return new DemoApi();
  return new SupabaseApi(
    createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        // URL のトークンは handleAuthRedirect で自前で処理する（invite / recovery を見分けるため）
        detectSessionInUrl: false,
      },
    }),
  );
}

export const api = createApi();
