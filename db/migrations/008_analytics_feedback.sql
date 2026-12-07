-- 全站埋点事件＋留言板＋留言板应用登记
CREATE TABLE events (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  app VARCHAR(32) NOT NULL,
  user_id BIGINT UNSIGNED NULL,
  name VARCHAR(16) NOT NULL,
  path VARCHAR(255) NOT NULL,
  label VARCHAR(120) NULL,
  props JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_app_time (app, created_at),
  KEY idx_name_time (name, created_at),
  KEY idx_user (user_id)
);

CREATE TABLE feedback (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  content VARCHAR(2000) NOT NULL,
  status ENUM('open','done') NOT NULL DEFAULT 'open',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_status (status, id),
  KEY idx_user_time (user_id, created_at)
);

INSERT IGNORE INTO apps (code, name, icon, entry_url, widget_path, description, sort) VALUES
  ('feedback', '留言板', 'chat', '/feedback', NULL, '功能建议与新想法', 40);
