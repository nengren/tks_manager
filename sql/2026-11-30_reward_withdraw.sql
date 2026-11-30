-- 分数与奖励（2026-11 新规则）
-- 1) 所有店铺（含 Shopee）负责人改为 Trixie
do $$
declare tid uuid; n int;
begin
  -- tks_get_staff_list() 返回的是一个 JSON 数组，逐个展开来找 Trixie
  select count(*) into n
  from jsonb_array_elements(to_jsonb(public.tks_get_staff_list())) e
  where e->>'display_name' ilike '%trixie%';
  if n <> 1 then
    raise exception '找到 % 个名字包含 Trixie 的用户，需要正好 1 个，请检查用户名 · Found % users named Trixie', n, n;
  end if;
  select (e->>'id')::uuid into tid
  from jsonb_array_elements(to_jsonb(public.tks_get_staff_list())) e
  where e->>'display_name' ilike '%trixie%';
  update public.tks_stores set assigned_to = tid;
end $$;

-- 2) 每周开奖记录：checks = 周三提款勾选（店铺id → true/false），result = 开奖结果快照
create table if not exists public.tks_reward_weeks (
  week_start  date primary key,          -- 那一周的周一
  checks      jsonb not null default '{}'::jsonb,
  result      jsonb,
  revealed_at timestamptz,
  revealed_by uuid,
  updated_at  timestamptz not null default now()
);
alter table public.tks_reward_weeks enable row level security;
drop policy if exists tks_reward_weeks_app_access on public.tks_reward_weeks;
create policy tks_reward_weeks_app_access on public.tks_reward_weeks
  for all to anon, authenticated using (true) with check (true);
grant select, insert, update, delete on public.tks_reward_weeks to anon, authenticated;

-- 检查：所有店铺的负责人
select s.store_name, e->>'display_name' as owner
from public.tks_stores s
left join jsonb_array_elements(to_jsonb(public.tks_get_staff_list())) e on (e->>'id')::uuid = s.assigned_to
order by s.store_name;
