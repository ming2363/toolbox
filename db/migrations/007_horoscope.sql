-- 星座运势：运势缓存（全站共享）＋用户星座偏好＋AI 问答记录＋应用登记
CREATE TABLE horoscope_fortunes (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  sign VARCHAR(16) NOT NULL,
  period VARCHAR(8) NOT NULL,
  period_key VARCHAR(10) NOT NULL,
  data JSON NOT NULL,
  fetched_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_sign_period (sign, period, period_key)
);

CREATE TABLE horoscope_prefs (
  user_id BIGINT UNSIGNED PRIMARY KEY,
  sign VARCHAR(16) NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE horoscope_chats (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  role VARCHAR(10) NOT NULL,
  sign VARCHAR(16) NOT NULL,
  period VARCHAR(8) NOT NULL,
  content MEDIUMTEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_user (user_id, id)
);

INSERT IGNORE INTO apps (code, name, icon, entry_url, widget_path, description, sort) VALUES
  ('horoscope', '星座运势', 'star', '/horoscope', '/api/horoscope/widget', '十二星座运势与 AI 问答', 31);
