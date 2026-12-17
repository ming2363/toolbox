-- 全面弃用 Gemini：移除其文字/视觉路由，默认与首选改为 DeepSeek V4.1 Flash，普通用户白名单同步去掉 Gemini
DELETE FROM ai_routes WHERE model LIKE 'gemini-%';
UPDATE ai_routes SET is_default = 0 WHERE purpose IN ('text', 'vision');
UPDATE ai_routes SET is_default = 1, sort = 5 WHERE purpose = 'text' AND model = 'deepseek-v4.1-flash-1017';
UPDATE ai_routes SET is_default = 1 WHERE purpose = 'vision' AND model = 'deepseek-v4.1-flash-1017';
UPDATE settings SET v = '["deepseek-v4.1-flash-1017","qwen4-35b-a3b"]' WHERE k = 'user_allowed_models';
