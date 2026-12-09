-- 星座运势白桃风格 AI 改写缓存（全站共享，键同运势缓存）
CREATE TABLE horoscope_readings (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  sign VARCHAR(16) NOT NULL,
  period VARCHAR(8) NOT NULL,
  period_key VARCHAR(10) NOT NULL,
  data JSON NOT NULL,
  fetched_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_sign_period (sign, period, period_key)
);
