import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { CalEvent, NewEvent, NewShift, Profile, Shift, Workplace } from './types';
import { shortTime } from './time';

export interface SessionUser {
  id: string;
  email: string | null;
}

export interface Api {
  readonly demo: boolean;
  getUser(): Promise<SessionUser | null>;
  onAuthChange(cb: (u: SessionUser | null) => void): () => void;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  listProfiles(): Promise<Profile[]>;
  listWorkplaces(): Promise<Workplace[]>;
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
  onAuthChange(cb: (u: SessionUser | null) => void) {
    const { data } = this.sb.auth.onAuthStateChange((_ev, session) => {
      const u = session?.user;
      cb(u ? { id: u.id, email: u.email ?? null } : null);
    });
    return () => data.subscription.unsubscribe();
  }
  async signIn(email: string, password: string) {
    const { error } = await this.sb.auth.signInWithPassword({ email, password });
    if (error) throw new Error('メールアドレスかパスワードが違います');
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
  async listEvents(from: string, to: string) {
    const rows = check(
      await this.sb.from('events').select('*').gte('date', from).lte('date', to).order('date').order('start_time', { nullsFirst: true }),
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
  { id: 'wp-buzz', name: 'バズストア', keyword: 'バズ', hourly_wage: 1500, late_night_rate: 1.25, break_rule: [{ atLeast: 361, break: 45 }], default_start: null, default_end: null, sort_order: 1 },
  { id: 'wp-kara', name: 'カラオケ', keyword: 'カラオケ', hourly_wage: 1250, late_night_rate: 1.25, break_rule: [{ atLeast: 480, break: 30 }], default_start: null, default_end: null, sort_order: 2 },
  { id: 'wp-niko', name: 'ニコラシカ', keyword: 'ニコラシカ', hourly_wage: 1500, late_night_rate: 1.25, break_rule: [], default_start: null, default_end: null, sort_order: 3 },
];

interface DemoState {
  userId: string | null;
  events: CalEvent[];
  shifts: Shift[];
}

const uid = () => Math.random().toString(36).slice(2, 10);

class DemoApi implements Api {
  readonly demo = true;
  private listeners = new Set<(u: SessionUser | null) => void>();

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
  onAuthChange(cb: (u: SessionUser | null) => void) {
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
    this.listeners.forEach((l) => l(this.user(s)));
  }
  async signOut() {
    const s = this.load();
    s.userId = null;
    this.save(s);
    this.listeners.forEach((l) => l(null));
  }
  async listProfiles() {
    return DEMO_PROFILES;
  }
  async listWorkplaces() {
    return DEMO_WORKPLACES;
  }
  async listEvents(from: string, to: string) {
    return this.load()
      .events.filter((e) => e.date >= from && e.date <= to)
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
  return new SupabaseApi(createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } }));
}

export const api = createApi();
