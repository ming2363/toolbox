-- MBTI 人格测试：测试记录（含 AI 解读与人格画像）＋应用登记
CREATE TABLE mbti_tests (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  kind VARCHAR(8) NOT NULL DEFAULT '16',
  answers JSON NOT NULL,
  scores JSON NOT NULL,
  type VARCHAR(8) NOT NULL,
  interpretation MEDIUMTEXT NULL,
  image_data LONGBLOB NULL,
  image_mime VARCHAR(32) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_user_time (user_id, created_at)
);

INSERT IGNORE INTO apps (code, name, icon, entry_url, widget_path, description, sort) VALUES
  ('mbti', 'MBTI 人格测试', 'user', '/mbti', NULL, '16 型人格测试与 AI 解读', 30);
