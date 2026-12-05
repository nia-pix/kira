-- 給料を本人だけにする ＋ 複数日の予定（2026-12）
-- すでに schema.sql（と 002）を実行済みのプロジェクトで、SQL Editor で1回実行する。
-- 何度実行しても大丈夫なように書いてある。

-- ---------------------------------------------------------------------------
-- 1. 複数日の予定: end_date（NULL = 1日だけ）
-- ---------------------------------------------------------------------------
alter table public.events add column if not exists end_date date;
alter table public.events drop constraint if exists events_end_date_check;
alter table public.events add constraint events_end_date_check check (end_date is null or end_date >= date);

-- ---------------------------------------------------------------------------
-- 2. バイト先（時給）を人ごとにして、本人しか読めないようにする
-- ---------------------------------------------------------------------------
alter table public.workplaces
  add column if not exists user_id uuid references public.profiles (id) on delete cascade default auth.uid();

-- 今あるバイト先は未芽（シフトありの人）のものにする
update public.workplaces
set user_id = (select id from public.profiles order by has_shifts desc, (color = 'coral') desc limit 1)
where user_id is null;
alter table public.workplaces alter column user_id set not null;

-- キーワードは人ごとにユニーク（ゆうくんも「カフェ」を持てる）
alter table public.workplaces drop constraint if exists workplaces_keyword_key;
create unique index if not exists workplaces_user_keyword_idx on public.workplaces (user_id, keyword);

drop policy if exists "members read workplaces" on public.workplaces;
drop policy if exists "members update workplaces" on public.workplaces;
drop policy if exists "members insert workplaces" on public.workplaces;
drop policy if exists "members delete workplaces" on public.workplaces;
drop policy if exists "own workplaces" on public.workplaces;
create policy "own workplaces" on public.workplaces
  for all using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_member());
grant select, insert, update, delete on public.workplaces to authenticated;

-- ---------------------------------------------------------------------------
-- 3. シフト: 相手に見せる勤務先名を持たせ、見込み給与の列はなくす
--    （給料は本人の画面で、本人の時給から毎回計算する）
-- ---------------------------------------------------------------------------
alter table public.shifts add column if not exists workplace_name text not null default '';
update public.shifts s
set workplace_name = w.name
from public.workplaces w
where w.id = s.workplace_id and s.workplace_name = '';
alter table public.shifts drop column if exists estimated_pay;

-- 自分のバイト先にだけシフトを登録できる
drop policy if exists "own shifts write" on public.shifts;
create policy "own shifts write" on public.shifts
  for all using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and public.is_member()
    and exists (select 1 from public.workplaces w where w.id = workplace_id and w.user_id = auth.uid())
  );
