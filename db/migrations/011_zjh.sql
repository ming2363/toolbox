-- 炸金花应用登记（游戏本身在独立仓库 golden-flower-ai）；同时补登文字模型单价并上调全站每日费用上限
INSERT IGNORE INTO apps (code, name, icon, entry_url, widget_path, description, sort) VALUES
  ('zjh', '炸金花', 'star', '/zjh', NULL, '和八个性格各异的 AI 对手过招', 25);

-- 这些模型此前单价为 0，费用一直记成 0；按官网忙时价补登
UPDATE ai_routes SET input_price = 2, output_price = 8 WHERE purpose = 'text' AND model IN ('deepseek-v4.1-flash-1017', 'deepseek-flash') AND input_price = 0;
UPDATE ai_routes SET input_price = 0.8, output_price = 2.7 WHERE purpose = 'text' AND model = 'doubao-seed-2-1-lite-260915' AND input_price = 0;
UPDATE ai_routes SET input_price = 0.4, output_price = 2.4 WHERE purpose = 'text' AND model = 'qwen4-35b-a3b' AND input_price = 0;
UPDATE settings SET v = '50' WHERE k = 'global_daily_cost_cap' AND v = '20';
