/* ==========================================================================
   百宝箱 + 健康小助手 静态交互原型初始假数据 (assets/mock.js)
   说明：
   - 所有状态初始化后持久化到 localStorage (键名：tb_prototype_state_v1)
   - 调用 TB.resetState() 可随时重置回本文件中的初始数据
   ========================================================================== */

(function () {
  // 生成最近 N 天的日期字符串 (YYYY-MM-DD)，以 2026-11-28 为基准今天
  var BASE_TODAY = '2026-11-28';

  function formatDateOffset(daysAgo) {
    var parts = BASE_TODAY.split('-');
    var d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    d.setDate(d.getDate() - daysAgo);
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  // 生成 100 天的历史体重与每日热量数据，供趋势页 30天 / 90天 / 全部 切换
  function buildWeightHistory() {
    var list = [];
    // 从 105 天前 84.8kg 逐步下降到今天 80.0kg
    var totalDays = 105;
    for (var i = totalDays; i >= 0; i -= 3) {
      var progress = (totalDays - i) / totalDays;
      var wave = Math.sin(i * 0.45) * 0.25;
      var w = Number((84.8 - progress * 4.8 + wave).toFixed(1));
      if (i === 0) w = 80.0;
      list.push({
        date: formatDateOffset(i),
        weightKg: w
      });
    }
    return list;
  }

  function buildCalorieHistory() {
    var list = [];
    var sampleKcal = [1760, 1820, 1690, 1940, 1780, 1850, 2020, 1720, 1800, 1680, 1890, 1750, 1830, 1790];
    for (var i = 105; i >= 1; i--) {
      var k = sampleKcal[i % sampleKcal.length] + ((i % 5) - 2) * 25;
      list.push({
        date: formatDateOffset(i),
        kcal: k
      });
    }
    return list;
  }

  window.TB_BASE_TODAY = BASE_TODAY;

  window.TB_DEFAULT_STATE = {
    currentUserId: 1,

    // 用户列表 (admin/users.html)
    users: [
      {
        id: 1,
        username: 'zm',
        nickname: '张明',
        role: 'admin',
        status: 'active',
        dailyTokenLimit: null,
        todayTokens: 18450,
        createdAt: '2026-11-01'
      },
      {
        id: 2,
        username: 'lin',
        nickname: '林晓',
        role: 'user',
        status: 'active',
        dailyTokenLimit: null,
        todayTokens: 34200,
        createdAt: '2026-11-05'
      },
      {
        id: 3,
        username: 'chen',
        nickname: '陈建国',
        role: 'user',
        status: 'active',
        dailyTokenLimit: 150000,
        todayTokens: 89600,
        createdAt: '2026-11-10'
      },
      {
        id: 4,
        username: 'wang',
        nickname: '王芳',
        role: 'user',
        status: 'disabled',
        dailyTokenLimit: 50000,
        todayTokens: 0,
        createdAt: '2026-11-15'
      }
    ],

    // AI 网关配置与账本 (admin/ai.html)
    ai: {
      defaultDailyTokens: 100000,
      globalDailyCostCap: 20.0,
      providers: [
        {
          id: 'p1',
          name: '通义千问 (DashScope)',
          baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
          apiKeyLast4: '8f2a',
          models: ['qwen-vl-max', 'qwen-plus', 'qwen-turbo'],
          enabled: true
        },
        {
          id: 'p2',
          name: 'DeepSeek 官方',
          baseUrl: 'https://api.deepseek.com/v1',
          apiKeyLast4: '3c91',
          models: ['deepseek-chat', 'deepseek-reasoner'],
          enabled: true
        },
        {
          id: 'p3',
          name: 'OpenRouter 聚合',
          baseUrl: 'https://openrouter.ai/api/v1',
          apiKeyLast4: '7d04',
          models: ['google/gemini-2.5-flash', 'openai/gpt-4o-mini'],
          enabled: false
        }
      ],
      routes: {
        vision: {
          purpose: 'vision',
          providerId: 'p1',
          model: 'qwen-vl-max',
          inputPrice: 3.0,
          outputPrice: 9.0
        },
        text: {
          purpose: 'text',
          providerId: 'p2',
          model: 'deepseek-chat',
          inputPrice: 1.0,
          outputPrice: 2.0
        }
      },
      calls: [
        {
          id: 'c105',
          time: '2026-11-28 12:35:18',
          username: 'zm',
          nickname: '张明',
          appCode: 'health',
          appName: '健康小助手',
          purpose: 'vision',
          model: 'qwen-vl-max',
          inputTokens: 1420,
          outputTokens: 310,
          cost: 0.0071,
          status: '成功'
        },
        {
          id: 'c104',
          time: '2026-11-28 12:10:04',
          username: 'lin',
          nickname: '林晓',
          appCode: 'health',
          appName: '健康小助手',
          purpose: 'vision',
          model: 'qwen-vl-max',
          inputTokens: 1580,
          outputTokens: 340,
          cost: 0.0078,
          status: '成功'
        },
        {
          id: 'c103',
          time: '2026-11-28 09:42:51',
          username: 'chen',
          nickname: '陈建国',
          appCode: 'fate',
          appName: '知命',
          purpose: 'text',
          model: 'deepseek-chat',
          inputTokens: 2100,
          outputTokens: 1650,
          cost: 0.0054,
          status: '成功'
        },
        {
          id: 'c102',
          time: '2026-11-28 08:20:12',
          username: 'zm',
          nickname: '张明',
          appCode: 'health',
          appName: '健康小助手',
          purpose: 'text',
          model: 'deepseek-chat',
          inputTokens: 620,
          outputTokens: 240,
          cost: 0.0011,
          status: '成功'
        },
        {
          id: 'c101',
          time: '2026-11-28 07:55:39',
          username: 'lin',
          nickname: '林晓',
          appCode: 'health',
          appName: '健康小助手',
          purpose: 'vision',
          model: 'qwen-vl-max',
          inputTokens: 1350,
          outputTokens: 0,
          cost: 0.0041,
          status: '超时'
        }
      ]
    },

    // 应用登记列表 (admin/apps.html & index.html)
    apps: [
      {
        id: 'app1',
        code: 'health',
        name: '健康小助手',
        icon: '🥗',
        entryPath: '/health/',
        protoHref: 'health/index.html',
        widgetPath: '/health/api/widget/today',
        sort: 1,
        enabled: true,
        visibleRole: 'all',
        secretLast4: '9a4e'
      },
      {
        id: 'app2',
        code: 'fate',
        name: '知命',
        icon: '☯️',
        entryPath: '/fate/',
        protoHref: '#fate',
        widgetPath: '',
        sort: 2,
        enabled: true,
        visibleRole: 'all',
        secretLast4: '5b1c'
      }
    ],

    // 健康小助手数据 (health/*.html)
    health: {
      // 默认档案：男、30岁(1996-05-15)、175cm、80kg、轻度活动、目标70kg、0.5kg/周
      // 对应公式计算：BMR = 1748.75, TDEE = 2404, 缺口 = 550, 预算 = 1854 kcal, 蛋白 = 96g
      profile: {
        sex: 'male',
        birthday: '1996-05-15',
        age: 30,
        heightCm: 175,
        currentWeightKg: 80.0,
        activityLevel: 'light',
        targetWeightKg: 70.0,
        weeklyRateKg: 0.5,
        kcalBudgetOverride: null,
        waterGoalOverride: null
      },

      // 今日与历史餐食记录
      meals: [
        {
          id: 'm1',
          date: BASE_TODAY,
          mealType: 'breakfast',
          time: '08:15',
          inputText: '全麦吐司两片，水煮蛋一个，无糖豆浆一杯',
          items: [
            {
              id: 'mi1',
              name: '全麦吐司',
              grams: 80,
              kcalPer100g: 246,
              proteinPer100g: 9.8,
              carbPer100g: 44.5,
              fatPer100g: 3.2,
              source: 'favorite'
            },
            {
              id: 'mi2',
              name: '水煮鸡蛋',
              grams: 60,
              kcalPer100g: 144,
              proteinPer100g: 13.3,
              carbPer100g: 1.1,
              fatPer100g: 8.8,
              source: 'favorite'
            },
            {
              id: 'mi3',
              name: '无糖豆浆',
              grams: 300,
              kcalPer100g: 31,
              proteinPer100g: 3.0,
              carbPer100g: 1.2,
              fatPer100g: 1.6,
              source: 'ai'
            }
          ]
        },
        {
          id: 'm2',
          date: BASE_TODAY,
          mealType: 'lunch',
          time: '12:35',
          inputText: '香煎鸡胸肉配杂粮饭和清炒西兰花',
          items: [
            {
              id: 'mi4',
              name: '香煎鸡胸肉',
              grams: 160,
              kcalPer100g: 155,
              proteinPer100g: 28.5,
              carbPer100g: 1.5,
              fatPer100g: 3.6,
              source: 'ai'
            },
            {
              id: 'mi5',
              name: '杂粮米饭',
              grams: 200,
              kcalPer100g: 118,
              proteinPer100g: 2.8,
              carbPer100g: 25.4,
              fatPer100g: 0.6,
              source: 'ai'
            },
            {
              id: 'mi6',
              name: '清炒西兰花',
              grams: 150,
              kcalPer100g: 52,
              proteinPer100g: 3.5,
              carbPer100g: 5.2,
              fatPer100g: 2.0,
              source: 'ai'
            }
          ]
        }
      ],

      // 今日喝水记录
      waterLogs: [
        { id: 'w1', date: BASE_TODAY, time: '08:05', ml: 300 },
        { id: 'w2', date: BASE_TODAY, time: '10:30', ml: 250 },
        { id: 'w3', date: BASE_TODAY, time: '13:15', ml: 450 },
        { id: 'w4', date: BASE_TODAY, time: '16:20', ml: 250 }
      ],

      // 历史体重列表（按日期升序）
      weights: buildWeightHistory(),

      // 历史每日热量列表（不含今天，今天由 meals 实时汇总）
      calorieHistory: buildCalorieHistory(),

      // 个人常吃库（按使用次数排序）
      favoriteFoods: [
        {
          id: 'f1',
          name: '水煮鸡蛋',
          defaultGrams: 60,
          kcalPer100g: 144,
          proteinPer100g: 13.3,
          carbPer100g: 1.1,
          fatPer100g: 8.8,
          useCount: 28
        },
        {
          id: 'f2',
          name: '香煎鸡胸肉',
          defaultGrams: 150,
          kcalPer100g: 155,
          proteinPer100g: 28.5,
          carbPer100g: 1.5,
          fatPer100g: 3.6,
          useCount: 21
        },
        {
          id: 'f3',
          name: '全麦吐司',
          defaultGrams: 80,
          kcalPer100g: 246,
          proteinPer100g: 9.8,
          carbPer100g: 44.5,
          fatPer100g: 3.2,
          useCount: 19
        },
        {
          id: 'f4',
          name: '兰州牛肉面',
          defaultGrams: 450,
          kcalPer100g: 110,
          proteinPer100g: 5.2,
          carbPer100g: 15.1,
          fatPer100g: 3.0,
          useCount: 14
        },
        {
          id: 'f5',
          name: '杂粮米饭',
          defaultGrams: 200,
          kcalPer100g: 118,
          proteinPer100g: 2.8,
          carbPer100g: 25.4,
          fatPer100g: 0.6,
          useCount: 12
        },
        {
          id: 'f6',
          name: '清炒西兰花',
          defaultGrams: 150,
          kcalPer100g: 52,
          proteinPer100g: 3.5,
          carbPer100g: 5.2,
          fatPer100g: 2.0,
          useCount: 10
        },
        {
          id: 'f7',
          name: '冰美式咖啡',
          defaultGrams: 350,
          kcalPer100g: 4,
          proteinPer100g: 0.2,
          carbPer100g: 0.6,
          fatPer100g: 0.0,
          useCount: 9
        }
      ]
    }
  };
})();
