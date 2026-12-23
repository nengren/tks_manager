-- ============================================================
-- 节日装饰设置（V2026.12.23-1）
-- tks_settings：通用设置表（key → value）。现在只用一项 festive_mode
--   'auto'（默认，按日期）/ 'xmas'（强制圣诞）/ 'newyear'（强制新年）/ 'off'（关闭）
-- 没运行这个也不会出错：工具会按「自动」处理，只是管理员保存设置会失败
-- 在 Supabase SQL Editor 整段运行一次（可以重复运行）
-- ============================================================
create table if not exists public.tks_settings (
  key        text primary key,
  value      jsonb,
  updated_at timestamptz not null default now()
);
insert into public.tks_settings(key, value) values ('festive_mode', '"auto"'::jsonb)
on conflict (key) do nothing;

alter table public.tks_settings enable row level security;
drop policy if exists tks_settings_all on public.tks_settings;
create policy tks_settings_all on public.tks_settings for all to anon, authenticated using (true) with check (true);
grant select, insert, update, delete on public.tks_settings to anon, authenticated;
