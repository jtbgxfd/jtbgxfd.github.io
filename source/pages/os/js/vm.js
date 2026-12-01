/* ==========================================================================
   LumenOS · 虚拟机（v86）
   浏览器里真正的 x86 模拟器：不是截图，不是远程桌面，CPU 指令在这里一条条执行。
   引擎按需从 CDN 拉取，镜像由用户选择（或使用内置的 KolibriOS 演示）。
   ========================================================================== */
(function (global) {
  'use strict';

  var L = global.Lumen;
  var apps = L.apps;
  var esc = L.ui.esc, h = L.ui.h, ic = L.ui.ic;

  var V86_VERSION = '0.5.473';
  var CDN = 'https://cdn.jsdelivr.net/npm/v86@' + V86_VERSION + '/build/';

  var engineLoading = null;
  var demoLoading = null;

  function loadEngine() {
    if (global.V86) return Promise.resolve();
    if (!engineLoading) {
      engineLoading = new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = CDN + 'libv86.js';
        s.onload = function () {
          if (global.V86) resolve();
          else reject(new Error('引擎脚本已加载，但 V86 构造器不存在'));
        };
        s.onerror = function () { reject(new Error('无法下载引擎（需要联网，文件约 350KB）')); };
        document.head.appendChild(s);
      });
      engineLoading.catch(function () { engineLoading = null; });
    }
    return engineLoading;
  }

  function loadDemo() {
    if (L.VM_DEMO) return Promise.resolve(L.VM_DEMO);
    if (!demoLoading) {
      demoLoading = new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = 'js/vm-demo.js';
        s.onload = function () { L.VM_DEMO ? resolve(L.VM_DEMO) : reject(new Error('演示镜像没有就绪')); };
        s.onerror = function () { reject(new Error('找不到 js/vm-demo.js')); };
        document.head.appendChild(s);
      });
      demoLoading.catch(function () { demoLoading = null; });
    }
    return demoLoading;
  }

  function guessKind(name, size) {
    if (/\.iso$/i.test(name || '')) return 'cdrom';
    if (size <= 2949120) return 'fda';
    return 'hda';
  }

  function fmtSize(n) {
    if (!n) return '—';
    if (n < 1024 * 1024) return (n / 1024).toFixed(0) + ' KB';
    if (n < 1024 * 1024 * 1024) return (n / 1048576).toFixed(1) + ' MB';
    return (n / 1073741824).toFixed(2) + ' GB';
  }

  function createVM(win, opts) {
    opts = opts || {};
    var emu = null;
    var current = null;          /* { name, size, kind } */
    var paused = false;
    var engineReady = false;

    var root = h(
      '<div class="vm">' +
        '<div class="vm-bar">' +
          '<span class="vm-led"></span>' +
          '<b class="vm-state">未启动</b>' +
          '<span class="vm-meta"></span>' +
          '<span class="vm-sp"></span>' +
          '<button class="vm-btn" data-act="restart" disabled>' + ic('refresh', 14) + '重启</button>' +
          '<button class="vm-btn" data-act="pause" disabled>' + ic('play', 14) + '<span>暂停</span></button>' +
          '<button class="vm-btn" data-act="release" disabled>' + ic('power', 14) + '关机</button>' +
          '<button class="vm-btn" data-act="switch">' + ic('folder-open', 14) + '换镜像</button>' +
        '</div>' +
        '<div class="vm-stage">' +
          '<div class="vm-setup">' +
            '<div class="vm-hero">' + ic('cpu', 38) + '</div>' +
            '<h1>浏览器里的 x86 虚拟机</h1>' +
            '<p class="vm-lead">这里没有截图、没有远程桌面。一颗 x86 CPU 正被逐指令模拟，' +
            '你在屏幕上看到的每一个像素，都是 guest 系统自己画出来的。</p>' +
            '<div class="vm-cards">' +
              '<div class="vm-card">' +
                '<div class="vm-card-h">' + ic('play', 17) + '<b>内置演示系统</b></div>' +
                '<p>KolibriOS · 1.44 MB 软盘镜像 · 开源，几秒开机，带图形界面和几十个小程序。</p>' +
                '<button class="vm-go" data-act="demo">启动演示</button>' +
              '</div>' +
              '<div class="vm-card">' +
                '<div class="vm-card-h">' + ic('hard-drive', 17) + '<b>载入你自己的镜像</b></div>' +
                '<p>支持 .img / .iso。Windows 98、2000、XP 都可以，镜像需要你自己准备。</p>' +
                '<button class="vm-go" data-act="pick">选择镜像文件…</button>' +
                '<input type="file" class="vm-file" accept=".img,.iso,.bin,.vhd,.qcow2" hidden>' +
              '</div>' +
            '</div>' +
            '<div class="vm-lib">' +
              '<div class="vm-lib-h">' + ic('archive', 15) + '镜像库</div>' +
              '<div class="vm-lib-row">' +
                '<div class="vm-lib-tx"><b>Windows 98</b><span>401 MB · 预装好的硬盘镜像，放在 GitHub Releases</span></div>' +
                '<button class="vm-lib-btn" data-act="w98">打开下载页</button>' +
              '</div>' +
              '<div class="vm-lib-row">' +
                '<div class="vm-lib-tx"><b>从网址直接启动</b><span>填一个允许跨域的 .img / .iso，边读边跑，不用等下完</span></div>' +
                '<input class="vm-url" spellcheck="false" placeholder="https://…/win98.img">' +
                '<button class="vm-lib-btn" data-act="url">启动</button>' +
              '</div>' +
            '</div>' +
            '<div class="vm-warn">' + ic('alert', 16) +
              '<div><b>关于 Windows 7</b>：跑不动。不是没做，是 v86 的官方兼容列表里根本没有它——' +
              'Win7 的启动 IO 与指令量约为 XP 的 5-8 倍，在浏览器里要跑几个小时。' +
              '需要真 Win7 请改用 QEMU/KVM 串流。</div>' +
            '</div>' +
            '<div class="vm-foot">' +
              '<span class="vm-engine-tip">引擎 v86 ' + V86_VERSION + ' · 首次启动需联网下载约 2.4 MB</span>' +
              '<span>内存 软盘 32 MB · 硬盘 / 光盘 256 MB</span>' +
            '</div>' +
          '</div>' +
          '<div class="vm-screen hidden"><div class="vm-text"></div><canvas></canvas></div>' +
        '</div>' +
      '</div>');

    var stage = root.querySelector('.vm-stage');
    var setup = root.querySelector('.vm-setup');
    var screen = root.querySelector('.vm-screen');
    var stateEl = root.querySelector('.vm-state');
    var metaEl = root.querySelector('.vm-meta');
    var ledEl = root.querySelector('.vm-led');
    var btnRestart = root.querySelector('[data-act="restart"]');
    var btnPause = root.querySelector('[data-act="pause"]');
    var btnRelease = root.querySelector('[data-act="release"]');
    var fileInput = root.querySelector('.vm-file');

    function setState(kind, text) {
      stateEl.textContent = text;
      ledEl.className = 'vm-led s-' + kind;
      root.dataset.state = kind;
    }

    function setMeta(t) { metaEl.textContent = t || ''; }

    function showScreen(on) {
      screen.classList.toggle('hidden', !on);
      setup.classList.toggle('hidden', on);
      btnRestart.disabled = !on;
      btnPause.disabled = !on;
      btnRelease.disabled = !on;
    }

    function updateTitle() {
      if (win && win.setTitle) win.setTitle(current ? '虚拟机 · ' + current.name : '虚拟机');
    }

    /* ------------------------------ 启动 ------------------------------ */
    function boot(src, meta) {
      current = meta;
      updateTitle();
      showScreen(true);
      setState('load', '加载引擎…');
      setMeta(meta.name + ' · ' + (meta.size ? fmtSize(meta.size) : '远程'));

      loadEngine().then(function () {
        engineReady = true;
        setState('load', '开机中…');
        /* 给浏览器一帧时间把 canvas 放进布局，v86 才能量到尺寸 */
        return new Promise(function (r) { requestAnimationFrame(function () { r(); }); });
      }).then(function () {
        var big = meta.kind !== 'fda';
        var cfg = {
          wasm_path: CDN + 'v86.wasm',
          screen_container: screen,
          bios: { buffer: L.VM_BIOS.seabios() },
          vga_bios: { buffer: L.VM_BIOS.vgabios() },
          autostart: true,
          memory_size: (big ? 256 : 32) * 1024 * 1024,
          vga_memory_size: 8 * 1024 * 1024,
          disable_speaker: true,   /* guest 用不到声卡，也避免关闭时 AudioContext 报错 */
        };
        cfg[meta.kind] = src && src.url ? { url: src.url, async: true } : { buffer: src, async: true };

        emu = new global.V86(cfg);
        paused = false;
        updatePauseBtn();

        if (emu.add_listener) {
          emu.add_listener('emulator-started', function () {
            setState('run', '运行中');
            setMeta(meta.name + ' · ' + (meta.size ? fmtSize(meta.size) : '远程') + ' · ' + (big ? '256' : '32') + 'MB');
          });
          emu.add_listener('emulator-stopped', function () {
            if (emu && !paused) setState('idle', '已停止');
          });
        }
        setState('run', '运行中');
      }).catch(function (e) {
        setState('err', '启动失败');
        setMeta('');
        showScreen(false);
        L.OS.notify('虚拟机启动失败', e.message || String(e), 'alert');
        /* 回到引导页，把失败原因留在提示里 */
        var warn = setup.querySelector('.vm-warn');
        if (warn) warn.innerHTML = ic('alert', 16) + '<div><b>上一次启动失败</b>：' + esc(e.message || String(e)) + '</div>';
      });
    }

    function shutdown() {
      var dying = emu;
      emu = null;                 /* 先断开引用，避免 destroy 期间的事件回调改状态 */
      if (dying) {
        try { dying.stop(); } catch (e) { /* noop */ }
        try { dying.destroy(); } catch (e) { /* noop */ }
      }
      paused = false;
      current = null;
      /* v86 的渲染 tick 是异步的，立刻清空 DOM 会让它踩到空节点；等一帧再清 */
      setTimeout(function () {
        if (emu) return;
        var c = screen.querySelector('canvas');
        if (c) { c.width = 0; c.height = 0; c.removeAttribute('style'); }
        var t = screen.querySelector('.vm-text');
        if (t) t.innerHTML = '';
      }, 150);
      showScreen(false);
      setState('idle', '未启动');
      setMeta('');
      updateTitle();
      updatePauseBtn();
    }

    function updatePauseBtn() {
      var label = btnPause.querySelector('span');
      if (label) label.textContent = paused ? '继续' : '暂停';
      btnPause.dataset.paused = paused ? '1' : '';
    }

    /* ------------------------------ 交互 ------------------------------ */
    root.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (!b) return;
      var act = b.dataset.act;

      if (act === 'demo') {
        b.disabled = true;
        b.textContent = '准备镜像…';
        loadDemo().then(function (demo) {
          boot(demo.buffer(), { name: demo.name, size: demo.size, kind: 'fda' });
        }).catch(function (err) {
          L.OS.notify('演示镜像加载失败', err.message, 'alert');
        }).then(function () {
          b.disabled = false;
          b.textContent = '启动演示';
        });
        return;
      }

      if (act === 'pick') { fileInput.click(); return; }

      if (act === 'w98') {
        window.open('https://github.com/Metaphorme/cadd_suite_win98/releases/tag/v0.5', '_blank', 'noopener,noreferrer');
        L.OS.notify('已在新标签页打开下载页', '下载 win98_with_CADD_Suite.img（401 MB），然后用「选择镜像文件…」载入它。', 'external');
        return;
      }

      if (act === 'url') {
        var input = root.querySelector('.vm-url');
        var u = (input.value || '').trim();
        if (!u) { input.focus(); return; }
        if (!/^https?:\/\//i.test(u)) { L.OS.notify('网址无效', '需要以 http:// 或 https:// 开头', 'alert'); return; }
        var nm = u.split('/').pop().split('?')[0] || '远程镜像';
        boot({ url: u }, { name: nm, size: 0, kind: /\.iso$/i.test(nm) ? 'cdrom' : 'hda' });
        return;
      }

      if (act === 'switch') {
        if (emu) L.OS.confirm('换一个镜像？', '当前虚拟机将被关闭，未保存的 guest 数据会丢失。').then(function (ok) {
          if (ok) shutdown();
        });
        else shutdown();
        return;
      }

      if (act === 'restart') {
        if (!emu) return;
        try { emu.restart(); setState('run', '运行中'); }
        catch (err) { L.OS.notify('重启失败', err.message, 'alert'); }
        return;
      }

      if (act === 'pause') {
        if (!emu) return;
        try {
          if (paused) { emu.run(); paused = false; setState('run', '运行中'); }
          else { emu.stop(); paused = true; setState('pause', '已暂停'); }
        } catch (err) { /* noop */ }
        updatePauseBtn();
        return;
      }

      if (act === 'release') {
        if (!emu) return;
        L.OS.confirm('关闭虚拟机', 'guest 会被立即断电，未写入磁盘的数据将丢失。').then(function (ok) {
          if (ok) shutdown();
        });
        return;
      }
    });

    fileInput.addEventListener('change', function () {
      var f = fileInput.files && fileInput.files[0];
      if (!f) return;
      var kind = guessKind(f.name, f.size);
      if (f.size > 512 * 1024 * 1024) {
        L.OS.notify('镜像很大', f.name + ' 有 ' + fmtSize(f.size) + '，需要整份读进内存，' +
          '浏览器可能会卡住甚至崩溃。建议先用精简版镜像。', 'alert');
      }
      setState('load', '读取镜像…');
      setMeta(f.name + ' · ' + fmtSize(f.size));
      var reader = new FileReader();
      reader.onload = function () {
        boot(reader.result, { name: f.name, size: f.size, kind: kind });
      };
      reader.onerror = function () {
        L.OS.notify('读取失败', '无法读取这个文件', 'alert');
        setState('idle', '未启动');
      };
      reader.readAsArrayBuffer(f);
      fileInput.value = '';
    });

    /* 点击屏幕把焦点交给 guest */
    screen.addEventListener('mousedown', function () {
      if (!emu) return;
      var c = screen.querySelector('canvas');
      if (c && c.focus) c.focus();
    });

    updateTitle();
    var tip = root.querySelector('.vm-engine-tip');
    if (tip && global.V86) tip.textContent = '引擎 v86 ' + V86_VERSION + ' · 已就绪（无需再次下载）';

    return {
      el: root,
      title: '虚拟机',
      destroy: function () { shutdown(); }
    };
  }

  Object.assign(apps, {
    vm: {
      id: 'vm', name: '虚拟机', en: 'Virtual Machine', icon: 'cpu',
      desc: '在浏览器里跑真正的 x86 系统', category: '开发',
      width: 960, height: 700, minW: 560, minH: 420, dock: true, order: 6,
      create: createVM
    }
  });

  L.VM = { create: createVM, version: V86_VERSION };
})(window);
