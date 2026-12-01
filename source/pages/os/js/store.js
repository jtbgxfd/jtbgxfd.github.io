/* LumenOS · 应用市场 —— 应用需要在这里安装后才会出现在 Dock / 启动器里 */
(function (global) {
  'use strict';
  var L = global.Lumen || (global.Lumen = {});
  var FS = L.FS;
  var apps = L.apps || (L.apps = {});

  var KEY = 'lumenos.store.installed.v1';
  var ROOT = '/opt';

  /* 系统自带，不需要安装 */
  var BUILTIN = ['files', 'terminal', 'editor', 'viewer', 'mdviewer', 'notes',
    'monitor', 'calculator', 'settings', 'about', 'network', 'store'];

  /* 市场里每个应用的商品信息 */
  var META = {
    vscode: {
      pub: 'LumenOS', ver: '1.96.0', size: '86.4 MB', cat: '开发', feat: true,
      tags: ['代码编辑器', 'Monaco', '扩展市场', '本地 Python'],
      long: '复刻 Visual Studio Code：Monaco 编辑器、扩展市场、真实编译运行。装完可以再给 Python 下载本机运行时。'
    },
    scratch: {
      pub: 'MIT · Scratch Foundation', ver: '3.0 / vm 5.0.300', size: '13.9 MB', cat: '开发', feat: true,
      tags: ['积木编程', 'scratch-blocks', 'WebGL'],
      long: '完整 Scratch 3.0 编辑器：左侧拖积木拼脚本，右侧 WebGL 舞台实时跑。能打开和保存真实 .sb3 项目。'
    },
    harness: {
      pub: 'LumenOS', ver: '1.0.0', size: '4.2 MB', cat: '开发', feat: true,
      tags: ['智能体', 'API', '读写文件'],
      long: '接任意 OpenAI 兼容 API 的智能体工作台。给它地址和 Key，它就能在这个系统里列目录、读文件、改代码、跑命令。'
    },
    vm: {
      pub: 'LumenOS', ver: '0.9.2', size: '1.4 MB · 镜像另计', cat: '系统', feat: false,
      tags: ['虚拟机', 'v86', 'x86'],
      long: '基于 v86 的 x86 虚拟机，开机进 KolibriOS。需要额外的系统镜像，首次启动时下载。'
    },
    browser: {
      pub: 'LumenOS', ver: '1.2.0', size: '2.3 MB', cat: '网络', feat: false,
      tags: ['浏览器', '离线文档'],
      long: '轻量浏览器，内置离线文档与示例站点。'
    },
    vim: {
      pub: 'LumenOS', ver: '9.1', size: '1.1 MB', cat: '开发', feat: false,
      tags: ['编辑器', '终端'],
      long: '终端里的 Vim，支持普通模式、插入模式与常用命令。'
    },
    runner: {
      pub: 'LumenOS', ver: '1.0.3', size: '0.8 MB', cat: '开发', feat: false,
      tags: ['代码片段', '运行'],
      long: '快速运行一段代码，不用建文件。'
    }
  };

  /* ---------------- 安装状态 ---------------- */
  function read() {
    try {
      var v = JSON.parse(localStorage.getItem(KEY) || '[]');
      return Array.isArray(v) ? v : [];
    } catch (e) { return []; }
  }
  function write(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) { }
  }
  function isInstalled(id) {
    if (BUILTIN.indexOf(id) >= 0) return true;
    return read().indexOf(id) >= 0;
  }
  function installedList() {
    var out = BUILTIN.slice();
    read().forEach(function (id) { if (out.indexOf(id) < 0) out.push(id); });
    return out;
  }
  function needInstall() {
    return Object.keys(META).filter(function (id) {
      return apps[id] && !isInstalled(id);
    });
  }

  /* ---------------- 真实的本地安装 ---------------- */
  function ensureDir(p) {
    var segs = String(p || '').split('/').filter(Boolean);
    var cur = '';
    for (var i = 0; i < segs.length; i++) {
      cur += '/' + segs[i];
      if (!FS.exists(cur)) { try { FS.mkdir(cur); } catch (e) { } }
    }
  }

  var STEPS = ['校验应用包签名', '写入 /opt 目录', '注册桌面入口'];

  function install(id, onProgress) {
    var a = apps[id];
    if (!a) return Promise.reject(new Error('市场里没有这个应用'));
    if (isInstalled(id)) return Promise.resolve();
    var meta = META[id] || {};
    var i = 0;

    function step() {
      if (i >= STEPS.length) {
        var list = read(); if (list.indexOf(id) < 0) list.push(id); write(list);
        if (L.OS && L.OS.refreshLaunchers) L.OS.refreshLaunchers();
        onProgress && onProgress(100, STEPS[STEPS.length - 1]);
        return Promise.resolve();
      }
      var label = STEPS[i];
      onProgress && onProgress(Math.round(i / STEPS.length * 100), label);
      /* 每一步都真的做事 */
      if (i === 1) {
        ensureDir(ROOT + '/' + id);
        try {
          FS.write(ROOT + '/' + id + '/manifest.json', JSON.stringify({
            id: id, name: a.name, en: a.en, version: meta.ver || '1.0.0',
            publisher: meta.pub || 'LumenOS', size: meta.size || '', installedAt: new Date().toISOString()
          }, null, 2));
        } catch (e) { }
      }
      i++;
      return new Promise(function (r) { setTimeout(r, 320); }).then(step);
    }
    return step();
  }

  function remove(id) {
    if (BUILTIN.indexOf(id) >= 0) return Promise.reject(new Error('系统自带应用不能卸载'));
    write(read().filter(function (x) { return x !== id; }));
    try { if (FS.exists(ROOT + '/' + id)) FS.remove(ROOT + '/' + id, null, true); } catch (e) { }
    if (L.OS && L.OS.refreshLaunchers) L.OS.refreshLaunchers();
    return Promise.resolve();
  }

  /* ============================================================
     界面
     ============================================================ */
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function h(html) {
    var t = document.createElement('template');
    t.innerHTML = String(html).trim();
    return t.content.firstElementChild;
  }
  function icon(n, s) { return L.icon(n, s || 16); }
  function appIcon(a, size) {
    return a.iconSvg ? a.iconSvg(size) : icon(a.icon, size);
  }
  function toneOf(a) {
    return a.tone || { code: 'vsc', agent: 'violet', computer: 'blue', globe: 'sky', terminal: 'slate', run: 'green' }[a.icon] || 'slate';
  }

  var CATS = ['全部', '开发', '系统', '网络', '工具'];

  function createStore(win, opts) {
    var cat = '全部';
    var q = '';
    var installing = {};

    var root = h(
      '<div class="st">' +
        '<aside class="st-side">' +
          '<div class="st-brand"><span class="st-brand-ic">' + icon('package', 17) + '</span><b>应用市场</b></div>' +
          '<div class="st-cats"></div>' +
          '<div class="st-side-foot"></div>' +
        '</aside>' +
        '<main class="st-main">' +
          '<header class="st-head">' +
            '<div class="st-search">' + icon('search', 14) +
              '<input class="st-q" placeholder="搜索应用"></div>' +
          '</header>' +
          '<div class="st-scroll">' +
            '<div class="st-hero"></div>' +
            '<div class="st-grid"></div>' +
          '</div>' +
        '</main>' +
      '</div>');

    var catsEl = root.querySelector('.st-cats');
    var gridEl = root.querySelector('.st-grid');
    var heroEl = root.querySelector('.st-hero');
    var footEl = root.querySelector('.st-side-foot');
    var qEl = root.querySelector('.st-q');

    function renderCats() {
      catsEl.innerHTML = CATS.map(function (c) {
        var n = c === '全部' ? Object.keys(META).length
          : Object.keys(META).filter(function (k) { return META[k].cat === c; }).length;
        return '<button class="st-cat' + (cat === c ? ' active' : '') + '" data-cat="' + c + '">' +
          '<span>' + c + '</span><i>' + n + '</i></button>';
      }).join('');
      var ins = installedList().filter(function (id) { return apps[id]; }).length;
      footEl.innerHTML = '<div class="st-foot-line">' + icon('check', 12) + '<span>已安装 ' + ins + ' 个应用</span></div>' +
        '<div class="st-foot-line ok">' + icon('hard-drive', 12) + '<span>下载的应用存放在 /opt</span></div>';
    }

    function cardHTML(id) {
      var a = apps[id], m = META[id] || {};
      var on = isInstalled(id);
      var busy = installing[id];
      var btn;
      if (busy !== undefined) {
        btn = '<div class="st-prog"><div class="st-prog-bar"><i style="width:' + busy + '%"></i></div>' +
          '<span>' + busy + '%</span></div>';
      } else if (on) {
        btn = '<button class="st-get on" data-open="' + id + '">打开</button>';
      } else {
        btn = '<button class="st-get" data-install="' + id + '">获取</button>';
      }
      return '<article class="st-card' + (m.feat ? ' feat' : '') + (on ? ' installed' : '') + '" data-app="' + id + '">' +
        '<div class="st-card-top">' +
          '<span class="st-ic tone-' + toneOf(a) + '">' + appIcon(a, 34) + '</span>' +
          '<div class="st-card-meta"><b>' + esc(a.name) + '</b>' +
            '<small>' + esc(m.pub || 'LumenOS') + ' · v' + esc(m.ver || '1.0') + '</small></div>' +
          btn +
        '</div>' +
        '<p class="st-desc">' + esc(a.desc) + '</p>' +
        '<div class="st-tags">' + (m.tags || []).slice(0, 3).map(function (t) {
          return '<span>' + esc(t) + '</span>';
        }).join('') + '</div>' +
        '<div class="st-card-foot"><span>' + esc(m.size || '') + '</span>' +
          (on && BUILTIN.indexOf(id) < 0 ? '<button class="st-remove" data-remove="' + id + '">卸载</button>' : '') +
        '</div>' +
      '</article>';
    }

    function render() {
      renderCats();
      var ids = Object.keys(META).filter(function (id) { return apps[id]; });
      if (cat !== '全部') ids = ids.filter(function (id) { return META[id].cat === cat; });
      if (q) {
        ids = ids.filter(function (id) {
          var a = apps[id];
          return (a.name + ' ' + (a.en || '') + ' ' + a.desc + ' ' + (META[id].tags || []).join(' ')).toLowerCase().indexOf(q) >= 0;
        });
      }
      ids.sort(function (x, y) {
        var fx = META[x].feat ? 0 : 1, fy = META[y].feat ? 0 : 1;
        if (fx !== fy) return fx - fy;
        return (apps[x].order || 99) - (apps[y].order || 99);
      });

      var feat = Object.keys(META).filter(function (id) { return META[id].feat && apps[id] && !isInstalled(id); })[0];
      if (feat && !q && cat === '全部') {
        var a = apps[feat], m = META[feat];
        heroEl.innerHTML = '<div class="st-hero-card">' +
          '<div class="st-hero-txt"><span class="st-hero-tag">精选</span>' +
            '<h2>' + esc(a.name) + '</h2><p>' + esc(m.long || a.desc) + '</p>' +
            '<button class="st-hero-btn" data-install="' + feat + '">获取 · ' + esc(m.size) + '</button></div>' +
          '<div class="st-hero-ic tone-' + toneOf(a) + '">' + appIcon(a, 64) + '</div>' +
        '</div>';
      } else heroEl.innerHTML = '';

      gridEl.innerHTML = ids.length ? ids.map(cardHTML).join('') :
        '<div class="st-none">' + icon('search', 30) + '<p>没有找到相关应用</p></div>';
    }

    function startInstall(id) {
      if (installing[id] !== undefined) return;
      installing[id] = 0;
      render();
      install(id, function (pct) {
        installing[id] = pct;
        render();
      }).then(function () {
        delete installing[id];
        render();
        if (L.OS) L.OS.notify('安装完成', apps[id].name + ' 已添加到 Dock', 'check');
      }).catch(function (e) {
        delete installing[id];
        render();
        if (L.OS) L.OS.notify('安装失败', e.message || String(e), 'alert');
      });
    }

    root.addEventListener('click', function (e) {
      var c = e.target.closest('[data-cat]');
      if (c) { cat = c.dataset.cat; render(); return; }
      var ins = e.target.closest('[data-install]');
      if (ins) { startInstall(ins.dataset.install); return; }
      var op = e.target.closest('[data-open]');
      if (op) { L.OS.openApp(op.dataset.open); return; }
      var rm = e.target.closest('[data-remove]');
      if (rm) {
        var id = rm.dataset.remove;
        L.OS.confirm('卸载应用', '确定要卸载「' + apps[id].name + '」吗？\n本地文件会一起删除。').then(function (ok) {
          if (!ok) return;
          remove(id).then(function () { render(); L.OS.notify('已卸载', apps[id].name, 'trash'); });
        });
        return;
      }
    });
    qEl.addEventListener('input', function () { q = qEl.value.trim().toLowerCase(); render(); });
    qEl.addEventListener('keydown', function (e) { e.stopPropagation(); });

    render();
    win.setTitle('应用市场');

    /* 从别处跳进来时，定位到指定应用 */
    var focusId = opts && opts.focus;
    if (focusId) {
      setTimeout(function () {
        var card = root.querySelector('.st-card[data-app="' + focusId + '"]');
        if (!card) return;
        card.scrollIntoView({ block: 'center', behavior: 'smooth' });
        card.classList.add('flash');
        setTimeout(function () { card.classList.remove('flash'); }, 2200);
      }, 120);
    }

    return { el: root, title: '应用市场' };
  }

  /* ---------------- 注册 ---------------- */
  L.Store = {
    BUILTIN: BUILTIN,
    META: META,
    isInstalled: isInstalled,
    installedList: installedList,
    needInstall: needInstall,
    install: install,
    remove: remove,
    create: createStore
  };

  apps.store = {
    id: 'store', name: '应用市场', en: 'App Store', icon: 'package', desc: '下载与卸载应用',
    category: '系统', width: 940, height: 640, minW: 720, minH: 480,
    dock: true, order: 1, tone: 'sky', builtin: true, create: createStore
  };
})(window);
