/* LumenOS · 桌面外壳与窗口管理器
   负责：开机/锁屏/关机、顶栏/Dock/概览、窗口合成、对话框、通知与快捷键。 */
(function (global) {
  'use strict';
  var L = global.Lumen;
  var FS = L.FS;
  var apps = L.apps;
  var ic = L.icon, setIcon = L.setIcon, esc = L.ui.esc;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var STATE_KEY = 'lumenos.state.v1';
  var DEFAULTS = {
    theme: 'dark', wallpaper: 'aurora', accent: '#8b7cff', blur: true,
    reduceMotion: false, showSeconds: false, volume: 62, brightness: 100,
    wifi: true, bluetooth: false, dnd: false, dockAutoHide: true
  };
  var state = Object.assign({}, DEFAULTS);
  try { Object.assign(state, JSON.parse(global.localStorage.getItem(STATE_KEY)) || {}); } catch (e) { /* noop */ }
  var stateListeners = [];
  function saveState() { try { localStorage.setItem(STATE_KEY, JSON.stringify(state)); } catch (e) { /* noop */ } }
  function emitState() { saveState(); stateListeners.forEach(function (f) { try { f(); } catch (e) { /* noop */ } }); }
  /* 顶栏网络图标 —— 完全由浏览器真实网络状态驱动 */
  function updateNetIcon() {
    if (!L.Net) return;
    var s = L.Net.snapshot();
    var name = !s.online ? 'wifi-off' : (s.type === 'cellular' ? 'network' : 'wifi');
    setIcon('#icon-net', name, 16);
    var btn = $('#btn-status');
    if (btn) btn.title = '网络：' + (s.online ? (L.Net.label(s.type) || '已联网') : '离线');
  }

  function applyState() {
    document.body.className = 'theme-' + state.theme + ' wallpaper-' + state.wallpaper +
      (state.blur ? ' fx-blur' : ' no-blur') + (state.reduceMotion ? ' no-motion' : '');
    document.documentElement.style.setProperty('--accent', state.accent);
    document.documentElement.style.setProperty('--accent-soft', state.accent + '2e');
    document.documentElement.style.setProperty('--logo-hole', state.theme === 'dark' ? '#12141d' : '#f6f7fb');
    var d = $('#desktop');
    if (d) d.style.filter = state.brightness < 100 ? 'brightness(' + (state.brightness / 100).toFixed(2) + ')' : '';
    setIcon('#icon-vol', state.volume === 0 ? 'volume-off' : 'volume', 16);
    updateNetIcon();
    updateClock();
    emitState();
  }

  var OS = L.OS = {
    state: state, bootTime: Date.now(),
    onStateChange: function (fn) { stateListeners.push(fn); return function () {
      var i = stateListeners.indexOf(fn); if (i >= 0) stateListeners.splice(i, 1);
    }; },
    setTheme: function (v) { state.theme = v === 'light' ? 'light' : 'dark'; applyState(); },
    setWallpaper: function (v) { state.wallpaper = v; applyState(); },
    setAccent: function (v) { state.accent = v; applyState(); },
    setOption: function (k, v) { state[k] = !!v; applyState(); },
    resetState: function () { Object.assign(state, DEFAULTS); applyState(); }
  };

  /* ================= 时钟 / 日历 ================= */
  var WEEK = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  var WEEK_S = ['日', '一', '二', '三', '四', '五', '六'];
  function two(n) { return String(n).padStart(2, '0'); }
  function updateClock() {
    var d = new Date();
    var t = two(d.getHours()) + ':' + two(d.getMinutes()) + (state.showSeconds ? ':' + two(d.getSeconds()) : '');
    var text = (d.getMonth() + 1) + '月' + d.getDate() + '日  周' + WEEK_S[d.getDay()] + '  ' + t;
    var el = $('#clock-text'); if (el) el.textContent = text;
    var wt = $('#dw-time'); if (wt) wt.textContent = two(d.getHours()) + ':' + two(d.getMinutes());
    var wd = $('#dw-date'); if (wd) wd.textContent = (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + WEEK[d.getDay()];
    var lt = $('#lock-time'); if (lt) lt.textContent = two(d.getHours()) + ':' + two(d.getMinutes());
    var ld = $('#lock-date'); if (ld) ld.textContent = (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + WEEK[d.getDay()];
    var cd = $('#cal-date'); if (cd) cd.textContent = d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日 · ' + WEEK[d.getDay()];
  }
  function renderCalendar() {
    var d = new Date(), y = d.getFullYear(), m = d.getMonth();
    var first = new Date(y, m, 1).getDay();
    var days = new Date(y, m + 1, 0).getDate();
    var prevDays = new Date(y, m, 0).getDate();
    var html = WEEK_S.map(function (w) { return '<span class="cal-wd">' + w + '</span>'; }).join('');
    for (var i = 0; i < 42; i++) {
      var num, cls = 'cal-day';
      if (i < first) { num = prevDays - first + 1 + i; cls += ' other'; }
      else if (i >= first + days) { num = i - first - days + 1; cls += ' other'; }
      else { num = i - first + 1; if (num === d.getDate()) cls += ' today'; }
      html += '<span class="' + cls + '">' + num + '</span>';
    }
    $('#cal-grid').innerHTML = html;
  }

  /* ================= 通知 ================= */
  var notifications = [];
  function renderNotifications() {
    var box = $('#notification-list');
    if (!box) return;
    box.innerHTML = notifications.length ? notifications.slice().reverse().map(function (n) {
      return '<div class="notif-item"><span class="notif-ic">' + ic(n.icon || 'bell', 17) + '</span>' +
        '<div><b>' + esc(n.title) + '</b>' + (n.body ? '<span>' + esc(n.body) + '</span>' : '') +
        '<small>' + n.time + '</small></div></div>';
    }).join('') : '<div class="notif-empty">' + ic('bell', 24) + '<span>暂无通知</span><small>系统消息会显示在这里</small></div>';
  }
  OS.notify = function (title, body, icon) {
    var now = new Date();
    var n = { title: title || '通知', body: body || '', icon: icon || 'info', time: two(now.getHours()) + ':' + two(now.getMinutes()) };
    notifications.push(n);
    if (notifications.length > 30) notifications.shift();
    renderNotifications();
    var toast = document.createElement('div');
    toast.className = 'toast';
    toast.innerHTML = '<span class="toast-ic">' + ic(n.icon, 19) + '</span><div><b>' + esc(n.title) + '</b>' +
      (n.body ? '<span>' + esc(n.body) + '</span>' : '') + '</div><button class="toast-x">' + ic('x', 14) + '</button>';
    $('#toasts').appendChild(toast);
    requestAnimationFrame(function () { toast.classList.add('show'); });
    var timer = setTimeout(close, 4200);
    function close() { clearTimeout(timer); toast.classList.remove('show'); setTimeout(function () { toast.remove(); }, 260); }
    toast.querySelector('.toast-x').addEventListener('click', close);
  };

  /* ================= 右键菜单 ================= */
  var menuEl = $('#context-menu');
  function hideMenu() { menuEl.classList.add('hidden'); menuEl.innerHTML = ''; }
  OS.contextMenu = function (x, y, items) {
    hideMenu(); closePanels();
    menuEl.innerHTML = items.map(function (it) {
      if (it.divider) return '<div class="ctx-divider"></div>';
      return '<button class="ctx-item' + (it.danger ? ' danger' : '') + '">' + ic(it.icon || 'file', 16) +
        '<span>' + esc(it.label) + '</span>' + (it.hint ? '<kbd>' + esc(it.hint) + '</kbd>' : '') + '</button>';
    }).join('');
    menuEl.classList.remove('hidden');
    menuEl.style.left = '0px'; menuEl.style.top = '0px';
    var r = menuEl.getBoundingClientRect();
    menuEl.style.left = Math.min(x, global.innerWidth - r.width - 10) + 'px';
    menuEl.style.top = Math.min(y, global.innerHeight - r.height - 10) + 'px';
    $$('.ctx-item', menuEl).forEach(function (btn, i) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation(); hideMenu();
        var it = items.filter(function (n) { return !n.divider; })[i];
        if (it && it.action) it.action();
      });
    });
  };

  /* ================= 对话框 ================= */
  var dialogLayer = null;
  function closeDialog(value) {
    if (!dialogLayer) return;
    dialogLayer.classList.add('closing');
    var l = dialogLayer; dialogLayer = null;
    setTimeout(function () { l.remove(); }, 180);
    if (l._resolve) l._resolve(value);
  }
  function showDialog(cfg) {
    closeDialog(null);
    return new Promise(function (resolve) {
      var layer = document.createElement('div');
      layer.className = 'dlg-layer';
      layer.innerHTML = '<div class="dlg"><div class="dlg-head">' + ic(cfg.icon || 'info', 19) + '<b>' + esc(cfg.title) + '</b>' +
        '<button class="dlg-x">' + ic('x', 16) + '</button></div>' +
        '<div class="dlg-body">' + cfg.body + '</div>' +
        '<div class="dlg-actions">' +
          (cfg.cancelText === null ? '' : '<button class="dlg-btn" data-r="cancel">' + esc(cfg.cancelText || '取消') + '</button>') +
          (cfg.okText === null ? '' : '<button class="dlg-btn primary" data-r="ok">' + esc(cfg.okText || '确定') + '</button>') +
        '</div></div>';
      document.body.appendChild(layer);
      dialogLayer = layer;
      layer._resolve = resolve;
      requestAnimationFrame(function () { layer.classList.add('show'); });
      layer.addEventListener('mousedown', function (e) { if (e.target === layer) closeDialog(cfg.cancelValue !== undefined ? cfg.cancelValue : null); });
      layer.querySelector('.dlg-x').addEventListener('click', function () { closeDialog(null); });
      $$('[data-r]', layer).forEach(function (b) {
        b.addEventListener('click', function () {
          if (b.dataset.r === 'cancel') closeDialog(cfg.cancelValue !== undefined ? cfg.cancelValue : false);
          else closeDialog(cfg.onOk ? cfg.onOk(layer) : true);
        });
      });
      layer.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') { e.stopPropagation(); closeDialog(cfg.cancelValue !== undefined ? cfg.cancelValue : false); }
        if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
          var ok = layer.querySelector('[data-r="ok"]');
          if (ok) ok.click();
        }
      });
      if (cfg.onOpen) cfg.onOpen(layer);
      var input = layer.querySelector('input');
      if (input) { setTimeout(function () { input.focus(); input.select(); }, 60); }
    });
  }
  OS.prompt = function (title, value, label) {
    return showDialog({ title: title, icon: 'edit',
      body: '<div class="dlg-label">' + esc(label || '请输入名称') + '</div><input class="dlg-input" value="' + esc(value || '') + '" spellcheck="false">',
      onOk: function (l) { return $('.dlg-input', l).value.trim() || null; },
      onOpen: function (l) { $('.dlg-input', l).addEventListener('keydown', function (e) { e.stopPropagation(); }); }
    });
  };
  OS.confirm = function (title, text, okText) {
    return showDialog({ title: title, icon: 'alert', okText: okText || '确定',
      body: '<div class="dlg-text">' + esc(text) + '</div>', onOk: function () { return true; }, cancelValue: false });
  };
  OS.alert = function (title, html, icon) {
    return showDialog({ title: title, icon: icon || 'info', okText: '关闭', cancelText: null, body: html });
  };
  OS.filePicker = function (cb) {
    var files = FS.findAll('').filter(function (n) { return n.type === 'file'; });
    var body = '<div class="dlg-label">选择要打开的文件</div><input class="dlg-input" id="fp-search" placeholder="搜索文件名…" spellcheck="false">' +
      '<div class="fp-list" id="fp-list"></div>';
    showDialog({ title: '打开文件', icon: 'folder-open', okText: null, body: body,
      onOpen: function (l) {
        var list = $('#fp-list', l), input = $('#fp-search', l);
        function draw() {
          var q = input.value.trim().toLowerCase();
          var hits = files.filter(function (f) { return f.path.toLowerCase().indexOf(q) >= 0; }).slice(0, 60);
          list.innerHTML = hits.length ? hits.map(function (f) {
            return '<button class="fp-item" data-p="' + esc(f.path) + '">' + ic(L.fileIcon(f.name, false), 16) +
              '<span>' + esc(f.name) + '</span><small>' + esc(FS.dirname(f.path)) + '</small></button>';
          }).join('') : '<div class="fp-none">没有匹配的文件</div>';
          $$('.fp-item', list).forEach(function (b) {
            b.addEventListener('click', function () { cb(b.dataset.p); closeDialog(true); });
          });
        }
        input.addEventListener('input', draw);
        draw();
      }
    });
  };
  OS.copyText = function (text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text);
      else {
        var ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta);
        ta.select(); document.execCommand('copy'); ta.remove();
      }
    } catch (e) { /* 剪贴板不可用时静默 */ }
  };

  /* ================= 窗口管理 ================= */
  var windows = [];
  var zCounter = 100, winSeq = 0, activeWin = null;
  var currentWorkspace = 1, WORKSPACE_COUNT = 3;
  var layer = $('#windows-layer');

  function visibleInWorkspace(w) { return w.workspace === currentWorkspace; }
  function updateDock() {
    $$('#dock .dock-item').forEach(function (b) {
      var id = b.dataset.app;
      var running = windows.some(function (w) { return w.appId === id; });
      b.classList.toggle('running', running);
      b.classList.toggle('focused', !!(activeWin && activeWin.appId === id && !activeWin.minimized));
    });
  }
  function renderWorkspaces() {
    $('#workspaces').innerHTML = Array.from({ length: WORKSPACE_COUNT }, function (_, i) {
      var n = i + 1;
      var count = windows.filter(function (w) { return w.workspace === n; }).length;
      return '<button class="ws-dot' + (n === currentWorkspace ? ' active' : '') + (count ? ' has-win' : '') +
        '" data-ws="' + n + '" title="工作区 ' + n + '"></button>';
    }).join('');
  }
  function switchWorkspace(n) {
    currentWorkspace = n;
    windows.forEach(function (w) { w.el.classList.toggle('other-workspace', !visibleInWorkspace(w)); });
    renderWorkspaces();
    OS.notify('工作区 ' + n, '已切换到工作区 ' + n, 'grid');
  }

  function focusWindow(idOrWin) {
    var w = typeof idOrWin === 'object' ? idOrWin : windows.filter(function (x) { return x.id === idOrWin; })[0];
    if (!w) return;
    if (w.minimized) { w.minimized = false; w.el.classList.remove('minimized'); }
    if (!visibleInWorkspace(w)) { currentWorkspace = w.workspace; windows.forEach(function (x) {
      x.el.classList.toggle('other-workspace', !visibleInWorkspace(x));
    }); renderWorkspaces(); }
    w.el.style.zIndex = ++zCounter;
    windows.forEach(function (x) { x.el.classList.toggle('active', x === w); });
    activeWin = w;
    updateDock();
    if (w.instance && w.instance.focus) setTimeout(function () { try { w.instance.focus(); } catch (e) { /* noop */ } }, 10);
  }
  OS.focusWindow = focusWindow;

  function closeWindow(idOrWin) {
    var w = typeof idOrWin === 'object' ? idOrWin : windows.filter(function (x) { return x.id === idOrWin; })[0];
    if (!w || w.closing) return;
    w.closing = true;
    w.el.classList.add('closing');
    setTimeout(function () {
      if (w.instance && w.instance.destroy) { try { w.instance.destroy(); } catch (e) { /* noop */ } }
      w.el.remove();
      windows = windows.filter(function (x) { return x !== w; });
      if (activeWin === w) {
        activeWin = null;
        var rest = windows.filter(function (x) { return !x.minimized && visibleInWorkspace(x); });
        if (rest.length) focusWindow(rest.sort(function (a, b) { return (+a.el.style.zIndex) - (+b.el.style.zIndex); }).pop());
      }
      updateDock(); renderWorkspaces(); renderOverview();
    }, state.reduceMotion ? 0 : 190);
  }
  OS.closeWindow = closeWindow;

  function minimizeWindow(w) {
    w.minimized = true; w.el.classList.add('minimized'); w.el.classList.remove('active');
    if (activeWin === w) {
      activeWin = null;
      var rest = windows.filter(function (x) { return !x.minimized && visibleInWorkspace(x); });
      if (rest.length) focusWindow(rest.sort(function (a, b) { return (+a.el.style.zIndex) - (+b.el.style.zIndex); }).pop());
    }
    updateDock();
  }
  function toggleMaximize(w) {
    if (w.maximized) {
      w.maximized = false; w.el.classList.remove('maximized');
      if (w.restore) {
        w.el.style.left = w.restore.x + 'px'; w.el.style.top = w.restore.y + 'px';
        w.el.style.width = w.restore.w + 'px'; w.el.style.height = w.restore.h + 'px';
      }
    } else {
      w.restore = { x: parseFloat(w.el.style.left), y: parseFloat(w.el.style.top),
        w: w.el.offsetWidth, h: w.el.offsetHeight };
      w.maximized = true; w.el.classList.add('maximized');
      w.el.style.left = ''; w.el.style.top = ''; w.el.style.width = ''; w.el.style.height = '';
    }
    setIcon($('.win-max-icon', w.el), w.maximized ? 'restore' : 'maximize', 14);
  }

  function makeWindow(app, opts) {
    var id = ++winSeq;
    var vw = global.innerWidth, vh = global.innerHeight;
    var w = Math.min(app.width, vw - 40), hh = Math.min(app.height, vh - 120);
    var n = windows.filter(function (x) { return visibleInWorkspace(x); }).length;
    var x = Math.max(24, Math.min(vw - w - 24, (vw - w) / 2 - 90 + (n % 6) * 32));
    var y = Math.max(44, Math.min(vh - hh - 80, 66 + (n % 6) * 30));
    var el = document.createElement('section');
    el.className = 'window';
    el.dataset.win = id;
    el.style.cssText = 'left:' + x + 'px;top:' + y + 'px;width:' + w + 'px;height:' + hh + 'px;z-index:' + (++zCounter);
    el.innerHTML = '<div class="win-titlebar">' +
      '<div class="win-title-left"><span class="win-icon">' + appIcon(app, 16, true) + '</span><span class="win-title-text">' + esc(opts.title || app.name) + '</span></div>' +
      '<div class="win-actions">' +
        '<button class="win-btn" data-wa="min" title="最小化">' + ic('minus', 15) + '</button>' +
        '<button class="win-btn" data-wa="max" title="最大化"><span class="win-max-icon">' + ic('maximize', 14) + '</span></button>' +
        '<button class="win-btn close" data-wa="close" title="关闭">' + ic('x', 15) + '</button>' +
      '</div></div><div class="win-body"></div>' +
      ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].map(function (d) {
        return '<div class="win-resize" data-dir="' + d + '"></div>';
      }).join('');
    var win = {
      id: id, appId: app.id, el: el, app: app, opts: opts, title: opts.title || app.name,
      minimized: false, maximized: false, closing: false, workspace: currentWorkspace, instance: null,
      setTitle: function (t) { win.title = t; $('.win-title-text', el).textContent = t; },
      close: function () { closeWindow(win); }, focus: function () { focusWindow(win); }
    };
    layer.appendChild(el);

    /* 事件 */
    el.addEventListener('pointerdown', function () { if (!win.closing) focusWindow(win); });
    $$('.win-btn', el).forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        var a = b.dataset.wa;
        if (a === 'close') closeWindow(win);
        else if (a === 'min') minimizeWindow(win);
        else if (a === 'max') toggleMaximize(win);
      });
    });
    var bar = $('.win-titlebar', el);
    bar.addEventListener('dblclick', function (e) { if (!e.target.closest('.win-btn')) toggleMaximize(win); });
    bar.addEventListener('pointerdown', function (e) {
      if (e.target.closest('.win-btn') || e.button !== 0) return;
      if (win.maximized) return;
      var sx = e.clientX, sy = e.clientY;
      var ox = parseFloat(el.style.left), oy = parseFloat(el.style.top);
      bar.setPointerCapture(e.pointerId);
      function move(ev) {
        var nx = Math.max(-el.offsetWidth + 120, Math.min(global.innerWidth - 80, ox + ev.clientX - sx));
        var ny = Math.max(34, Math.min(global.innerHeight - 50, oy + ev.clientY - sy));
        el.style.left = nx + 'px'; el.style.top = ny + 'px';
      }
      function up() { bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', up); }
      bar.addEventListener('pointermove', move); bar.addEventListener('pointerup', up);
      e.preventDefault();
    });
    $$('.win-resize', el).forEach(function (hd) {
      hd.addEventListener('pointerdown', function (e) {
        if (win.maximized || e.button !== 0) return;
        e.stopPropagation(); e.preventDefault();
        var dir = hd.dataset.dir;
        var sx = e.clientX, sy = e.clientY;
        var r = { x: parseFloat(el.style.left), y: parseFloat(el.style.top), w: el.offsetWidth, h: el.offsetHeight };
        var minW = app.minW || 320, minH = app.minH || 240;
        hd.setPointerCapture(e.pointerId);
        function move(ev) {
          var dx = ev.clientX - sx, dy = ev.clientY - sy;
          var nx = r.x, ny = r.y, nw = r.w, nh = r.h;
          if (dir.indexOf('e') >= 0) nw = Math.max(minW, Math.min(global.innerWidth - r.x - 8, r.w + dx));
          if (dir.indexOf('s') >= 0) nh = Math.max(minH, Math.min(global.innerHeight - r.y - 60, r.h + dy));
          if (dir.indexOf('w') >= 0) { nw = Math.max(minW, Math.min(r.x + r.w - 8, r.w - dx)); nx = r.x + r.w - nw; }
          if (dir.indexOf('n') >= 0) { nh = Math.max(minH, Math.min(r.y + r.h - 34, r.h - dy)); ny = r.y + r.h - nh; }
          el.style.left = nx + 'px'; el.style.top = ny + 'px'; el.style.width = nw + 'px'; el.style.height = nh + 'px';
        }
        function up() { hd.removeEventListener('pointermove', move); hd.removeEventListener('pointerup', up); }
        hd.addEventListener('pointermove', move); hd.addEventListener('pointerup', up);
      });
    });
    return win;
  }

  OS.openApp = function (appId, opts) {
    var app = apps[appId];
    if (!app) { OS.notify('无法启动', '未知应用: ' + appId, 'alert'); return null; }
    if (L.Store && !L.Store.isInstalled(appId)) {
      OS.confirm('还没有安装', '「' + app.name + '」还没有安装。\n\n要打开应用市场下载吗？').then(function (ok) {
        if (ok) OS.openApp('store', { focus: appId });
      });
      return null;
    }
    closeOverview(); closePanels();
    opts = opts || {};
    var win = makeWindow(app, opts);
    windows.push(win);
    var instance;
    try { instance = app.create(win, opts); }
    catch (e) {
      $('.win-body', win.el).innerHTML = '<div class="app-error">' + ic('alert', 30) +
        '<b>应用启动失败</b><span>' + esc(e.message) + '</span></div>';
      instance = { el: $('.win-body', win.el).firstElementChild };
    }
    if (instance.el && instance.el.parentElement !== $('.win-body', win.el)) $('.win-body', win.el).appendChild(instance.el);
    win.instance = instance;
    /* 标题以应用内部 setTitle 为准（makeWindow 已用 app.name / opts.title 兜底） */
    win.el.classList.add('opening');
    requestAnimationFrame(function () { requestAnimationFrame(function () { win.el.classList.remove('opening'); }); });
    focusWindow(win);
    renderWorkspaces(); updateDock();
    return win;
  };

  OS.openPath = function (p) {
    p = FS.normalize(p);
    if (!FS.exists(p)) { OS.notify('无法打开', p + ' 不存在', 'alert'); return; }
    if (FS.isDir(p)) return OS.openApp('files', { path: p });
    var name = FS.basename(p), ext = (name.split('.').pop() || '').toLowerCase();
    if (ext === 'svg') return OS.openApp('viewer', { path: p });
    if (ext === 'md' || ext === 'markdown') return OS.openApp('mdviewer', { path: p });
    if (L.ui.TEXT_EXT.indexOf(ext) >= 0) return OS.openApp('editor', { path: p });
    OS.openApp('files', { path: FS.dirname(p) });
    OS.notify('无法预览', name + ' 是演示用的二进制占位文件，没有可渲染内容', 'info');
  };

  /* 应用可以提供官方图标（iconSvg），否则回退到内置线性图标。
     iconSvg 一律按"白色单色"理解（放在有彩色底块的 Dock / 概览里）；
     plain=true 表示用在裸背景上（窗口标题栏），此时优先用 iconColor 的彩色原版。 */
  function appIcon(a, size, plain) {
    if (!a) return ic('file', size);
    if (plain && a.iconColor) return a.iconColor(size);
    return a.iconSvg ? a.iconSvg(size) : ic(a.icon, size);
  }
  /* 应用底块配色：app.tone 显式指定优先（官方品牌色），否则按图标名映射 */
  function appTone(a) {
    return (a && a.tone) || TONES[(a && a.icon)] || 'slate';
  }

  /* ================= Dock / 概览 ================= */
  var DOCK_ORDER = ['store', 'files', 'terminal', 'editor', 'vim', 'vscode', 'scratch', 'harness', 'runner', 'vm', 'browser', 'monitor', 'calculator', 'settings', 'about'];
  function renderDock() {
    var html = DOCK_ORDER.filter(function (id) {
      return apps[id] && (!L.Store || L.Store.isInstalled(id));
    }).map(function (id) {
      var a = apps[id];
      var tone = appTone(a);
      return '<button class="dock-item" data-app="' + id + '"><span class="dock-ic tone-' + tone + '">' + appIcon(a, 21) + '</span>' +
        '<span class="dock-tip">' + esc(a.name) + '</span><i class="dock-dot"></i></button>';
    }).join('');
    html += '<div class="dock-sep"></div>' +
      '<button class="dock-item" data-act="overview"><span class="dock-ic tone-slate">' + ic('grid', 19) + '</span><span class="dock-tip">所有应用</span></button>' +
      '<button class="dock-item" data-act="trash"><span class="dock-ic tone-red">' + ic('trash', 20) + '</span><span class="dock-tip">回收站</span></button>';
    $('#dock').innerHTML = html;
    updateDock();
  }
  function dockAction(id, forceNew) {
    var list = windows.filter(function (w) { return w.appId === id; });
    if (!forceNew && list.length) {
      var target = list.filter(function (w) { return visibleInWorkspace(w); }).pop() || list[list.length - 1];
      if (target.minimized) { target.minimized = false; target.el.classList.remove('minimized'); }
      focusWindow(target);
      return;
    }
    OS.openApp(id);
  }

  function renderOverview() {
    if ($('#overview').classList.contains('hidden')) return;
    var q = ($('#ov-search').value || '').trim().toLowerCase();
    var running = windows.filter(function (w) { return visibleInWorkspace(w); });
    $('#ov-running').innerHTML = running.length ? '<div class="ov-run-label">运行中的窗口 · 工作区 ' + currentWorkspace + '</div>' +
      '<div class="ov-chips">' + running.map(function (w) {
        return '<button class="ov-chip" data-win="' + w.id + '">' + appIcon(w.app, 18) + esc(w.title) +
          (w.minimized ? '<small>已最小化</small>' : '') + '</button>';
      }).join('') + '</div>' : '<div class="ov-run-empty">当前工作区没有打开的窗口</div>';
    var all = Object.keys(apps).map(function (k) { return apps[k]; }).filter(function (a) { return a.id !== 'viewer'; });
    all = all.filter(function (a) { return !q || (a.name + a.en + a.desc + a.id).toLowerCase().indexOf(q) >= 0; })
      .sort(function (a, b) { return (a.order || 99) - (b.order || 99); });
    var have = all.filter(function (a) { return !L.Store || L.Store.isInstalled(a.id); });
    var miss = all.filter(function (a) { return L.Store && !L.Store.isInstalled(a.id); });
    function ovCard(a) {
      return '<button class="ov-app" data-app="' + a.id + '"><span class="ov-app-ic tone-' + appTone(a) + '">' + appIcon(a, 30) + '</span>' +
        '<b>' + esc(a.name) + '</b><small>' + esc(a.desc) + '</small></button>';
    }
    var html = '';
    if (have.length) html += '<div class="ov-sec">已安装 · ' + have.length + '</div>' + have.map(ovCard).join('');
    if (miss.length) {
      html += '<div class="ov-sec">待下载 · ' + miss.length + ' <button class="ov-sec-btn" data-app="store">打开应用市场</button></div>';
      html += miss.map(function (a) {
        return '<button class="ov-app dim" data-app="' + a.id + '"><span class="ov-app-ic tone-slate">' + appIcon(a, 30) + '</span>' +
          '<b>' + esc(a.name) + '</b><small>未安装 · 点击下载</small></button>';
      }).join('');
    }
    $('#ov-grid').innerHTML = html || '<div class="ov-empty">' + ic('search', 34) + '没有找到「' + esc(q) + '」相关的应用</div>';
  }
  function openOverview() {
    closePanels(); hideMenu();
    $('#overview').classList.remove('hidden');
    document.body.classList.add('overview-open');
    $('#ov-search').value = '';
    renderOverview();
    setTimeout(function () { $('#ov-search').focus(); }, 60);
  }
  function closeOverview() {
    $('#overview').classList.add('hidden');
    document.body.classList.remove('overview-open');
  }
  OS.refreshLaunchers = function () { renderDock(); renderOverview(); };
  OS.openOverview = openOverview;
  OS.closeOverview = closeOverview;

  function closePanels() {
    $('#quick-settings').classList.add('hidden');
    $('#calendar-panel').classList.add('hidden');
    $$('.top-status, .top-clock').forEach(function (b) { b.classList.remove('open'); });
  }
  OS.closePanels = closePanels;

  function renderQuickSettings() {
    var qs = $('#qs-toggles');
    var net = L.Net ? L.Net.snapshot() : { online: true, type: '' };
    var netLabel = net.online ? (L.Net.label(net.type) || '已联网') : '网络已断开';
    var toggles = [
      { k: 'net', label: netLabel, icon: net.online ? 'wifi' : 'wifi-off', on: net.online },
      { k: 'theme', label: '深色模式', icon: 'moon', on: state.theme === 'dark' },
      { k: 'dnd', label: '勿扰模式', icon: 'bell', on: state.dnd }
    ];
    qs.innerHTML = toggles.map(function (t) {
      return '<button class="qs-toggle' + (t.on ? ' on' : '') + '" data-t="' + t.k + '"' +
        (t.k === 'net' ? ' title="打开网络面板"' : '') + '>' + ic(t.icon, 19) + '<span>' + t.label + '</span></button>';
    }).join('');
    $('#qs-volume').value = state.volume;
    $('#qs-brightness').value = state.brightness;
    $('.qs-battery').textContent = net.online ? '在线' : '离线';
    $('.qs-battery').title = '来自 navigator.onLine 的真实状态';
  }
  function togglePanel(which) {
    var target = which === 'qs' ? $('#quick-settings') : $('#calendar-panel');
    var other = which === 'qs' ? $('#calendar-panel') : $('#quick-settings');
    var wasOpen = !target.classList.contains('hidden');
    closePanels();
    if (wasOpen) return;
    other.classList.add('hidden');
    target.classList.remove('hidden');
    (which === 'qs' ? $('#btn-status') : $('#btn-clock')).classList.add('open');
    if (which === 'qs') renderQuickSettings(); else { updateClock(); renderCalendar(); renderNotifications(); }
  }

  /* ================= 桌面图标 ================= */
  var TONES = {
    computer: 'blue', home: 'green', trash: 'red', folder: 'amber',
    'file-text': 'sky', markdown: 'indigo', 'file-code': 'violet',
    image: 'pink', file: 'slate', archive: 'slate', music: 'violet', video: 'violet',
    terminal: 'slate', terminal2: 'slate', edit: 'violet', globe: 'sky',
    run: 'green', activity: 'teal', calculator: 'indigo', settings: 'cyan', info: 'blue',
    code: 'green', cpu: 'blue',
    wifi: 'sky', 'wifi-off': 'slate', network: 'blue'
  };
  function renderDesktopIcons() {
    var items = [
      { name: '此电脑', icon: 'computer', path: '/', fixed: true },
      { name: '主页', icon: 'home', path: FS.HOME, fixed: true },
      { name: '回收站', icon: 'trash', path: 'trash:', fixed: true }
    ];
    FS.list(FS.HOME + '/Desktop').forEach(function (it) {
      var icon = L.fileIcon(it.name, it.type === 'dir');
      if (/\.(md|markdown)$/i.test(it.name)) icon = 'markdown';
      items.push({ name: it.name, icon: icon, path: (FS.HOME + '/Desktop/' + it.name), type: it.type });
    });
    $('#desktop-icons').innerHTML = items.map(function (it, i) {
      var tone = TONES[it.icon] || 'slate';
      return '<button class="desk-icon" data-i="' + i + '" title="' + esc(it.name) + '">' +
        '<span class="desk-ic tone-' + tone + '">' + ic(it.icon, 30) + '<i class="desk-shine"></i></span>' +
        '<span class="desk-name">' + esc(it.name) + '</span></button>';
    }).join('');
    $('#desktop-icons')._items = items;
  }
  function bindDesktopIcons() {
    var box = $('#desktop-icons');
    box.addEventListener('click', function (e) {
      var b = e.target.closest('.desk-icon'); if (!b) return;
      $$('.desk-icon', box).forEach(function (x) { x.classList.remove('selected'); });
      b.classList.add('selected');
    });
    box.addEventListener('dblclick', function (e) {
      var b = e.target.closest('.desk-icon'); if (!b) return;
      var it = box._items[Number(b.dataset.i)];
      if (!it) return;
      if (it.path === 'trash:') OS.openApp('files', { path: 'trash:' });
      else if (it.type === 'dir' || it.fixed) OS.openApp('files', { path: it.path });
      else OS.openPath(it.path);
    });
    box.addEventListener('contextmenu', function (e) {
      e.preventDefault();
      var b = e.target.closest('.desk-icon');
      var items = [
        { label: '新建文件夹', icon: 'folder-plus', action: function () {
          OS.prompt('新建文件夹', '新建文件夹').then(function (v) {
            if (!v) return;
            try { FS.mkdir(FS.HOME + '/Desktop/' + v); OS.notify('已创建文件夹', v, 'folder'); }
            catch (er) { OS.notify('创建失败', er.message, 'alert'); }
          });
        } },
        { label: '新建文本文件', icon: 'file-plus', action: function () {
          OS.prompt('新建文本文件', '未命名.txt').then(function (v) {
            if (!v) return;
            var p = FS.HOME + '/Desktop/' + v;
            try { FS.write(p, ''); OS.openApp('editor', { path: p }); }
            catch (er) { OS.notify('创建失败', er.message, 'alert'); }
          });
        } },
        { label: '新建 Markdown', icon: 'markdown', action: function () {
          OS.prompt('新建 Markdown', '未命名.md').then(function (v) {
            if (!v) return;
            var p = FS.HOME + '/Desktop/' + v;
            try { FS.write(p, '# ' + v.replace(/\.md$/i, '') + '\n\n'); OS.openApp('mdviewer', { path: p }); }
            catch (er) { OS.notify('创建失败', er.message, 'alert'); }
          });
        } },
        { divider: true },
        { label: '在终端中打开', icon: 'terminal', action: function () { OS.openApp('terminal', { cwd: FS.HOME + '/Desktop' }); } },
        { label: '刷新桌面', icon: 'refresh', action: function () { renderDesktopIcons(); } },
        { label: '打开回收站', icon: 'trash', action: function () { OS.openApp('files', { path: 'trash:' }); } },
        { label: '更改外观…', icon: 'palette', action: function () { OS.openApp('settings', { section: 'appearance' }); } },
        { divider: true },
        { label: '显示所有应用', icon: 'grid', action: openOverview }
      ];
      if (b) {
        var it = box._items[Number(b.dataset.i)];
        if (it && !it.fixed) items.unshift({ label: '移到回收站', icon: 'trash', danger: true, action: function () {
          try { FS.trash(it.path); OS.notify('已移到回收站', it.name, 'trash'); } catch (er) { OS.notify('删除失败', er.message, 'alert'); }
        } }, { divider: true });
      }
      OS.contextMenu(e.clientX, e.clientY, items);
    });
  }

  /* ================= 电源流程 ================= */
  var booting = false;
  function bootSequence(isReboot) {
    if (booting) return;
    booting = true;
    OS.bootTime = Date.now();
    $('#shutdown-screen').classList.add('hidden');
    $('#desktop').classList.add('hidden');
    var boot = $('#boot');
    boot.classList.remove('hidden', 'fade-out');
    $('#boot-log').innerHTML = '';
    $('#boot-bar').style.width = '0%';
    var lines = [
      [' OK ', 'Started Lumen Virtual Machine Monitor.'],
      [' OK ', 'Mounted /dev/sda1 on / (ext4).'],
      [' OK ', 'Started Journal Service.'],
      [' OK ', 'Started udev Coldplug all Devices.'],
      [' OK ', 'Loaded kernel modules: lumen_compositor, vfs_sim.'],
      [' OK ', 'Started Network Manager.'],
      [' OK ', 'Reached target Network.'],
      [' OK ', 'Started Lumen Display Manager.'],
      [' OK ', 'Started User Manager for UID 1000.'],
      [' OK ', 'Started Lumen Shell (Web Compositor).'],
      [' OK ', 'Started Dock, Top Bar and Notification Daemon.'],
      [' OK ', 'Mounted virtual filesystem at /home/user.'],
      [' OK ', 'Reached target Graphical Interface.']
    ];
    var i = 0;
    var timer = setInterval(function () {
      if (i < lines.length) {
        var l = lines[i++];
        $('#boot-log').insertAdjacentHTML('beforeend', '<div>[<span class="boot-ok"> ' + l[0] + ' </span>] ' + esc(l[1]) + '</div>');
        $('#boot-log').scrollTop = $('#boot-log').scrollHeight;
        $('#boot-bar').style.width = Math.round(i / lines.length * 100) + '%';
      } else {
        clearInterval(timer);
        setTimeout(function () {
          boot.classList.add('fade-out');
          setTimeout(function () {
            boot.classList.add('hidden');
            $('#desktop').classList.remove('hidden');
            booting = false;
            applyState(); updateClock(); renderDesktopIcons(); renderDock(); renderWorkspaces();
            setTimeout(function () {
              OS.notify(isReboot ? '系统已重启' : '欢迎来到 LumenOS',
                isReboot ? '一切已恢复如初' : '按「活动」或直接打开终端开始探索', 'sparkles');
            }, 380);
          }, state.reduceMotion ? 0 : 520);
        }, 340);
      }
    }, isReboot ? 78 : 115);
  }
  OS.reboot = function () { closeOverview(); closePanels(); bootSequence(true); };
  OS.shutdown = function () {
    closeOverview(); closePanels();
    windows.slice().forEach(function (w) { w.el.remove(); if (w.instance && w.instance.destroy) { try { w.instance.destroy(); } catch (e) { /* noop */ } } });
    windows = []; activeWin = null;
    var s = $('#shutdown-screen');
    $('#shutdown-text').textContent = '正在关机…';
    s.classList.remove('hidden');
    setIcon('#icon-shutdown', 'power', 54);
    setTimeout(function () {
      $('#shutdown-text').textContent = '系统已关机 · 点击任意处重新启动';
      setIcon('#icon-shutdown', 'power', 54);
      s.classList.add('off');
    }, 1300);
  };
OS.crash = function () {
  windows.slice().forEach(function (w) {
    if (w.instance && w.instance.destroy) { try { w.instance.destroy(); } catch (e) {} }
    w.el.remove();
  });
  windows = []; activeWin = null;
  closeOverview(); closePanels(); hideMenu();

  var screen = document.createElement('div');
  screen.id = 'kernel-panic';
  screen.innerHTML = '<pre></pre>';
  document.body.appendChild(screen);

  var lines = [
    '[  0.000000] Kernel panic - not syncing: No working init found.  Try passing init= option to kernel.',
    '[  0.000000] CPU: 0 PID: 1 Comm: swapper/0 Not tainted 6.8.0-lumen #1',
    '[  0.000000] Hardware name: Lumen Virtual Machine / Web Compositor',
    '[  0.000000] Call Trace:',
    '[  0.000000]  dump_stack+0x4d/0x6a',
    '[  0.000000]  panic+0x101/0x2a0',
    '[  0.000000]  kernel_init+0x0/0x120',
    '[  0.000000]  ret_from_fork+0x1f/0x30',
    '[  0.000000] ---[ end Kernel panic - not syncing: No working init found ]---',
    '',
    'Rebooting in 5 seconds...'
  ];
  var pre = screen.querySelector('pre');
  var i = 0;
  var timer = setInterval(function () {
    if (i < lines.length) pre.textContent += lines[i++] + '\n';
    else {
      clearInterval(timer);
      setTimeout(function () {
        try { localStorage.clear(); } catch (e) {}
        location.reload();
      }, 5000);
    }
  }, 130);
};
  OS.lock = function () {
    closeOverview(); closePanels();
    var l = $('#lockscreen');
    l.classList.remove('hidden');
    updateClock();
  };
  OS.unlock = function () { $('#lockscreen').classList.add('hidden'); };
  OS.logout = function () {
    windows.slice().forEach(function (w) { closeWindow(w); });
    OS.lock();
    OS.notify('已注销', '请点击屏幕重新登录', 'user');
  };

  /* ================= 事件绑定 ================= */
  function bindEvents() {
    /* 顶栏 */
    $('#btn-activities').addEventListener('click', function (e) { e.stopPropagation(); openOverview(); });
    $('#btn-clock').addEventListener('click', function (e) { e.stopPropagation(); togglePanel('cal'); });
    $('#btn-status').addEventListener('click', function (e) { e.stopPropagation(); togglePanel('qs'); });
    $('#workspaces').addEventListener('click', function (e) {
      var b = e.target.closest('[data-ws]'); if (b) switchWorkspace(Number(b.dataset.ws));
    });

    /* Dock */
    $('#dock').addEventListener('click', function (e) {
      var b = e.target.closest('.dock-item'); if (!b) return;
      if (b.dataset.act === 'overview') openOverview();
      else if (b.dataset.act === 'trash') OS.openApp('files', { path: 'trash:' });
      else dockAction(b.dataset.app, e.ctrlKey || e.metaKey || e.altKey);
    });
    $('#dock').addEventListener('contextmenu', function (e) {
      var b = e.target.closest('.dock-item'); if (!b || !b.dataset.app) return;
      e.preventDefault();
      var id = b.dataset.app, a = apps[id];
      var list = windows.filter(function (w) { return w.appId === id; });
      OS.contextMenu(e.clientX, e.clientY, [
        { label: '打开新窗口', icon: 'external', action: function () { OS.openApp(id); } },
        { label: '关于 ' + a.name, icon: 'info', action: function () { OS.alert(a.name, '<div class="dlg-text">' + esc(a.desc) + '<br><br>分类：' + esc(a.category) + '</div>'); } },
        { divider: true },
        { label: '关闭所有窗口 (' + list.length + ')', icon: 'x', danger: true, action: function () { list.slice().forEach(function (w) { closeWindow(w); }); } }
      ]);
    });

    /* 概览 */
    $('#ov-search').addEventListener('input', renderOverview);
    $('#ov-search').addEventListener('keydown', function (e) {
      e.stopPropagation();
      if (e.key === 'Enter') { var first = $('#ov-grid .ov-app'); if (first) first.click(); }
      else if (e.key === 'Escape') closeOverview();
    });
    $('#ov-grid').addEventListener('click', function (e) {
      var b = e.target.closest('.ov-app'); if (b) OS.openApp(b.dataset.app);
    });
    $('#ov-running').addEventListener('click', function (e) {
      var b = e.target.closest('.ov-chip'); if (!b) return;
      closeOverview(); focusWindow(Number(b.dataset.win));
    });
    $('#overview').addEventListener('click', function (e) { if (e.target.id === 'overview') closeOverview(); });

    /* 快速设置 */
    $('#qs-toggles').addEventListener('click', function (e) {
      var b = e.target.closest('[data-t]'); if (!b) return;
      var k = b.dataset.t;
      if (k === 'theme') { OS.setTheme(state.theme === 'dark' ? 'light' : 'dark'); }
      else if (k === 'net') { closePanels(); OS.openApp('network'); return; }
      else OS.setOption(k, !state[k]);
      renderQuickSettings();
      applyState();
    });
    $('#qs-volume').addEventListener('input', function (e) {
      state.volume = Number(e.target.value); saveState();
      setIcon('#icon-vol', state.volume === 0 ? 'volume-off' : 'volume', 16);
    });
    $('#qs-brightness').addEventListener('input', function (e) {
      state.brightness = Number(e.target.value); saveState();
      $('#desktop').style.filter = 'brightness(' + (state.brightness / 100).toFixed(2) + ')';
    });
    $('#quick-settings').addEventListener('click', function (e) {
      var b = e.target.closest('[data-action]'); if (!b) return;
      var a = b.dataset.action;
      closePanels();
      if (a === 'settings') OS.openApp('settings');
      else if (a === 'lock') OS.lock();
      else if (a === 'logout') OS.logout();
      else if (a === 'reboot') OS.confirm('重启系统', '所有打开的窗口将关闭，确定重启吗？').then(function (ok) { if (ok) OS.reboot(); });
      else if (a === 'shutdown') OS.confirm('关闭系统', '确定要关机吗？可以点击关机画面重新启动。').then(function (ok) { if (ok) OS.shutdown(); });
    });
    $('#clear-notifications').addEventListener('click', function () {
      notifications = []; renderNotifications(); OS.notify('通知已清除', '', 'check');
    });

    /* 锁屏 / 关机画面 */
    $('#unlock-btn').addEventListener('click', function (e) { e.stopPropagation(); OS.unlock(); });
    $('#lockscreen').addEventListener('click', function () { OS.unlock(); });
    $('#shutdown-screen').addEventListener('click', function () {
      if ($('#shutdown-screen').classList.contains('off')) bootSequence(true);
    });

    /* 全局点击：关闭临时层 */
    document.addEventListener('click', function (e) {
      if (!e.target.closest('#quick-settings') && !e.target.closest('#btn-status')) $('#quick-settings').classList.add('hidden');
      if (!e.target.closest('#calendar-panel') && !e.target.closest('#btn-clock')) $('#calendar-panel').classList.add('hidden');
      if (!e.target.closest('#context-menu')) hideMenu();
      if (!e.target.closest('#btn-status') && !e.target.closest('#btn-clock')) $$('.top-status,.top-clock').forEach(function (b) { b.classList.remove('open'); });
      if (e.target.closest('#desktop-icons') || e.target.id === 'wallpaper' || e.target.id === 'desktop') {
        $$('.desk-icon').forEach(function (x) { x.classList.remove('selected'); });
      }
    });
    $('#desk-widget').addEventListener('click', function (e) {
      var b = e.target.closest('[data-app]'); if (!b) return;
      OS.openApp(b.dataset.app);
    });
    $('#wallpaper').addEventListener('contextmenu', function (e) {
      e.preventDefault();
      var DESK = FS.HOME + '/Desktop';
      function newFolder() {
        OS.prompt('新建文件夹', '新建文件夹').then(function (v) {
          if (!v) return;
          try { FS.mkdir(DESK + '/' + v); OS.notify('已创建文件夹', v, 'folder'); }
          catch (err) { OS.notify('创建失败', err.message, 'alert'); }
        });
      }
      function newText() {
        OS.prompt('新建文本文件', '未命名.txt').then(function (v) {
          if (!v) return;
          var p = DESK + '/' + v;
          try { FS.write(p, ''); OS.openApp('editor', { path: p }); }
          catch (err) { OS.notify('创建失败', err.message, 'alert'); }
        });
      }
      function newMarkdown() {
        OS.prompt('新建 Markdown', '未命名.md').then(function (v) {
          if (!v) return;
          var p = DESK + '/' + v;
          try { FS.write(p, '# ' + v.replace(/\.md$/i, '') + '\n\n'); OS.openApp('mdviewer', { path: p }); }
          catch (err) { OS.notify('创建失败', err.message, 'alert'); }
        });
      }
      OS.contextMenu(e.clientX, e.clientY, [
        { label: '新建文件夹', icon: 'folder-plus', action: newFolder },
        { label: '新建文本文件', icon: 'file-plus', action: newText },
        { label: '新建 Markdown', icon: 'markdown', action: newMarkdown },
        { divider: true },
        { label: '打开终端', icon: 'terminal', action: function () { OS.openApp('terminal', { cwd: DESK }); } },
        { label: '显示所有应用', icon: 'grid', action: openOverview },
        { divider: true },
        { label: '刷新桌面', icon: 'refresh', action: function () { renderDesktopIcons(); } },
        { label: '更改外观…', icon: 'palette', action: function () { OS.openApp('settings', { section: 'appearance' }); } },
        { label: '系统信息', icon: 'info', action: function () { OS.openApp('about'); } }
      ]);
    });

    /* 全局快捷键 */
    document.addEventListener('keydown', function (e) {
      var inField = /^(INPUT|TEXTAREA)$/.test(e.target.tagName) || e.target.isContentEditable;
      if (e.key === 'Escape') {
        if (dialogLayer) return;
        if (!$('#overview').classList.contains('hidden')) { closeOverview(); return; }
        if (!$('#lockscreen').classList.contains('hidden')) return;
        closePanels(); hideMenu(); return;
      }
      if (e.key === 'Enter' && !$('#lockscreen').classList.contains('hidden')) { OS.unlock(); return; }
      if ((e.key === 'Meta' || (e.ctrlKey && e.key === 'Escape')) && !inField) { e.preventDefault(); openOverview(); return; }
      if (e.ctrlKey && e.altKey && e.key.toLowerCase() === 't') { e.preventDefault(); OS.openApp('terminal'); return; }
      if (e.altKey && e.key === '`') {
        e.preventDefault();
        var same = windows.filter(function (w) { return visibleInWorkspace(w); });
        if (same.length > 1) { var i = same.indexOf(activeWin); focusWindow(same[(i + 1) % same.length]); }
        return;
      }
      if (e.ctrlKey && e.altKey && e.key.toLowerCase() === 'w') {
        e.preventDefault(); if (activeWin) closeWindow(activeWin); return;
      }
      if (!inField && activeWin && activeWin.instance && activeWin.instance.onKey &&
        $('#overview').classList.contains('hidden') && $('#lockscreen').classList.contains('hidden')) {
        activeWin.instance.onKey(e);
      }
    });

    global.addEventListener('resize', function () {
      windows.forEach(function (w) {
        if (w.maximized) return;
        var x = parseFloat(w.el.style.left), y = parseFloat(w.el.style.top);
        if (x > global.innerWidth - 100) w.el.style.left = Math.max(12, global.innerWidth - 160) + 'px';
        if (y > global.innerHeight - 80) w.el.style.top = '52px';
      });
    });
  }

  /* ================= 启动 ================= */
  function initIcons() {
    var logo = $('#dw-logo'); if (logo) logo.innerHTML = L.logo(32);
    $$('.dw-ic').forEach(function (el) { el.innerHTML = ic(el.dataset.ic, 15); });
    setIcon('#icon-act', 'grid', 15);
    setIcon('#icon-net', 'wifi', 16);
    setIcon('#icon-vol', 'volume', 16);
    setIcon('#icon-bat', 'battery', 17);
    setIcon('#icon-search', 'search', 20);
    setIcon('#icon-qs-avatar', 'user', 22);
    setIcon('#icon-qs-vol', 'volume', 17);
    setIcon('#icon-qs-sun', 'sun', 17);
    setIcon('#icon-qs-settings', 'settings', 17);
    setIcon('#icon-qs-lock', 'lock', 17);
    setIcon('#icon-qs-logout', 'log-out', 17);
    setIcon('#icon-qs-reboot', 'reboot', 17);
    setIcon('#icon-qs-power', 'power', 17);
    setIcon('#icon-lock-avatar', 'user', 36);
    setIcon('#icon-lock-power', 'power', 22);
    setIcon('#icon-shutdown', 'power', 54);
  }

  function init() {
    initIcons();
    applyState();
    /* 真实网络状态：首次同步 + 变化监听（online/offline 与 connection.change） */
    if (L.Net) {
      var lastOnline = L.Net.snapshot().online;
      L.Net.onChange(function (s) {
        updateNetIcon();
        if (!$('#quick-settings').classList.contains('hidden')) renderQuickSettings();
        if (s.online !== lastOnline) {
          lastOnline = s.online;
          OS.notify(s.online ? '网络已连接' : '网络已断开',
            s.online ? '浏览器报告已恢复在线' : '浏览器报告网络不可用（navigator.onLine = false）',
            s.online ? 'wifi' : 'wifi-off');
        }
      });
    }
    renderCalendar();
    renderNotifications();
    renderDock();
    renderWorkspaces();
    renderDesktopIcons();
    bindDesktopIcons();
    bindEvents();
    /* 兜底：没有自己接管右键的地方，一律不弹浏览器自带的菜单。
       输入框例外，粘贴、拼写检查这些原生能力还有用。 */
    document.addEventListener('contextmenu', function (e) {
      var t = e.target;
      if (t && t.closest && t.closest('input, textarea, [contenteditable="true"]')) return;
      e.preventDefault();
    });
    FS.onChange(renderDesktopIcons);
    setInterval(updateClock, 1000);
    updateClock();
    bootSequence(false);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
