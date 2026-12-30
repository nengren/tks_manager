-- 地板皮革长期数据按周汇总：一年 52 周 × 每个花色一行，装柜参考看长期表现用
-- 分析页按天的数据只拉最近 90 天，导多少历史都不会变慢
-- 在 Supabase SQL Editor 运行一次；可重复运行
create or replace view public.tks_lino_weekly as
  select date_trunc('week', sale_date)::date as week_start,   -- 每周一
         sku, sum(qty) as qty, count(*) as orders
  from public.tks_lino_sales
  group by 1, 2;
grant select on public.tks_lino_weekly to anon, authenticated;
