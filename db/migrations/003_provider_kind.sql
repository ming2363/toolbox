ALTER TABLE ai_providers ADD COLUMN kind ENUM('openai','volc_asr') NOT NULL DEFAULT 'openai' AFTER name;
