-- 1) 删除聊天：消息表 + 已读记录表 + 实时推送
do $$
begin
  if exists (select 1 from pg_publication_tables
             where pubname='supabase_realtime' and schemaname='public' and tablename='tks_messages') then
    alter publication supabase_realtime drop table public.tks_messages;
  end if;
end $$;
drop table if exists public.tks_read_status cascade;
drop table if exists public.tks_messages cascade;

-- 2) 待办未读红点：每个人"看到哪个时间点"
create table if not exists public.tks_todo_seen (
  user_id uuid primary key,
  seen_at timestamptz not null default now()
);
alter table public.tks_todo_seen enable row level security;
drop policy if exists tks_todo_seen_app_access on public.tks_todo_seen;
create policy tks_todo_seen_app_access on public.tks_todo_seen
  for all to anon, authenticated using (true) with check (true);
grant select, insert, update, delete on public.tks_todo_seen to anon, authenticated;

-- 3) 待办退回时间（用来提醒做事的人"被退回了"）
alter table public.tks_todos add column if not exists rejected_at timestamptz;

-- 检查：下面应返回 0 行（聊天表已删除）
select table_name from information_schema.tables
where table_schema='public' and table_name in ('tks_messages','tks_read_status');
