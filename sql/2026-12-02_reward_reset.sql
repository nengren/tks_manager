-- 奖励周期改为周四~周三，新规则从 2026-12-03 开始
-- 删掉之前按新规则误开的奖（11/23 那一周，Trixie 看到的 ₱0）
delete from public.tks_reward_weeks where week_start < '2026-12-03';

-- 检查：应返回 0
select count(*) as old_reveals_left from public.tks_reward_weeks where week_start < '2026-12-03';
