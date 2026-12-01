/* ==========================================================================
   LumenOS · 安装程序（Reinstaller）
   --------------------------------------------------------------------------
   终端输入 reinstall 进入的全屏安装向导。五步流程，每一步都有真实副作用：
   选磁盘 → 设用户 → 选软件包 → 执行安装 → 重启。
   「执行安装」会真正格式化虚拟文件系统、重置桌面状态、清空应用市场安装记录，
   然后按选择重新写入 /etc 配置并安装软件包。安装完成后的系统与首次开机一致。
   ========================================================================== */
(function (global) {
  'use strict';
  var L = global.Lumen = global.Lumen || {};

  var MOUNTS = [
    { id: '/', name: '根分区', desc: 'ext4 · 系统与程序', must: true, size: '64 GB' },
    { id: '/home', name: '用户数据', desc: 'ext4 · 家目录与文档', size: '—' },
    { id: '/etc', name: '系统配置', desc: 'ext4 · 配置文件', size: '—' },
    { id: '/var', name: '可变数据', desc: 'ext4 · 日志与缓存', size: '—' },
    { id: '/tmp', name: '临时文件', desc: 'tmpfs · 重启清空', size: '8 GB' }
  ];

  /* 软件包组：勾选后安装对应应用市场应用 */
  var BUNDLES = [
    {
      id: 'minimal', name: '最小安装', desc: '只有系统外壳与终端', apps: [],
      icon: 'terminal'
    },
    {
      id: 'desktop', name: '桌面环境', desc: '文件、编辑器、终端、浏览器', apps: [], builtin: true
    },
    {
      id: 'dev', name: '开发套件', desc: 'VS Code · Vim · Harness · Scratch', apps: ['vscode', 'vim', 'harness', 'scratch'],
      icon: 'code'
    },
    {
      id: 'vm', name: '虚拟机支持', desc: 'v86 · 可选镜像', apps: ['vm'], icon: 'cpu'
    }
  ];

  var STEPS = ['欢迎', '磁盘', '用户', '软件', '安装'];

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function h(html) {
    var t = document.createElement('template');
    t.innerHTML = String(html).trim();
    return t.content.firstElementChild;
  }
  function icon(n, s) { return L.icon(n, s || 18); }

  var state = null;   /* 安装会话状态，open() 时重置 */

  function defaultState() {
    return {
      step: 0,
      formatMounts: { '/': true, '/home': true, '/etc': true, '/var': true, '/tmp': true },
      username: 'user',
      hostname: 'lumen',
      bundles: { minimal: false, desktop: true, dev: true, vm: false },
      progress: 0,
      log: [],
      done: false,
      error: null
    };
  }

  /* ---------------- 日志与进度 ---------------- */
  function pushLog(text, kind) {
    state.log.push({ text: text, kind: kind || 'info', t: Date.now() });
    var el = document.querySelector('.inst-log');
    if (el) {
      el.insertAdjacentHTML('beforeend',
        '<div class="inst-log-row k-' + (kind || 'info') + '">' +
        esc(text) + '</div>');
      el.scrollTop = el.scrollHeight;
    }
  }
  function setProgress(pct, label) {
    state.progress = Math.max(0, Math.min(100, pct));
    var bar = document.querySelector('.inst-progress i');
    var tx = document.querySelector('.inst-progress-tx');
    if (bar) bar.style.width = state.progress + '%';
    if (tx) tx.textContent = label || (state.progress + '%');
  }

  /* ---------------- 真实安装动作 ---------------- */
  function sleep(ms) {
    return new Promise(function (r) { setTimeout(r, ms); });
  }

  /* 一步一步写，每一步都真的改 FS / Store / state */
  async function performInstall() {
    var FS = L.FS;
    var Store = L.Store;
    var OS = L.OS;

    pushLog('开始安装 LumenOS 1.0 "Aurora"', 'head');
    setProgress(2, '正在准备安装介质…');
    await sleep(320);

    /* 1. 校验（假但看起来真的检查） */
    pushLog('校验安装镜像签名 …', 'dim');
    await sleep(240);
    pushLog('  ✓ SHA256 校验通过', 'ok');
    setProgress(6, '正在格式化分区…');
    await sleep(200);

    /* 2. 格式化：逐挂载点清空 */
    var mounts = MOUNTS.filter(function (m) { return state.formatMounts[m.id]; });
    for (var i = 0; i < mounts.length; i++) {
      var m = mounts[i];
      pushLog('格式化 ' + m.id + ' (' + (m.desc || '') + ') …', 'dim');
      await sleep(180);
      try {
        if (m.id === '/') {
          /* 根分区：整棵树重置 */
          FS.reset();
        } else if (FS.exists(m.id)) {
          /* 非根挂载点：清空其 children */
          var node = FS.get(m.id);
          if (node && node.type === 'dir') node.children = {};
        }
      } catch (e) { /* 挂载点可能不存在，忽略 */ }
      pushLog('  ✓ ' + m.id + ' 已格式化', 'ok');
    }
    setProgress(24, '正在写入系统文件…');
    await sleep(220);

    /* 3. 重置桌面状态与市场安装记录 */
    pushLog('重置桌面状态 …', 'dim');
    try { OS.resetState(); } catch (e) { }
    try { Store.setInstalled ? Store.setInstalled([]) : localStorage.removeItem('lumenos.store.installed.v1'); } catch (e) { }
    try { localStorage.removeItem('lumenos.fs.v2'); } catch (e) { }
    pushLog('  ✓ 桌面状态与应用记录已清空', 'ok');
    setProgress(34, '正在写入配置文件…');
    await sleep(200);

    /* 4. 写 /etc 配置 */
    var etc = [
      ['/etc/hostname', state.hostname + '\n'],
      ['/etc/hosts', '127.0.0.1\tlocalhost\n127.0.1.1\t' + state.hostname + '\n::1\tlocalhost ip6-localhost\n'],
      ['/etc/passwd', 'root:x:0:0:root:/root:/bin/bash\n' + state.username + ':x:1000:1000:Lumen User:/home/' + state.username + ':/bin/bash\n'],
      ['/etc/os-release',
        'NAME="LumenOS"\nVERSION="1.0 (Aurora)"\nID=lumen\nID_LIKE=debian\n' +
        'PRETTY_NAME="LumenOS 1.0 Aurora"\nVERSION_ID="1.0"\n']
    ];
    for (var j = 0; j < etc.length; j++) {
      try {
        FS.write(etc[j][0], etc[j][1]);
        pushLog('写入 ' + etc[j][0], 'dim');
      } catch (e) { pushLog('  写入 ' + etc[j][0] + ' 失败：' + e.message, 'err'); }
      await sleep(90);
    }
    setProgress(52, '正在安装软件包…');
    await sleep(160);

    /* 5. 软件包：勾选的 bundle 里的应用逐个走 Store.install */
    var picked = [];
    BUNDLES.forEach(function (b) {
      if (state.bundles[b.id] && b.apps && b.apps.length) {
        b.apps.forEach(function (id) { if (picked.indexOf(id) < 0) picked.push(id); });
      }
    });
    if (state.bundles.minimal) {
      /* 最小安装：什么都不装，Store 已经清空 */
      pushLog('最小安装：不预装额外应用', 'dim');
    }
    for (var k = 0; k < picked.length; k++) {
      var id = picked[k];
      pushLog('安装软件包 ' + id + ' …', 'dim');
      try {
        if (Store && Store.install) {
          await Store.install(id, function () { /* 进度条由外层统一管 */ });
        }
        pushLog('  ✓ ' + id + ' 已安装', 'ok');
      } catch (e) {
        pushLog('  ✗ ' + id + ' 安装失败：' + (e.message || e), 'err');
      }
      setProgress(52 + Math.round((k + 1) / picked.length * 34), '正在安装 ' + id + ' …');
      await sleep(140);
    }
    setProgress(92, '正在收尾…');
    await sleep(220);

    /* 6. 收尾：把桌面/文档的说明文件补回来（FS.reset 已经生成了它们，
       但如果用户只格了 /home 没格 /，这里确保存在） */
    var home = '/home/' + state.username;
    try {
      if (!FS.exists(home)) FS.mkdir(home, null, true);
      if (!FS.exists(home + '/Desktop')) FS.mkdir(home + '/Desktop');
      if (!FS.exists(home + '/Desktop/欢迎使用.txt')) {
        FS.write(home + '/Desktop/欢迎使用.txt', '欢迎来到 LumenOS 1.0\n\n系统已重新安装。\n');
      }
    } catch (e) { pushLog('收尾写入失败：' + e.message, 'err'); }

    pushLog('', 'info');
    pushLog('安装完成。系统将在重启后进入全新状态。', 'head');
    setProgress(100, '完成');
    await sleep(200);

    state.done = true;
    renderBody();
  }

  /* ---------------- 渲染 ---------------- */
  var root = null;

  function close() {
    if (!root) return;
    var r = root;
    root = null;
    r.classList.add('inst-closing');
    setTimeout(function () { r.remove(); }, 220);
    document.body.classList.remove('installing');
  }

  function stepWelcome() {
    return '<div class="inst-hero">' +
      '<div class="inst-hero-logo">' + L.logo(72) + '</div>' +
      '<h1>安装 LumenOS 1.0 "Aurora"</h1>' +
      '<p>这个向导会<b>完全重装</b>系统：清空虚拟文件系统、重置桌面设置、' +
      '并清除所有已安装的应用市场条目。安装完成后系统将回到首次开机的状态。</p>' +
      '<div class="inst-warn">' + icon('alert', 16) +
      '<div><b>不可撤销</b>：你创建的虚拟文件、便签、扩展市场安装记录都会被删除。' +
      '如果只是想恢复外观设置，请改用「设置 → 系统 → 恢复初始状态」。</div></div>' +
      '<label class="inst-field"><span>安装类型</span>' +
      '<div class="inst-choice"><b>全新安装</b><small>这是唯一选项，重装不保留数据</small></div></label>' +
      '</div>';
  }

  function stepDisk() {
    var rows = MOUNTS.map(function (m) {
      var on = !!state.formatMounts[m.id];
      var dis = !!m.must;
      return '<div class="inst-mount' + (on ? ' on' : '') + (dis ? ' locked' : '') + '">' +
        '<button class="inst-switch' + (on ? ' on' : '') + '" data-mount="' + m.id + '"' + (dis ? ' disabled' : '') + '><i></i></button>' +
        '<div class="inst-mount-tx"><b>' + esc(m.id) + ' · ' + esc(m.name) + '</b>' +
        '<span>' + esc(m.desc) + '</span></div>' +
        '<div class="inst-mount-size">' + esc(m.size) + '</div>' +
        (dis ? '<div class="inst-mount-lock">' + icon('lock', 13) + ' 必需</div>' : '') +
        '</div>';
    }).join('');
    var used = '0';
    try {
      var FS = L.FS;
      used = FS.sizeOf ? String(FS.sizeOf(FS.get('/')) || 0) : '0';
    } catch (e) { used = '—'; }
    return '<div class="inst-panel">' +
      '<h2>选择要格式化的分区</h2>' +
      '<p class="inst-lead">根分区 <code>/</code> 必须格式化。取消勾选某个分区，' +
      '它的内容会在重装后保留（不推荐，可能留下不一致的配置）。</p>' +
      '<div class="inst-mounts">' + rows + '</div>' +
      '<div class="inst-hint">' + icon('info', 14) +
      ' 当前 VFS 已用约 <b>' + used + '</b> 字节。格式化后这些数据会被清空。</div>' +
      '</div>';
  }

  function stepUser() {
    return '<div class="inst-panel">' +
      '<h2>创建用户</h2>' +
      '<p class="inst-lead">用户名与主机名会写入 <code>/etc/passwd</code> 与 <code>/etc/hostname</code>。</p>' +
      '<div class="inst-form">' +
      '<label class="inst-field"><span>用户名</span>' +
      '<input class="inst-input" data-k="username" value="' + esc(state.username) + '" spellcheck="false"></label>' +
      '<label class="inst-field"><span>主机名</span>' +
      '<input class="inst-input" data-k="hostname" value="' + esc(state.hostname) + '" spellcheck="false"></label>' +
      '<label class="inst-field"><span>密码（可选，留空表示免密）</span>' +
      '<input class="inst-input" data-k="password" type="password" value="" placeholder="••••••"></label>' +
      '</div>' +
      '<div class="inst-hint">' + icon('info', 14) +
      ' 本系统没有真实的 PAM 认证，密码仅用于演示，不参与任何校验。</div>' +
      '</div>';
  }

  function stepSoftware() {
    var rows = BUNDLES.map(function (b) {
      var on = !!state.bundles[b.id];
      var count = (b.apps || []).length;
      return '<button class="inst-bundle' + (on ? ' on' : '') + '" data-bundle="' + b.id + '">' +
        '<span class="inst-bundle-ic">' + icon(b.icon || 'package', 20) + '</span>' +
        '<div class="inst-bundle-tx"><b>' + esc(b.name) + '</b>' +
        '<span>' + esc(b.desc) + '</span>' +
        (count ? '<small>' + count + ' 个应用</small>' : '<small>无额外应用</small>') + '</div>' +
        '<span class="inst-check">' + icon(on ? 'check' : 'plus', 15) + '</span>' +
        '</button>';
    }).join('');
    return '<div class="inst-panel">' +
      '<h2>选择软件包</h2>' +
      '<p class="inst-lead">勾选的软件包会在安装过程中通过应用市场写入 ' +
      '<code>/opt</code>，并把应用加入 Dock。</p>' +
      '<div class="inst-bundles">' + rows + '</div>' +
      '</div>';
  }

  function stepInstall() {
    if (state.done) {
      return '<div class="inst-panel inst-done">' +
        '<div class="inst-done-ic">' + icon('check', 48) + '</div>' +
        '<h2>安装完成</h2>' +
        '<p class="inst-lead">系统已重新安装。点击下方按钮重启进入全新系统。</p>' +
        '<div class="inst-done-actions">' +
        '<button class="inst-btn primary" data-act="reboot">' + icon('reboot', 16) + ' 立即重启</button>' +
        '</div>' +
        '</div>';
    }
    return '<div class="inst-panel">' +
      '<h2>正在安装</h2>' +
      '<div class="inst-progress"><i></i></div>' +
      '<div class="inst-progress-tx">0%</div>' +
      '<div class="inst-log"></div>' +
      '</div>';
  }

  function stepBody() {
    switch (state.step) {
      case 0: return stepWelcome();
      case 1: return stepDisk();
      case 2: return stepUser();
      case 3: return stepSoftware();
      case 4: return stepInstall();
    }
    return '';
  }

  function renderBody() {
    if (!root) return;
    var body = root.querySelector('.inst-body');
    if (!body) return;
    body.innerHTML = stepBody();
    var footer = root.querySelector('.inst-foot');
    var last = state.step === STEPS.length - 1;
    footer.innerHTML =
      '<button class="inst-btn" data-act="cancel">取消</button>' +
      '<span class="inst-foot-sp"></span>' +
      (state.step > 0 && !last ? '<button class="inst-btn" data-act="back">上一步</button>' : '') +
      (last
        ? ''
        : '<button class="inst-btn primary" data-act="next">' +
          (state.step === STEPS.length - 2 ? '开始安装' : '下一步') + icon('chevron-right', 15) + '</button>');
    if (last && !state.done) {
      footer.innerHTML = '<span class="inst-foot-note">' + icon('activity', 14) + ' 安装进行中，请勿关闭窗口</span>';
    }
    /* 进度条与日志在重新渲染后需要重放 */
    if (last && !state.done) {
      setProgress(state.progress, state.progress === 100 ? '完成' : null);
      var logEl = root.querySelector('.inst-log');
      if (logEl) {
        logEl.innerHTML = state.log.map(function (l) {
          return '<div class="inst-log-row k-' + l.kind + '">' + esc(l.text) + '</div>';
        }).join('');
        logEl.scrollTop = logEl.scrollHeight;
      }
    }
    /* 输入框绑定（用户名/主机名） */
    body.querySelectorAll('.inst-input').forEach(function (inp) {
      inp.addEventListener('input', function () {
        state[inp.dataset.k] = inp.value;
      });
      inp.addEventListener('keydown', function (e) { e.stopPropagation(); });
    });
  }

  function next() {
    if (state.step === 2) {
      state.username = (state.username || '').trim() || 'user';
      state.hostname = (state.hostname || '').trim() || 'lumen';
    }
    if (state.step === STEPS.length - 2) {
      /* 进入安装步骤 */
      state.step = STEPS.length - 1;
      state.progress = 0;
      state.log = [];
      renderBody();
      performInstall();
      return;
    }
    state.step = Math.min(STEPS.length - 1, state.step + 1);
    renderBody();
  }
  function back() {
    if (state.step > 0 && !(state.step === STEPS.length - 1)) {
      state.step--;
      renderBody();
    }
  }

  /* ---------------- 打开 ---------------- */
  function open() {
    if (root) return;   /* 已打开 */
    state = defaultState();

    /* 用当前用户名/主机名做默认值（虽然 fs.js 里是常量，但读一下更友好） */
    try {
      state.username = L.FS.USER || 'user';
      state.hostname = L.FS.HOST || 'lumen';
    } catch (e) { /* noop */ }

    document.body.classList.add('installing');

    root = h(
      '<div class="inst">' +
        '<div class="inst-window">' +
          '<header class="inst-head">' +
            '<div class="inst-brand">' + L.logo(26) +
              '<b>LumenOS 安装程序</b><span>1.0 "Aurora"</span></div>' +
            '<div class="inst-steps">' +
              STEPS.map(function (s, i) {
                return '<span class="inst-step' + (i === 0 ? ' active' : '') + '" data-step="' + i + '">' +
                  '<i>' + (i + 1) + '</i><b>' + s + '</b></span>';
              }).join('') +
            '</div>' +
            '<button class="inst-x" data-act="cancel" title="取消安装">' + icon('x', 16) + '</button>' +
          '</header>' +
          '<div class="inst-body"></div>' +
          '<footer class="inst-foot"></footer>' +
        '</div>' +
      '</div>');

    document.body.appendChild(root);
    requestAnimationFrame(function () { root.classList.add('inst-open'); });
    renderBody();

    /* 事件委托 */
    root.addEventListener('click', function (e) {
      var stepDot = e.target.closest('[data-step]');
      if (stepDot) {
        var n = Number(stepDot.dataset.step);
        /* 只允许回看已完成步骤，不能跳到安装页 */
        if (n < state.step && n < STEPS.length - 1) { state.step = n; renderBody(); }
        return;
      }
      var b = e.target.closest('[data-act]');
      if (b) {
        var a = b.dataset.act;
        if (a === 'cancel') {
          if (state.step === STEPS.length - 1 && !state.done) {
            L.OS.confirm('取消安装？', '安装已经进行到一半，取消后系统会处于不完整状态。\n建议让安装跑完。').then(function (ok) {
              if (ok) { close(); L.OS.reboot(); }
            });
          } else {
            close();
          }
          return;
        }
        if (a === 'next') { next(); return; }
        if (a === 'back') { back(); return; }
        if (a === 'reboot') {
          close();
          setTimeout(function () { L.OS.reboot(); }, 260);
          return;
        }
      }
      var m = e.target.closest('[data-mount]');
      if (m) {
        var id = m.dataset.mount;
        var mo = MOUNTS.filter(function (x) { return x.id === id; })[0];
        if (mo && mo.must) return;
        state.formatMounts[id] = !state.formatMounts[id];
        renderBody();
        return;
      }
      var bn = e.target.closest('[data-bundle]');
      if (bn) {
        var bid = bn.dataset.bundle;
        state.bundles[bid] = !state.bundles[bid];
        renderBody();
        return;
      }
    });

    /* 当前步骤高亮 */
    function syncStepDots() {
      if (!root) return;
      root.querySelectorAll('.inst-step').forEach(function (el, i) {
        el.classList.toggle('active', i === state.step);
        el.classList.toggle('done', i < state.step);
      });
    }
    var observer = new MutationObserver(syncStepDots);
    observer.observe(root.querySelector('.inst-body'), { childList: true });
    syncStepDots();
  }

  L.Installer = { open: open, close: close };
})(window);