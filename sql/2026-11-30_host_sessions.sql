-- 主播周表现：保存每一场直播的明细 + 每周汇总多存曝光和观看总时长（用来算漏斗）
alter table public.tks_host_weeks add column if not exists impressions numeric not null default 0;  -- 直播间曝光
alter table public.tks_host_weeks add column if not exists view_sec    numeric not null default 0;  -- 平均停留×观看次数（算整周平均停留）

create table if not exists public.tks_host_sessions (
  id           uuid primary key default gen_random_uuid(),
  room_id      uuid not null references public.tks_host_rooms(id) on delete cascade,
  week_key     text not null,
  live_id      text not null,            -- TikTok 的 Room ID（每场直播一个）
  start_time   text,                     -- 菲律宾当地时间，原样保存
  end_time     text,
  dur_sec      numeric not null default 0,
  gmv          numeric not null default 0,
  orders       integer not null default 0,
  items        integer not null default 0,
  custs        integer not null default 0,
  views        integer not null default 0,
  impressions  integer not null default 0,
  avg_view_sec numeric not null default 0,
  prod_imps    integer not null default 0,
  prod_clks    integer not null default 0,
  followers    integer not null default 0,
  comments     integer not null default 0,
  shares       integer not null default 0,
  likes        integer not null default 0,
  unique (room_id, live_id)
);
create index if not exists tks_host_sessions_week_idx on public.tks_host_sessions (room_id, week_key);
alter table public.tks_host_sessions enable row level security;
drop policy if exists tks_host_sessions_app_access on public.tks_host_sessions;
create policy tks_host_sessions_app_access on public.tks_host_sessions
  for all to anon, authenticated using (true) with check (true);
grant select, insert, update, delete on public.tks_host_sessions to anon, authenticated;
