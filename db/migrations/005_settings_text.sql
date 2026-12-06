-- 模型权限等配置以 JSON 存放，放宽 settings.v 长度
ALTER TABLE settings MODIFY COLUMN v TEXT NOT NULL;

-- 普通用户默认仅可用三个平价模型（管理员不受限）；已配置过则不覆盖
INSERT IGNORE INTO settings (k, v) VALUES ('user_allowed_models', '["gemini-4-hydrogen","deepseek-v4.1-flash-1017","qwen4-35b-a3b"]');
