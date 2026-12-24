-- ============================================================
-- 免登记（V2026.12.24-1）
-- 特殊情况（TK 当天没更新分数、只上半天班…）秘书申请 → admin 核实批准 → 那天那几家店不算漏登、不扣钱
-- store_ids 为空 = 全部店
-- 只有 status = 'approved' 的才算数
-- 在 Supabase SQL Editor 整段运行一次（可以重复运行）
-- ============================================================
create table if not exists public.tks_score_exempt (
  id              bigserial primary key,
  exempt_date     date not null,
  store_ids       text[] not null default '{}',
  reason          text not null,
  status          text not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_by    text,
  requested_name  text,
  decided_by_name text,
  decided_at      timestamptz,
  created_at      timestamptz not null default now()
);
create index if not exists tks_score_exempt_date_idx on public.tks_score_exempt(exempt_date);

alter table public.tks_score_exempt enable row level security;
drop policy if exists tks_score_exempt_all on public.tks_score_exempt;
create policy tks_score_exempt_all on public.tks_score_exempt for all to anon, authenticated using (true) with check (true);
grant select, insert, update, delete on public.tks_score_exempt to anon, authenticated;
grant usage, select on sequence public.tks_score_exempt_id_seq to anon, authenticated;
