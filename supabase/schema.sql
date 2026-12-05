-- ふたりの予定 — Supabase スキーマ
-- Supabase ダッシュボードの SQL Editor でそのまま実行する。
-- 事前に Authentication > Providers > Email で「Allow new users to sign up」を OFF にし、
-- Authentication > Users から2人を招待しておくこと（README 参照）。

-- ---------------------------------------------------------------------------
-- profiles: 2人分のみ。ここに行があるユーザーだけがデータを読み書きできる。
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  color text not null check (color in ('coral', 'blue')),
  -- シフト取り込み・給料計算を使う人（未芽）なら true
  has_shifts boolean not null default false
);

-- 呼び出しユーザーがメンバー（profiles に存在）かどうか
create or replace function public.is_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid());
$$;

-- ---------------------------------------------------------------------------
-- events: owner_id が NULL なら「二人の予定」
-- start_time / end_time が NULL なら終日
-- end_date: 複数日の予定（旅行など）の最終日。NULL なら1日だけ
-- ---------------------------------------------------------------------------
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles (id) on delete cascade,
  title text not null,
  category text not null default 'その他' check (category in ('仕事', '学校', '二人', 'その他')),
  date date not null,
  end_date date check (end_date is null or end_date >= date),
  start_time time,
  end_time time,
  memo text,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists events_date_idx on public.events (date);

-- ---------------------------------------------------------------------------
-- workplaces: バイト先。時給が入っているので本人しか読めない（RLS）
-- break_rule: [{"atLeast": 分, "break": 分}, ...] 勤務時間が atLeast 分以上なら break 分の休憩
-- ---------------------------------------------------------------------------
create table if not exists public.workplaces (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  name text not null,
  keyword text not null,
  hourly_wage integer not null,
  late_night_rate numeric(4, 2) not null default 1.25,
  break_rule jsonb not null default '[]'::jsonb,
  -- 固定シフトの勤務先は時刻を省略して貼り付けられる（例: "5 ニコラシカ"）
  default_start time,
  default_end time,
  sort_order integer not null default 0
);

create unique index if not exists workplaces_user_keyword_idx on public.workplaces (user_id, keyword);

-- ---------------------------------------------------------------------------
-- shifts: end_time <= start_time なら日をまたぐ勤務（例 19:00〜24:00 は end=00:00）
-- 日時と勤務先名は2人で共有。給料は本人の画面で本人の時給から計算する
-- ---------------------------------------------------------------------------
create table if not exists public.shifts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  workplace_id uuid not null references public.workplaces (id) on delete restrict,
  date date not null,
  start_time time not null,
  end_time time not null,
  break_minutes integer not null default 0 check (break_minutes >= 0),
  workplace_name text not null default '',
  memo text,
  created_at timestamptz not null default now()
);
create index if not exists shifts_date_idx on public.shifts (date);

-- ---------------------------------------------------------------------------
-- RLS: 2人のメンバーは全データを共有して読める。書き込みもメンバーのみ。
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.events enable row level security;
alter table public.workplaces enable row level security;
alter table public.shifts enable row level security;

drop policy if exists "members read profiles" on public.profiles;
create policy "members read profiles" on public.profiles
  for select using (public.is_member());
drop policy if exists "update own profile" on public.profiles;
create policy "update own profile" on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "members all events" on public.events;
create policy "members all events" on public.events
  for all using (public.is_member()) with check (public.is_member());

drop policy if exists "own workplaces" on public.workplaces;
create policy "own workplaces" on public.workplaces
  for all using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_member());

drop policy if exists "members read shifts" on public.shifts;
create policy "members read shifts" on public.shifts
  for select using (public.is_member());
drop policy if exists "own shifts write" on public.shifts;
create policy "own shifts write" on public.shifts
  for all using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and public.is_member()
    -- 自分のバイト先にだけシフトを登録できる
    and exists (select 1 from public.workplaces w where w.id = workplace_id and w.user_id = auth.uid())
  );

-- ---------------------------------------------------------------------------
-- テーブル権限: 新しい Supabase プロジェクトでは SQL で作ったテーブルに
-- 自動で権限が付かないため明示する（ログインした人だけ。中身の制限は上の RLS）
-- ---------------------------------------------------------------------------
grant usage on schema public to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.workplaces to authenticated;
grant select, insert, update, delete on public.events to authenticated;
grant select, insert, update, delete on public.shifts to authenticated;
grant execute on function public.is_member() to authenticated;

-- ---------------------------------------------------------------------------
-- 2人を招待したあとに実行（メールアドレスを書き換える）
-- ---------------------------------------------------------------------------
-- insert into public.profiles (id, display_name, color, has_shifts)
--   select id, '未芽', 'coral', true from auth.users where email = 'mime@example.com';
-- insert into public.profiles (id, display_name, color, has_shifts)
--   select id, 'ゆうくん', 'blue', false from auth.users where email = 'yuu@example.com';
--
-- 未芽のバイト先（時給はあとでアプリの「設定」から変えられる）
-- insert into public.workplaces (user_id, name, keyword, hourly_wage, late_night_rate, break_rule, sort_order)
--   select p.id, v.name, v.keyword, v.wage, 1.25, v.rule::jsonb, v.ord
--   from public.profiles p,
--     (values ('バズストア', 'バズ', 1500, '[{"atLeast": 361, "break": 45}]', 1),
--             ('カラオケ', 'カラオケ', 1250, '[{"atLeast": 480, "break": 30}]', 2),
--             ('ニコラシカ', 'ニコラシカ', 1500, '[]', 3)) as v(name, keyword, wage, rule, ord)
--   where p.display_name = '未芽'
--   on conflict do nothing;
