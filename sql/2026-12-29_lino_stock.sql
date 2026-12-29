-- 地板皮革决策单：库存快照 + 补货标记 + 判断标准
-- 在 Supabase SQL Editor 运行一次；可重复运行

-- 每次导入的库存表（同一天重复导入会覆盖）
create table if not exists public.tks_lino_stock (
  snap_date    date    not null,              -- 库存表导出日期（从文件名读，读不到用导入当天）
  sku          text    not null,              -- 马帮库存SKU
  avail        numeric not null default 0,    -- 可用库存
  transit      numeric not null default 0,    -- 在途量（现在都是 0，有了自动算进去）
  imported_at  timestamptz not null default now(),
  primary key (snap_date, sku)
);
create index if not exists tks_lino_stock_sku_idx on public.tks_lino_stock (sku, snap_date);
alter table public.tks_lino_stock enable row level security;
drop policy if exists tks_lino_stock_app_access on public.tks_lino_stock;
create policy tks_lino_stock_app_access on public.tks_lino_stock
  for all to anon, authenticated using (true) with check (true);
grant select, insert, update, delete on public.tks_lino_stock to anon, authenticated;

-- 花色标记：已订货（几天内不再提醒）、不再进货
alter table public.tks_lino_skus add column if not exists ordered_at timestamptz;
alter table public.tks_lino_skus add column if not exists no_restock boolean not null default false;

-- 判断标准（页面上可改）
alter table public.tks_lino_settings add column if not exists low_days    integer not null default 7;   -- 够卖不到几天就提醒补货
alter table public.tks_lino_settings add column if not exists target_days integer not null default 20;  -- 补到够卖几天
alter table public.tks_lino_settings add column if not exists clear_days  integer not null default 60;  -- 够卖超过几天算压货
alter table public.tks_lino_settings add column if not exists dead_days   integer not null default 30;  -- 几天一码没卖算滞销
