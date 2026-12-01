/* 原型公共脚本：导航栏滚动、下拉菜单、底部面板 */
(function () {

  // 餐次 → 线条图标；菜品 → 碗形图标 + 按名称固定的色调
  window.MEAL_ICON = { '早餐': 'sunrise', '午餐': 'sun', '晚餐': 'moon', '加餐': 'cup' };
  window.dishTone = function (name) { var h = 0; for (var i = 0; i < name.length; i++) h += name.charCodeAt(i); return ' t' + (h % 4); };
  // 导航栏：滚过页头后显示毛玻璃和小标题
  var nav = document.querySelector('.navbar');
  if (nav) {
    var onScroll = function () { nav.classList.toggle('scrolled', window.scrollY > 36); };
    addEventListener('scroll', onScroll, { passive: true }); onScroll();
  }

  // 遮罩：点击关闭所有菜单和面板
  var mask = document.createElement('div');
  mask.className = 'mask';
  document.body.appendChild(mask);
  function closeAll() {
    document.querySelectorAll('.menu.show,.sheet.show').forEach(function (el) { el.classList.remove('show'); });
    mask.classList.remove('show');
  }
  mask.addEventListener('click', closeAll);
  addEventListener('keydown', function (e) { if (e.key === 'Escape') closeAll(); });

  // 下拉菜单：<button data-menu="菜单id">，菜单贴着按钮右下方弹出
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-menu]');
    if (!t) return;
    var m = document.getElementById(t.dataset.menu);
    var r = t.getBoundingClientRect();
    m.style.top = (r.bottom + 8) + 'px';
    m.style.right = Math.max(8, innerWidth - r.right) + 'px';
    m.classList.add('show'); mask.classList.add('show');
    mask.style.background = 'transparent';
  });

  // 面板：<button data-sheet="面板id">，[data-close] 关闭
  window.openSheet = function (id) {
    mask.style.background = '';
    document.querySelectorAll('.menu.show').forEach(function (m) { m.classList.remove('show'); });
    document.getElementById(id).classList.add('show'); mask.classList.add('show');
  };
  window.closeSheet = closeAll;
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-sheet]');
    if (t) { e.preventDefault(); openSheet(t.dataset.sheet); }
    if (e.target.closest('[data-close]')) closeAll();
  });


  // 记录面板：底部中间按钮 / 侧栏「记录」按钮共用
  var REC = [
    ['meal.html?mode=photo', '拍照记一餐', '<path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>', 'main'],
    ['meal.html?mode=text', '说或写', '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>', ''],
    ['meal.html?mode=dish', '我的菜品', '<path d="M3.5 11h17a8.5 8.5 0 0 1-17 0z"/><path d="M8 20h8"/>', ''],
    ['index.html?sheet=weight', '记体重', '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M9 10a3 3 0 0 1 6 0"/>', ''],
    ['data.html?sheet=manual', '血压血糖', '<path d="M3 12h4l3-7 4 14 3-7h4"/>', ''],
    ['import.html', '导入数据', '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M4 15l4.5-4 4 3.5L15 12l5 4"/>', '']
  ];
  if (document.querySelector('[data-record]')) {
    var rs = document.createElement('div');
    rs.className = 'sheet'; rs.id = 'recordSheet';
    rs.innerHTML = '<div class="grabber"></div><div class="sh-head"><span></span><h3>记录</h3><button class="text-btn" data-close>取消</button></div><div class="rec-grid">' +
      REC.map(function (r) { return '<a class="' + r[3] + '" href="' + r[0] + '"><span class="ri"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + r[2] + '</svg></span>' + r[1] + '</a>'; }).join('') + '</div>';
    document.body.appendChild(rs);
    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-record]')) { e.preventDefault(); openSheet('recordSheet'); }
    });
  }

  // 进度条入场动画：<i data-w="60">
  setTimeout(function () {
    document.querySelectorAll('.bar>i[data-w]').forEach(function (b) { b.style.width = Math.min(+b.dataset.w, 100) + '%'; });
  }, 60);
})();
