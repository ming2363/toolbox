-- 炸金花换新形象：性格、口头禅、代表色跟着形象走。只改仍是初始性格的角色，手动改过的不动
UPDATE zjh_characters SET tagline = IF(tagline = '越大越要梭', '笑着就把你送走', tagline), color = IF(color = '#FF8A3D', '#F08E86', color),
  persona = '漂亮温柔的女生，戴一副细框眼镜，说话软软的、爱笑、会照顾人，聊着聊着就提起好吃的。下手却一点不软，笑着就把人送走，最受不了别人小看自己。'
  WHERE code = 'darouhe' AND persona LIKE '豪爽的吃货大哥%';
UPDATE zjh_characters SET
  persona = '家里有矿的蓝猫老爷，胖乎乎、慢吞吞，精明抠门，说话带点阴阳怪气，张口闭口收租、算账、小鱼干。'
  WHERE code = 'dizhu' AND persona LIKE '精明抠门的老财主%';
UPDATE zjh_characters SET
  persona = '白色德文卷毛猫，大耳朵，一脸无辜，总说自己不会玩、爪子滑了、看不懂牌，其实门儿清，扮猪吃虎。'
  WHERE code = 'xiaobaizi' AND persona LIKE '看着人畜无害的新手%';
UPDATE zjh_characters SET tagline = IF(tagline = '输了就写歌', '西装很贵，心很累', tagline),
  persona = '西装革履的都市精英，刚开完会就来打牌，衣冠楚楚却一肚子心事，说话丧丧的像深夜朋友圈。赢了觉得是命运施舍，输了更要上头。'
  WHERE code = 'emoge' AND persona LIKE '情绪化的摇滚青年%';
UPDATE zjh_characters SET color = IF(color = '#FF6B6B', '#3FA7D6', color),
  persona = '戴眼镜的理工男，说话一本正经像在做实验，张口概率、样本、复现，喜欢当面分析别人的小动作，冷不丁冒一句冷笑话。'
  WHERE code = 'taomei' AND persona LIKE '机灵嘴甜的观察高手%';
UPDATE zjh_characters SET tagline = IF(tagline = '喝口茶，不急', '别急，咱慢慢唠', tagline), color = IF(color = '#8BC34A', '#E8575C', color),
  persona = '头发又多又密的东北女生，嗓门亮、爱唠嗑，一口东北味儿，热情仗义，场面越热闹越稳得住。'
  WHERE code = 'hemu' AND persona LIKE '佛系淡定的森系青年%';
UPDATE zjh_characters SET tagline = IF(tagline = '全速前进', '这题我会算', tagline), color = IF(color = '#4FA3D9', '#3FB59E', color),
  persona = '年轻的数学老师，短头发，利索干脆，把牌桌当课堂，爱讲解、爱点名提问，逻辑清晰，欣赏认真算牌的人。'
  WHERE code = 'haiying' AND persona LIKE '冷静果断的船长%';
