-- 一个用途配多个模型：路由表改为自增主键，加显示名、默认标记、排序
ALTER TABLE ai_routes
  DROP PRIMARY KEY,
  ADD COLUMN id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY FIRST,
  MODIFY purpose ENUM('text','vision','search','embedding','rerank','asr','image') NOT NULL,
  ADD COLUMN label VARCHAR(64) NOT NULL DEFAULT '' AFTER model,
  ADD COLUMN is_default TINYINT(1) NOT NULL DEFAULT 0 AFTER label,
  ADD COLUMN sort INT NOT NULL DEFAULT 0 AFTER is_default,
  ADD UNIQUE KEY uk_purpose_model (purpose, model);
-- 老数据每个用途只有一行，直接设为默认
UPDATE ai_routes SET is_default = 1, label = model;
ALTER TABLE ai_calls ADD COLUMN over_quota TINYINT(1) NOT NULL DEFAULT 0 AFTER status;
