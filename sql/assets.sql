-- ============================================================
-- 物料管理 Equipment（V2026.12.19-1）
-- 三张表：分类 / 物品 / 记录（记录只能新增，不能改也不能删）
-- 所有变动都通过两个数据库函数完成，保证“写记录 + 改物品现状”一起成功或一起失败
-- 在 Supabase SQL Editor 里整段运行一次即可（可以重复运行，不会出错）
-- ============================================================

-- 1) 分类：编号前缀（PC / PR / PDA / LP / WP / OT），need_store = 这类要登记“登着哪家店”
create table if not exists tks_asset_categories (
  id          text primary key,              -- 就是编号前缀，比如 'LP'
  name_zh     text not null,
  name_en     text not null,
  need_store  boolean not null default false,
  sort        int not null default 0,
  created_at  timestamptz not null default now()
);
insert into tks_asset_categories (id,name_zh,name_en,need_store,sort) values
  ('PC','电脑','Computer',false,1),
  ('PR','打印机','Printer',false,2),
  ('PDA','PDA','PDA',false,3),
  ('LP','直播手机','Live phone',true,4),
  ('WP','工作机','Work phone',true,5),
  ('OT','其他','Other',false,9)
on conflict (id) do nothing;

-- 2) 物品：一件一行，holder/location/status/store_ids 是“现在”的样子（由函数根据记录更新）
create table if not exists tks_assets (
  id           uuid primary key default gen_random_uuid(),
  code         text not null unique,          -- PH-003 这种，贴纸上印的
  category_id  text not null references tks_asset_categories(id),
  brand_model  text,
  serial_no    text,                          -- 序列号 / IMEI
  bought_on    date,
  holder       text,                          -- 现在在谁手上（名字；主播没有账号也能填）
  location     text,                          -- 放在哪
  status       text not null default 'in_use' check (status in ('in_use','idle','repair','broken','lost','scrapped')),
  store_ids    text[] not null default '{}',  -- 登着哪些店（tks_stores.id）
  photo_url    text,
  note         text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists tks_assets_cat_idx on tks_assets(category_id);

-- 3) 记录：每次变动一条，before/after 都存下来
create table if not exists tks_asset_log (
  id            bigserial primary key,
  asset_id      uuid not null references tks_assets(id),
  kind          text not null check (kind in ('create','handover','stores','status','info','check','check_fix')),
  from_holder   text, to_holder   text,
  from_location text, to_location text,
  from_status   text, to_status   text,
  from_stores   text[], to_stores text[],
  note          text,
  photo_url     text,
  by_user       text,
  by_name       text,
  created_at    timestamptz not null default now()
);
create index if not exists tks_asset_log_asset_idx on tks_asset_log(asset_id, created_at desc);
create index if not exists tks_asset_log_time_idx  on tks_asset_log(created_at desc);

-- 新建一件：自动编号（前缀-三位数），同时写一条“新增”记录
create or replace function tks_asset_create(
  p_category text, p_brand_model text, p_serial_no text, p_bought_on date,
  p_holder text, p_location text, p_status text, p_store_ids text[],
  p_photo_url text, p_note text, p_by_user text, p_by_name text
) returns jsonb language plpgsql as $$
declare n int; v_code text; a tks_assets;
begin
  perform pg_advisory_xact_lock(hashtext('tks_asset_code_'||p_category)); -- 两个人同时新增也不会撞号
  select coalesce(max(substring(code from length(p_category)+2)::int),0)+1 into n
    from tks_assets where category_id=p_category and code ~ ('^'||p_category||'-[0-9]+$');
  v_code := p_category||'-'||lpad(n::text,3,'0');
  insert into tks_assets(code,category_id,brand_model,serial_no,bought_on,holder,location,status,store_ids,photo_url,note)
  values (v_code,p_category,nullif(trim(p_brand_model),''),nullif(trim(p_serial_no),''),p_bought_on,
          nullif(trim(p_holder),''),nullif(trim(p_location),''),coalesce(nullif(p_status,''),'in_use'),coalesce(p_store_ids,'{}'),p_photo_url,nullif(trim(p_note),''))
  returning * into a;
  insert into tks_asset_log(asset_id,kind,to_holder,to_location,to_status,to_stores,note,photo_url,by_user,by_name)
  values (a.id,'create',a.holder,a.location,a.status,a.store_ids,a.note,p_photo_url,p_by_user,p_by_name);
  return to_jsonb(a);
end $$;

-- 一次变动：传 null 的字段表示“不变”；写一条记录并更新物品现状
-- p_kind: handover 转交 / stores 换店铺 / status 改状态 / info 改资料 / check 盘点对 / check_fix 盘点更正
create or replace function tks_asset_act(
  p_asset uuid, p_kind text,
  p_holder text, p_location text, p_status text, p_store_ids text[],
  p_brand_model text, p_serial_no text, p_bought_on date,
  p_note text, p_photo_url text, p_by_user text, p_by_name text
) returns jsonb language plpgsql as $$
declare a tks_assets; b tks_assets;
begin
  select * into a from tks_assets where id=p_asset for update;
  if not found then raise exception 'asset not found'; end if;
  update tks_assets set
    holder      = case when p_holder   is null then holder   else nullif(trim(p_holder),'')   end,
    location    = case when p_location is null then location else nullif(trim(p_location),'') end,
    status      = coalesce(nullif(p_status,''),status),
    store_ids   = coalesce(p_store_ids,store_ids),
    brand_model = case when p_brand_model is null then brand_model else nullif(trim(p_brand_model),'') end,
    serial_no   = case when p_serial_no   is null then serial_no   else nullif(trim(p_serial_no),'')   end,
    bought_on   = coalesce(p_bought_on,bought_on),
    photo_url   = case when p_kind='info' and p_photo_url is not null then p_photo_url else photo_url end,
    updated_at  = now()
  where id=p_asset returning * into b;
  insert into tks_asset_log(asset_id,kind,from_holder,to_holder,from_location,to_location,from_status,to_status,from_stores,to_stores,note,photo_url,by_user,by_name)
  values (p_asset,p_kind,a.holder,b.holder,a.location,b.location,a.status,b.status,a.store_ids,b.store_ids,
          nullif(trim(p_note),''),p_photo_url,p_by_user,p_by_name);
  return to_jsonb(b);
end $$;

-- 权限：和其他表一样（工具用 anon key）
alter table tks_asset_categories enable row level security;
alter table tks_assets           enable row level security;
alter table tks_asset_log        enable row level security;
drop policy if exists tks_asset_categories_all on tks_asset_categories;
drop policy if exists tks_assets_all on tks_assets;
drop policy if exists tks_asset_log_all on tks_asset_log;
create policy tks_asset_categories_all on tks_asset_categories for all to anon, authenticated using (true) with check (true);
create policy tks_assets_all           on tks_assets           for all to anon, authenticated using (true) with check (true);
create policy tks_asset_log_all        on tks_asset_log        for all to anon, authenticated using (true) with check (true);
grant select, insert, update, delete on tks_asset_categories, tks_assets, tks_asset_log to anon, authenticated;
grant usage, select on sequence tks_asset_log_id_seq to anon, authenticated;
grant execute on function tks_asset_create(text,text,text,date,text,text,text,text[],text,text,text,text) to anon, authenticated;
grant execute on function tks_asset_act(uuid,text,text,text,text,text[],text,text,date,text,text,text,text) to anon, authenticated;
