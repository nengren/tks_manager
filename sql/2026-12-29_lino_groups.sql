-- 地板皮革同色组：两家供应商能互相替换着发的花色，组名一样 = 同一组
-- 补货 / 断货 / 清货按组把销量和库存加起来算
-- 在 Supabase SQL Editor 运行一次；可重复运行
alter table public.tks_lino_skus add column if not exists grp text;
create index if not exists tks_lino_skus_grp_idx on public.tks_lino_skus (grp) where grp is not null;
