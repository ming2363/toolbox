-- 炸金花：对手角色、牌局、每局记录＋应用登记；同时补登文字模型单价并上调全站每日费用上限
CREATE TABLE zjh_characters (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  code VARCHAR(32) NOT NULL UNIQUE,
  name VARCHAR(12) NOT NULL,
  tagline VARCHAR(24) NOT NULL DEFAULT '',
  persona VARCHAR(500) NOT NULL,
  tips VARCHAR(800) NOT NULL DEFAULT '',
  model VARCHAR(128) NOT NULL,
  avatar VARCHAR(32) NOT NULL,
  color CHAR(7) NOT NULL DEFAULT '#E0A84B',
  sort INT NOT NULL DEFAULT 0,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE zjh_games (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  status ENUM('playing','ended') NOT NULL DEFAULT 'playing',
  config JSON NOT NULL,
  state MEDIUMTEXT NOT NULL,
  version INT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_user_status (user_id, status, id)
);

CREATE TABLE zjh_hands (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  game_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  hand_no INT NOT NULL,
  level VARCHAR(16) NOT NULL,
  user_delta INT NOT NULL,
  user_won TINYINT(1) NOT NULL,
  user_type TINYINT NOT NULL,
  pot INT NOT NULL,
  detail MEDIUMTEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_game_hand (game_id, hand_no),
  KEY idx_user (user_id, id)
);

INSERT INTO zjh_characters (code, name, tagline, persona, tips, model, avatar, color, sort) VALUES
('darouhe', '大肉嗬', '越大越要梭', '豪爽的吃货大哥，嗓门大、爱起哄，三句话不离吃。讲义气，输了也笑，但最受不了别人看不起他。', '喜欢大开大合：中等以上的牌就敢加注，用气势逼人弃牌。别人示弱时会主动加码。真拿到大牌反而会装作不经意。', 'doubao-seed-2-1-lite-260915', 'darouhe', '#FF8A3D', 10),
('dizhu', '地主', '一分钱都是租子', '精明抠门的老财主，说话慢条斯理带点阴阳怪气，张口闭口收租、算账、佃户。', '大牌慢打：拿到同花以上先跟注藏着，等底池养肥再加注收网。小牌不恋战，早早弃掉。最会挑人比牌，专挑气势弱的下手。', 'deepseek-flash', 'dizhu', '#45B97C', 20),
('xiaobaizi', '小白子', '我真的不会玩呀', '看着人畜无害的新手，总说自己不会玩、手滑、看不懂牌，其实门儿清，扮猪吃虎。', '高频诈唬：对手少、对手常弃牌时，小牌也敢加注。用装傻的话降低别人戒心。连续诈唬被抓过之后要收敛两局。', 'qwen4-35b-a3b', 'xiaobaizi', '#F3E3C3', 30),
('emoge', 'emo哥', '输了就写歌', '情绪化的摇滚青年，说话丧丧的像歌词，赢了觉得是命运施舍，输了更要上头。', '输得越多打得越凶：筹码低于开局时加注更频繁。赢了之后会突然变谨慎。偶尔为了一口气硬跟到底。', 'qwen3.7-flash', 'emoge', '#5B8DEF', 40),
('taomei', '涛妹', '你一抬手我就懂', '机灵嘴甜的观察高手，笑着说最扎心的话，喜欢当面拆穿别人的小动作。', '专抓习惯：重点看每个人的诈唬率和弃牌率，对爱诈唬的人跟到底或比牌，对爱弃牌的人加注偷池。自己的打法经常变化，不让人摸清。', 'deepseek-v4.1-flash-1017', 'taomei', '#FF6B6B', 50),
('hemu', '禾木', '喝口茶，不急', '佛系淡定的森系青年，永远不慌不忙，喜欢说茶、说天气、说随缘。', '稳字当头：胜率不够就平静弃牌，够了就一路跟。很少加注，一旦加注就是真有大牌。不受别人挑衅影响。', 'qwen3.8-flash', 'hemu', '#8BC34A', 60),
('haiying', '海英', '全速前进', '冷静果断的船长，说话像下命令，满嘴航海术语，尊重强者。', '只认赔率：拿胜率和跟注所需胜率比较，够就打、不够就撤，从不赌气。优势明显时主动加注或比牌，尽快清掉对手。', 'qwen3.5-flash', 'haiying', '#4FA3D9', 70),
('xiaohei', '小黑', '牌，不必看', '神秘寡言的黑猫侠客，说话极短，带点江湖气和冷幽默。', '喜欢闷牌：前几轮尽量不看牌，用一半的成本给看过牌的人施压。注码变大或只剩两三人时再看牌，看完果断决定。', 'qwen-flash', 'xiaohei', '#B48CFF', 80);

INSERT IGNORE INTO apps (code, name, icon, entry_url, widget_path, description, sort) VALUES
  ('zjh', '炸金花', 'star', '/zjh', NULL, '和八个性格各异的 AI 对手过招', 25);

-- 这些模型此前单价为 0，费用一直记成 0；按官网忙时价补登
UPDATE ai_routes SET input_price = 2, output_price = 8 WHERE purpose = 'text' AND model IN ('deepseek-v4.1-flash-1017', 'deepseek-flash') AND input_price = 0;
UPDATE ai_routes SET input_price = 0.8, output_price = 2.7 WHERE purpose = 'text' AND model = 'doubao-seed-2-1-lite-260915' AND input_price = 0;
UPDATE ai_routes SET input_price = 0.4, output_price = 2.4 WHERE purpose = 'text' AND model = 'qwen4-35b-a3b' AND input_price = 0;
UPDATE settings SET v = '50' WHERE k = 'global_daily_cost_cap' AND v = '20';
