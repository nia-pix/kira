-- バイト先をアプリから追加・削除できるようにする（2026-12）
-- すでに schema.sql を実行済みのプロジェクトで、これを SQL Editor で1回実行する

drop policy if exists "members insert workplaces" on public.workplaces;
create policy "members insert workplaces" on public.workplaces
  for insert with check (public.is_member());

drop policy if exists "members delete workplaces" on public.workplaces;
create policy "members delete workplaces" on public.workplaces
  for delete using (public.is_member());

grant insert, delete on public.workplaces to authenticated;
