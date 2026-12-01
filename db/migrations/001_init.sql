CREATE TABLE users (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  username VARCHAR(20) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  nickname VARCHAR(32) NOT NULL,
  role ENUM('admin','user') NOT NULL DEFAULT 'user',
  status ENUM('active','disabled') NOT NULL DEFAULT 'active',
  daily_token_limit INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_username (username)
);

CREATE TABLE sessions (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL,
  expires_at DATETIME NOT NULL,
  last_renewed_at DATETIME NOT NULL,
  user_agent VARCHAR(255) NULL,
  ip VARCHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_token (token_hash),
  KEY idx_user (user_id)
);

CREATE TABLE login_attempts (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  username VARCHAR(20) NOT NULL,
  ip VARCHAR(64) NOT NULL,
  success TINYINT(1) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_user_time (username, created_at),
  KEY idx_ip_time (ip, created_at)
);

CREATE TABLE apps (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  code VARCHAR(32) NOT NULL,
  name VARCHAR(32) NOT NULL,
  icon VARCHAR(32) NOT NULL DEFAULT 'heart',
  entry_url VARCHAR(255) NOT NULL,
  widget_path VARCHAR(255) NULL,
  description VARCHAR(64) NOT NULL DEFAULT '',
  sort INT NOT NULL DEFAULT 0,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  visible_role ENUM('all','admin') NOT NULL DEFAULT 'all',
  secret_hash CHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_code (code)
);

CREATE TABLE ai_providers (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  name VARCHAR(64) NOT NULL,
  base_url VARCHAR(255) NOT NULL,
  api_key_enc TEXT NOT NULL,
  api_key_last4 CHAR(4) NOT NULL,
  models JSON NOT NULL,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE ai_routes (
  purpose ENUM('text','vision','embedding','rerank','asr') PRIMARY KEY,
  provider_id BIGINT UNSIGNED NOT NULL,
  model VARCHAR(128) NOT NULL,
  input_price DECIMAL(10,4) NOT NULL DEFAULT 0,
  output_price DECIMAL(10,4) NOT NULL DEFAULT 0
);

CREATE TABLE ai_calls (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  app_code VARCHAR(32) NOT NULL,
  purpose VARCHAR(16) NOT NULL,
  provider_id BIGINT UNSIGNED NULL,
  model VARCHAR(128) NOT NULL,
  input_tokens INT UNSIGNED NOT NULL DEFAULT 0,
  output_tokens INT UNSIGNED NOT NULL DEFAULT 0,
  cost DECIMAL(12,6) NOT NULL DEFAULT 0,
  duration_ms INT UNSIGNED NOT NULL DEFAULT 0,
  status ENUM('ok','error','timeout') NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_user_time (user_id, created_at),
  KEY idx_time (created_at)
);

CREATE TABLE settings (
  k VARCHAR(64) PRIMARY KEY,
  v VARCHAR(255) NOT NULL
);

INSERT INTO settings (k, v) VALUES ('default_daily_tokens', '100000'), ('global_daily_cost_cap', '20');
INSERT INTO apps (code, name, icon, entry_url, widget_path, description, sort) VALUES
  ('health', '健康小助手', 'heart', '/health', '/health/api/widget/today', '饮食、问答与健康数据', 10),
  ('fate', '知命', 'compass', '/fate', NULL, '即将接入', 20);
UPDATE apps SET enabled = 0 WHERE code = 'fate';
