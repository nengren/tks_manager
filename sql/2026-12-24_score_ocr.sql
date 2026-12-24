-- ============================================================
-- 分数截图自动识别（V2026.12.24-3）
-- tks_scores 加 3 列：识别结果 / 核对结果（ok·red·gray）/ 截图指纹（查重复用的截图）
-- storage：允许工具列出和删除 score_audit/ 里的截图（只留 15 天，自动清理用）
-- 没运行也能登记分数，只是没有核对结果、不会自动清理
-- 在 Supabase SQL Editor 整段运行一次（可以重复运行）
-- ============================================================
alter table public.tks_scores add column if not exists shot_ocr  jsonb;
alter table public.tks_scores add column if not exists shot_flag text;
alter table public.tks_scores add column if not exists shot_hash text;
create index if not exists tks_scores_shot_hash_idx on public.tks_scores(shot_hash);

drop policy if exists tks_score_shots_select on storage.objects;
drop policy if exists tks_score_shots_delete on storage.objects;
create policy tks_score_shots_select on storage.objects for select to anon, authenticated
  using (bucket_id = 'tks-uploads' and name like 'score_audit/%');
create policy tks_score_shots_delete on storage.objects for delete to anon, authenticated
  using (bucket_id = 'tks-uploads' and name like 'score_audit/%');
