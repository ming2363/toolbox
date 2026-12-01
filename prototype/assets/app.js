/* ==========================================================================
   百宝箱 + 健康小助手 静态交互原型公共脚本 (assets/app.js)
   包含：
   - localStorage 状态读写与一键重置
   - 健康档案 Mifflin-St Jeor 热量预算、营养素、喝水目标真实公式计算
   - 食物每 100g 营养 × 克数 ÷ 100 即时重算与常吃库同步
   - 弹窗、Toast 与导航公共渲染
   ========================================================================== */

(function () {
  var STORAGE_KEY = 'tb_prototype_state_v1';

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function getState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.users && parsed.health && parsed.ai) {
          return parsed;
        }
      }
    } catch (e) {
      // localStorage 不可用或解析失败时回退到默认假数据
    }
    var initial = deepClone(window.TB_DEFAULT_STATE);
    saveState(initial);
    return initial;
  }

  function saveState(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      // 忽略写入异常
    }
  }

  function resetState() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) {}
    var initial = deepClone(window.TB_DEFAULT_STATE);
    saveState(initial);
    toast('已重置原型数据');
    setTimeout(function () {
      window.location.reload();
    }, 350);
  }

  function getTodayStr() {
    return window.TB_BASE_TODAY || '2026-11-28';
  }

  function getCurrentUser(state) {
    var st = state || getState();
    var uid = st.currentUserId || 1;
    for (var i = 0; i < st.users.length; i++) {
      if (st.users[i].id === uid) {
        return st.users[i];
      }
    }
    return st.users[0];
  }

  // 根据生日字符串计算周岁（以基准日 2026-11-28 计算）
  function calcAgeFromBirthday(birthdayStr) {
    if (!birthdayStr) return 30;
    var parts = String(birthdayStr).split('-');
    var birthYear = Number(parts[0]);
    var birthMonth = Number(parts[1] || 1);
    var birthDay = Number(parts[2] || 1);
    if (!birthYear || isNaN(birthYear)) return 30;

    var refParts = getTodayStr().split('-');
    var refYear = Number(refParts[0]);
    var refMonth = Number(refParts[1]);
    var refDay = Number(refParts[2]);

    var age = refYear - birthYear;
    if (refMonth < birthMonth || (refMonth === birthMonth && refDay < birthDay)) {
      age -= 1;
    }
    return Math.max(10, Math.min(100, age));
  }

  var ACTIVITY_MAP = {
    sedentary: { label: '久坐不动', desc: '办公室工作，几乎不运动', factor: 1.2 },
    light: { label: '轻度活动', desc: '每周轻量运动 1–3 天或日常走动较多', factor: 1.375 },
    moderate: { label: '中度活动', desc: '每周中等强度运动 3–5 天', factor: 1.55 },
    high: { label: '高强度活动', desc: '每周高强度训练 6–7 天或体力劳动', factor: 1.725 }
  };

  /**
   * 按设计文档第 3 节公式真实计算热量预算、三大营养素目标、喝水目标
   * 公式：
   * - BMR (Mifflin-St Jeor)：男 10×体重 + 6.25×身高 − 5×年龄 + 5；女 10×体重 + 6.25×身高 − 5×年龄 − 161
   * - TDEE = BMR × 活动系数 (久坐 1.2 / 轻度 1.375 / 中度 1.55 / 高强度 1.725)
   * - 每日热量缺口 = 每周减重 kg × 7700 ÷ 7；目标体重 >= 当前体重时缺口为 0（维持）
   * - 每日热量预算 = max(TDEE − 缺口, 下限)，下限：女 1200 kcal、男 1500 kcal
   * - 蛋白质 = 1.2 g × 当前体重；脂肪 = 预算 × 25% ÷ 9；碳水 = 剩余热量 ÷ 4
   * - 喝水目标 = 当前体重 × 30 ml，取整到 50 ml
   */
  function calcHealthPlan(profile) {
    var sex = profile.sex === 'female' ? 'female' : 'male';
    var weight = Number(profile.currentWeightKg) || 80;
    var height = Number(profile.heightCm) || 175;
    var age = (profile.age !== undefined && profile.age !== null && profile.age !== '')
      ? Number(profile.age)
      : calcAgeFromBirthday(profile.birthday);
    var actKey = ACTIVITY_MAP[profile.activityLevel] ? profile.activityLevel : 'light';
    var factor = ACTIVITY_MAP[actKey].factor;
    var targetWeight = Number(profile.targetWeightKg) || weight;
    var weeklyRate = Number(profile.weeklyRateKg) || 0.5;

    // 1. 基础代谢 BMR
    var bmrRaw = 10 * weight + 6.25 * height - 5 * age + (sex === 'male' ? 5 : -161);
    var bmr = Math.round(bmrRaw * 100) / 100;

    // 2. 每日总消耗 TDEE
    var tdeeRaw = bmr * factor;
    var tdee = Math.floor(tdeeRaw);

    // 3. 每日热量缺口
    var isMaintain = targetWeight >= weight;
    var deficit = isMaintain ? 0 : Math.round((weeklyRate * 7700) / 7);

    // 4. 每日热量预算（含男 1500 / 女 1200 下限）
    var minKcal = sex === 'male' ? 1500 : 1200;
    var rawBudget = tdee - deficit;
    var hitFloor = rawBudget < minKcal;
    var autoBudget = Math.max(rawBudget, minKcal);

    // 检查是否存在手动覆盖
    var hasBudgetOverride = profile.kcalBudgetOverride !== null &&
                            profile.kcalBudgetOverride !== undefined &&
                            profile.kcalBudgetOverride !== '' &&
                            Number(profile.kcalBudgetOverride) > 0;
    var effectiveBudget = hasBudgetOverride ? Math.round(Number(profile.kcalBudgetOverride)) : autoBudget;

    // 5. 三大营养素目标（基于生效预算和当前体重）
    var proteinG = Math.round(1.2 * weight * 10) / 10;
    var proteinKcal = proteinG * 4;
    var fatKcal = effectiveBudget * 0.25;
    var fatG = Math.round(fatKcal / 9);
    var remainingKcal = Math.max(0, effectiveBudget - proteinKcal - fatKcal);
    var carbG = Math.round(remainingKcal / 4);

    // 6. 喝水目标（30ml/kg 取整到 50ml）
    var autoWaterMl = Math.round((weight * 30) / 50) * 50;
    var hasWaterOverride = profile.waterGoalOverride !== null &&
                           profile.waterGoalOverride !== undefined &&
                           profile.waterGoalOverride !== '' &&
                           Number(profile.waterGoalOverride) > 0;
    var effectiveWaterMl = hasWaterOverride ? Math.round(Number(profile.waterGoalOverride)) : autoWaterMl;

    return {
      sex: sex,
      age: age,
      weight: weight,
      height: height,
      activityLevel: actKey,
      activityLabel: ACTIVITY_MAP[actKey].label,
      activityFactor: factor,
      targetWeight: targetWeight,
      weeklyRate: weeklyRate,
      isMaintain: isMaintain,
      bmr: bmr,
      tdee: tdee,
      deficit: deficit,
      minKcal: minKcal,
      hitFloor: hitFloor,
      autoBudget: autoBudget,
      hasBudgetOverride: hasBudgetOverride,
      effectiveBudget: effectiveBudget,
      proteinG: proteinG,
      fatG: fatG,
      carbG: carbG,
      autoWaterMl: autoWaterMl,
      hasWaterOverride: hasWaterOverride,
      effectiveWaterMl: effectiveWaterMl
    };
  }

  // 单项食物按克数重算热量与三大营养素：每100g值 × 克数 ÷ 100
  function calcFoodNutrition(item) {
    var g = Math.max(0, Number(item.grams) || 0);
    var ratio = g / 100;
    var k100 = Math.max(0, Number(item.kcalPer100g) || 0);
    var p100 = Math.max(0, Number(item.proteinPer100g) || 0);
    var c100 = Math.max(0, Number(item.carbPer100g) || 0);
    var f100 = Math.max(0, Number(item.fatPer100g) || 0);

    return {
      grams: g,
      kcal: Math.round(k100 * ratio),
      protein: Number((p100 * ratio).toFixed(1)),
      carb: Number((c100 * ratio).toFixed(1)),
      fat: Number((f100 * ratio).toFixed(1))
    };
  }

  // 汇总某日所有餐食摄入
  function getDayIntake(state, dateStr) {
    var st = state || getState();
    var targetDate = dateStr || getTodayStr();
    var meals = (st.health && st.health.meals) ? st.health.meals : [];

    var totalKcal = 0;
    var totalProtein = 0;
    var totalCarb = 0;
    var totalFat = 0;
    var byType = {
      breakfast: [],
      lunch: [],
      dinner: [],
      snack: []
    };

    for (var i = 0; i < meals.length; i++) {
      var meal = meals[i];
      if (meal.date !== targetDate) continue;
      var mealKcal = 0;
      var mealProtein = 0;
      var mealCarb = 0;
      var mealFat = 0;
      var items = meal.items || [];
      for (var j = 0; j < items.length; j++) {
        var n = calcFoodNutrition(items[j]);
        mealKcal += n.kcal;
        mealProtein += n.protein;
        mealCarb += n.carb;
        mealFat += n.fat;
      }
      var enrichedMeal = Object.assign({}, meal, {
        totalKcal: mealKcal,
        totalProtein: Number(mealProtein.toFixed(1)),
        totalCarb: Number(mealCarb.toFixed(1)),
        totalFat: Number(mealFat.toFixed(1))
      });
      if (byType[meal.mealType]) {
        byType[meal.mealType].push(enrichedMeal);
      } else {
        byType.snack.push(enrichedMeal);
      }
      totalKcal += mealKcal;
      totalProtein += mealProtein;
      totalCarb += mealCarb;
      totalFat += mealFat;
    }

    return {
      date: targetDate,
      kcal: Math.round(totalKcal),
      protein: Number(totalProtein.toFixed(1)),
      carb: Number(totalCarb.toFixed(1)),
      fat: Number(totalFat.toFixed(1)),
      byType: byType
    };
  }

  // 汇总某日喝水记录
  function getDayWater(state, dateStr) {
    var st = state || getState();
    var targetDate = dateStr || getTodayStr();
    var logs = (st.health && st.health.waterLogs) ? st.health.waterLogs : [];
    var dayLogs = [];
    var totalMl = 0;
    for (var i = 0; i < logs.length; i++) {
      if (logs[i].date === targetDate) {
        dayLogs.push(logs[i]);
        totalMl += Number(logs[i].ml) || 0;
      }
    }
    return {
      date: targetDate,
      totalMl: totalMl,
      logs: dayLogs
    };
  }

  // 获取最新体重
  function getLatestWeight(state) {
    var st = state || getState();
    var weights = (st.health && st.health.weights) ? st.health.weights : [];
    if (weights.length > 0) {
      var sorted = weights.slice().sort(function (a, b) {
        return a.date.localeCompare(b.date);
      });
      return Number(sorted[sorted.length - 1].weightKg);
    }
    return Number(st.health.profile.currentWeightKg) || 80.0;
  }

  // 轻量 Toast 提示
  function toast(message) {
    var container = document.getElementById('tb-toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'tb-toast-container';
      container.className = 'toast-container';
      document.body.appendChild(container);
    }
    var item = document.createElement('div');
    item.className = 'toast-msg';
    item.textContent = message;
    container.appendChild(item);
    setTimeout(function () {
      if (item.parentNode) {
        item.parentNode.removeChild(item);
      }
    }, 2200);
  }

  // 弹窗开关
  function openModal(modalId) {
    var el = document.getElementById(modalId);
    if (el) {
      el.classList.add('open');
    }
  }

  function closeModal(modalId) {
    var el = document.getElementById(modalId);
    if (el) {
      el.classList.remove('open');
    }
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatNumber(num) {
    var n = Number(num) || 0;
    return n.toLocaleString('zh-CN');
  }

  // 点击遮罩关闭弹窗
  document.addEventListener('click', function (e) {
    if (e.target && e.target.classList && e.target.classList.contains('modal-backdrop')) {
      e.target.classList.remove('open');
    }
    var closeBtn = e.target.closest ? e.target.closest('[data-close-modal]') : null;
    if (closeBtn) {
      var targetId = closeBtn.getAttribute('data-close-modal');
      if (targetId) closeModal(targetId);
    }
  });

  window.TB = {
    STORAGE_KEY: STORAGE_KEY,
    ACTIVITY_MAP: ACTIVITY_MAP,
    getState: getState,
    saveState: saveState,
    resetState: resetState,
    getTodayStr: getTodayStr,
    getCurrentUser: getCurrentUser,
    calcAgeFromBirthday: calcAgeFromBirthday,
    calcHealthPlan: calcHealthPlan,
    calcFoodNutrition: calcFoodNutrition,
    getDayIntake: getDayIntake,
    getDayWater: getDayWater,
    getLatestWeight: getLatestWeight,
    toast: toast,
    openModal: openModal,
    closeModal: closeModal,
    escapeHtml: escapeHtml,
    formatNumber: formatNumber
  };
})();
