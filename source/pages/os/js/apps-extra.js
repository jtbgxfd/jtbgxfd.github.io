/* LumenOS · 内置应用（三）：Markdown 查看器、代码运行器 */
(function (global) {
  'use strict';
  var L = global.Lumen;
  var FS = L.FS;
  var apps = L.apps;
  var esc = L.ui.esc, h = L.ui.h, ic = L.ui.ic;

  /* ============================================================
     Markdown 查看器
     ============================================================ */
  function createMDViewer(win, opts) {
    opts = opts || {};
    var path = opts.path || null;
    var mode = 'preview';
    var scale = 14.5;
    var tocOpen = true;

    var root = h('<div class="md"><div class="md-toolbar">' +
      '<span class="md-file">' + ic('markdown', 17) + '<b>未打开文件</b></span>' +
      '<span class="md-spacer"></span>' +
      '<button class="md-btn" data-act="toc" title="切换大纲">' + ic('list', 16) + '</button>' +
      '<span class="md-vsep"></span>' +
      '<button class="md-btn" data-act="smaller" title="缩小字号">A−</button>' +
      '<button class="md-btn" data-act="bigger" title="放大字号">A+</button>' +
      '<span class="md-vsep"></span>' +
      '<button class="md-btn" data-act="mode" title="源码 / 预览">' + ic('code', 16) + '<span>源码</span></button>' +
      '<button class="md-btn" data-act="open">' + ic('folder-open', 16) + '<span>打开</span></button>' +
      '<button class="md-btn primary" data-act="edit">' + ic('edit', 16) + '<span>编辑</span></button>' +
      '</div><div class="md-main"><aside class="md-toc"><div class="md-toc-head">大纲</div>' +
      '<div class="md-toc-list"></div></aside><div class="md-scroll"><article class="md-body"></article></div></div></div>');

    var bodyEl = root.querySelector('.md-body');
    var scrollEl = root.querySelector('.md-scroll');
    var tocEl = root.querySelector('.md-toc');
    var tocList = root.querySelector('.md-toc-list');
    var fileEl = root.querySelector('.md-file b');
    var tocBtn = root.querySelector('[data-act="toc"]');

    function render() {
      if (!path) {
        var sample = FS.HOME + '/Desktop/读我.md';
        bodyEl.innerHTML = '<div class="md-welcome">' + L.logo(52) + '<h1>Markdown 查看器</h1>' +
          '<p>打开任意 <code>.md</code> 文件，即可看到渲染后的排版、代码高亮与大纲导航。</p>' +
          '<div class="md-welcome-actions"><button class="st-btn" data-act="open">' + ic('folder-open', 16) + ' 打开文件</button>' +
          (FS.exists(sample) ? '<button class="st-btn" data-act="sample">' + ic('file-text', 16) + ' 查看示例文档</button>' : '') +
          '</div><p class="md-welcome-hint">提示：在文件管理器里双击 .md 文件会自动用它打开。</p></div>';
        tocList.innerHTML = '<div class="md-toc-empty">—</div>';
        fileEl.textContent = '未打开文件';
        win.setTitle('Markdown 查看器');
        return;
      }
      var src = '';
      try { src = FS.read(path); }
      catch (e) {
        bodyEl.innerHTML = '<div class="md-welcome"><h1>无法读取文件</h1><p>' + esc(e.message) + '</p></div>';
        return;
      }
      var parsed = L.MD.parse(src);
      if (mode === 'preview') {
        bodyEl.innerHTML = parsed.html || '<div class="md-welcome"><p>这个文件是空的。</p></div>';
      } else {
        bodyEl.innerHTML = '<pre class="md-source">' + esc(src) + '</pre>';
      }
      bodyEl.style.fontSize = scale + 'px';
      fileEl.textContent = FS.shortPath(path);
      var tocItems = parsed.toc.filter(function (t) { return t.level <= 4; });
      tocList.innerHTML = tocItems.length ? tocItems.map(function (t, i) {
        return '<button class="md-toc-item lv' + t.level + '" data-h="' + t.id + '">' + esc(t.text) + '</button>';
      }).join('') : '<div class="md-toc-empty">没有标题</div>';
      win.setTitle(FS.basename(path) + (mode === 'source' ? ' · 源码' : ''));
      root.querySelector('[data-act="mode"] span').textContent = mode === 'preview' ? '源码' : '预览';
    }

    function openFile(p) {
      path = FS.normalize(p);
      mode = 'preview';
      scrollEl.scrollTop = 0;
      render();
    }

    root.addEventListener('click', function (e) {
      var tocItem = e.target.closest('.md-toc-item');
      if (tocItem) {
        var target = document.getElementById(tocItem.dataset.h);
        if (target) target.scrollIntoView({ behavior: L.OS.state.reduceMotion ? 'auto' : 'smooth', block: 'start' });
        root.querySelectorAll('.md-toc-item').forEach(function (b) { b.classList.remove('active'); });
        tocItem.classList.add('active');
        return;
      }
      var link = e.target.closest('.md-link');
      if (link) {
        e.preventDefault();
        var href = link.dataset.href || '';
        if (href.indexOf('about:') === 0 || href.indexOf('docs://') === 0) L.OS.openApp('browser', { url: href });
        else if (/^https?:/.test(href)) L.OS.notify('离线环境', '这个演示不会访问互联网：' + href, 'globe');
        else if (FS.exists(href)) L.OS.openPath(href);
        else L.OS.notify('链接目标不存在', href, 'alert');
        return;
      }
      var b = e.target.closest('[data-act]'); if (!b) return;
      var act = b.dataset.act;
      if (act === 'open') L.OS.filePicker(function (p) { openFile(p); });
      else if (act === 'sample') openFile(FS.HOME + '/Desktop/读我.md');
      else if (act === 'mode') { mode = mode === 'preview' ? 'source' : 'preview'; render(); }
      else if (act === 'bigger') { scale = Math.min(22, scale + 1); render(); }
      else if (act === 'smaller') { scale = Math.max(11, scale - 1); render(); }
      else if (act === 'toc') {
        tocOpen = !tocOpen;
        tocEl.classList.toggle('collapsed', !tocOpen);
        tocBtn.classList.toggle('on', tocOpen);
      } else if (act === 'edit') {
        if (path) L.OS.openApp('editor', { path: path });
        else L.OS.notify('没有打开的文件', '请先打开一个 Markdown 文件', 'info');
      }
    });

    var unsub = FS.onChange(function () {
      var top = scrollEl.scrollTop;
      render();
      scrollEl.scrollTop = top;
    });
    tocBtn.classList.add('on');
    render();
    return { el: root, title: 'Markdown 查看器', destroy: unsub };
  }

  /* ============================================================
     代码运行器（JavaScript 真实执行 / Shell 真实调用 / Python 演示）
     ============================================================ */
  var SAMPLES = {
    js: '// 这段代码会真的在浏览器里执行\n' +
        'const nums = [3, 1, 4, 1, 5, 9, 2, 6, 5, 3];\n\n' +
        'console.log("原始数组 :", nums.join(", "));\n' +
        'console.log("排序后   :", [...nums].sort((a, b) => a - b).join(", "));\n' +
        'console.log("求和     :", nums.reduce((a, b) => a + b, 0));\n' +
        'console.log("最大值   :", Math.max(...nums));\n\n' +
        'const fib = n => (n < 2 ? n : fib(n - 1) + fib(n - 2));\n' +
        'console.log("斐波那契 :", Array.from({ length: 10 }, (_, i) => fib(i)).join(" "));\n\n' +
        '// 支持 await\n' +
        'await new Promise(r => setTimeout(r, 120));\n' +
        'console.log("异步任务完成 ✓");\n\n' +
        'return "返回值也会显示在输出里";\n',
    sh: 'ls -la /etc\n' +
        'echo "Hello from LumenOS shell"\n' +
        'cat /etc/os-release | grep NAME\n' +
        'tree ~/Desktop\n',
    py: '# Python 演示模式：仅支持 print(...)\n' +
        'print("Hello from Python on LumenOS")\n' +
        'print(1 + 2 * 3)\n' +
        '# 需要完整运行时请切换到 JavaScript\n'
  };
  var LANG_LABEL = { js: 'JavaScript', sh: 'Shell', py: 'Python' };

  function createRunner(win, opts) {
    opts = opts || {};
    var path = opts.path || null;
    var lang = opts.lang || 'js';
    var dirty = false;
    var running = false;

    var root = h('<div class="rn"><div class="rn-toolbar">' +
      '<select class="rn-lang" aria-label="语言">' +
        '<option value="js">JavaScript</option><option value="sh">Shell</option><option value="py">Python（演示）</option>' +
      '</select>' +
      '<button class="rn-run" data-act="run">' + ic('run', 16) + '<span>运行</span></button>' +
      '<button class="rn-btn" data-act="example">' + ic('sparkles', 16) + '示例</button>' +
      '<button class="rn-btn" data-act="open">' + ic('folder-open', 16) + '打开</button>' +
      '<button class="rn-btn" data-act="save">' + ic('save', 16) + '保存</button>' +
      '<span class="rn-spacer"></span><span class="rn-file">未保存</span></div>' +
      '<div class="rn-editor"><div class="rn-gutter"></div><textarea class="rn-code" spellcheck="false" wrap="off"></textarea></div>' +
      '<div class="rn-console"><div class="rn-console-head"><span>输出</span><small class="rn-time"></small><span class="rn-spacer"></span>' +
      '<button data-act="clear">' + ic('trash', 14) + ' 清空</button></div><div class="rn-out"></div>' +
      '<div class="rn-status"><span class="rn-lang-label"></span><span>Ctrl + Enter 运行</span></div></div></div>');

    var codeEl = root.querySelector('.rn-code');
    var gutter = root.querySelector('.rn-gutter');
    var outEl = root.querySelector('.rn-out');
    var timeEl = root.querySelector('.rn-time');
    var fileEl = root.querySelector('.rn-file');
    var langEl = root.querySelector('.rn-lang');

    codeEl.value = SAMPLES.js;
    langEl.value = lang;

    function setFile() {
      fileEl.textContent = path ? FS.shortPath(path) : '未保存' + (dirty ? ' *' : '');
      win.setTitle(('运行器 — ' + (path ? FS.basename(path) : '未命名')) + (dirty ? ' •' : ''));
    }
    function lines() { return codeEl.value.split('\n').length; }
    function drawGutter() {
      var n = lines(), s = '';
      for (var i = 1; i <= n; i++) s += i + '<br>';
      gutter.innerHTML = s;
    }
    function write(line, type) {
      var div = document.createElement('div');
      div.className = 'rn-line ' + (type || 'log');
      div.textContent = (type === 'error' ? '✕ ' : type === 'warn' ? '! ' : type === 'result' ? '' : '› ') + line;
      outEl.appendChild(div);
      outEl.scrollTop = outEl.scrollHeight;
      if (outEl.children.length > 400) outEl.removeChild(outEl.firstChild);
    }
    function clearOut() { outEl.innerHTML = ''; timeEl.textContent = ''; }

    function fmt(v) {
      if (typeof v === 'string') return v;
      if (v === undefined) return 'undefined';
      if (v === null) return 'null';
      if (typeof v === 'function') return '[Function ' + (v.name || 'anonymous') + ']';
      if (v instanceof Error) return v.message;
      try {
        var s = JSON.stringify(v);
        return s === undefined ? String(v) : s;
      } catch (e) { return String(v); }
    }

    function runJS(code) {
      var started = performance.now();
      var fake = {
        log: function () { write(Array.prototype.slice.call(arguments).map(fmt).join(' '), 'log'); },
        info: function () { write(Array.prototype.slice.call(arguments).map(fmt).join(' '), 'info'); },
        warn: function () { write(Array.prototype.slice.call(arguments).map(fmt).join(' '), 'warn'); },
        error: function () { write(Array.prototype.slice.call(arguments).map(fmt).join(' '), 'error'); },
        table: function (v) { write(fmt(v), 'log'); },
        time: function (l) { write((l || 'timer') + ': …', 'info'); },
        timeEnd: function (l) { write((l || 'timer') + ': ' + (performance.now() - started).toFixed(2) + ' ms', 'info'); }
      };
      try {
        var fn = new Function('console', '"use strict";\nreturn (async function(){\n' + code + '\n})();');
        var result = fn(fake);
        return Promise.resolve(result).then(function (v) {
          if (v !== undefined) write('↩ ' + fmt(v), 'result');
          return performance.now() - started;
        }, function (e) {
          write((e && e.name ? e.name + ': ' : '') + (e && e.message || String(e)), 'error');
          return performance.now() - started;
        });
      } catch (e) {
        write((e && e.name ? e.name + ': ' : '') + (e && e.message || String(e)), 'error');
        return Promise.resolve(performance.now() - started);
      }
    }

    function runPython(code) {
      code.split('\n').forEach(function (line) {
        var t = line.trim();
        if (!t || t.charAt(0) === '#') return;
        var m = t.match(/^print\s*\((.*)\)\s*$/);
        if (m) {
          var arg = m[1].trim();
          var str = arg.match(/^(['"])([\s\S]*)\1$/);
          if (str) { write(str[2], 'log'); return; }
          try { write(String(new Function('return (' + arg + ')')()), 'log'); }
          catch (e) { write('无法求值: ' + arg, 'error'); }
          return;
        }
        write('演示模式跳过：' + t, 'warn');
      });
      write('Python 由内置迷你解释器模拟（仅支持 print），执行完整代码请切换 JavaScript。', 'info');
    }

    function run() {
      if (running) return;
      clearOut();
      var code = codeEl.value;
      if (!code.trim()) { write('没有可运行的代码', 'warn'); return; }
      running = true;
      root.querySelector('.rn-run').classList.add('busy');
      root.querySelector('.rn-run span').textContent = '运行中';
      var finish = function (ms) {
        running = false;
        root.querySelector('.rn-run').classList.remove('busy');
        root.querySelector('.rn-run span').textContent = '运行';
        timeEl.textContent = '用时 ' + (ms || 0).toFixed(1) + ' ms · ' + LANG_LABEL[lang];
      };
      if (lang === 'js') {
        runJS(code).then(finish);
      } else if (lang === 'sh') {
        try {
          var out = L.Terminal.exec(code, FS.HOME);
          if (out) out.split('\n').forEach(function (l) { write(l, 'log'); });
          else write('（脚本执行完成，无输出）', 'info');
        } catch (e) { write(e.message, 'error'); }
        finish(0);
      } else {
        runPython(code);
        finish(0);
      }
    }

    function save() {
      if (!path) {
        var ext = lang === 'sh' ? '.sh' : lang === 'py' ? '.py' : '.js';
        return L.OS.prompt('保存脚本', FS.HOME + '/Documents/script' + ext).then(function (v) {
          if (!v) return;
          path = FS.normalize(v);
          doSave();
        });
      }
      doSave();
    }
    function doSave() {
      try {
        FS.write(path, codeEl.value);
        dirty = false; setFile();
        L.OS.notify('脚本已保存', FS.shortPath(path), 'save');
      } catch (e) { L.OS.notify('保存失败', e.message, 'alert'); }
    }

    root.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]'); if (!b) return;
      var act = b.dataset.act;
      if (act === 'run') run();
      else if (act === 'clear') clearOut();
      else if (act === 'example') {
        codeEl.value = SAMPLES[lang] || SAMPLES.js;
        dirty = true; drawGutter(); setFile();
        write('已载入 ' + LANG_LABEL[lang] + ' 示例代码，点击「运行」试试。', 'info');
      } else if (act === 'open') {
        L.OS.filePicker(function (p) {
          try {
            codeEl.value = FS.read(p);
            path = p; dirty = false;
            var ext = (p.split('.').pop() || '').toLowerCase();
            lang = ext === 'py' ? 'py' : (ext === 'sh' || ext === 'bash') ? 'sh' : 'js';
            langEl.value = lang;
            drawGutter(); setFile();
            write('已打开 ' + FS.shortPath(p), 'info');
          } catch (err) { L.OS.notify('打开失败', err.message, 'alert'); }
        });
      } else if (act === 'save') save();
    });
    langEl.addEventListener('change', function () {
      lang = langEl.value;
      root.querySelector('.rn-lang-label').textContent = LANG_LABEL[lang] + (lang === 'py' ? ' · 演示' : '');
      clearOut();
    });
    codeEl.addEventListener('input', function () { dirty = true; drawGutter(); setFile(); });
    codeEl.addEventListener('scroll', function () { gutter.scrollTop = codeEl.scrollTop; });
    codeEl.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(); }
      else if (e.key === 's' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); }
      else if (e.key === 'Tab') {
        e.preventDefault();
        var s = codeEl.selectionStart, en = codeEl.selectionEnd;
        codeEl.value = codeEl.value.slice(0, s) + '  ' + codeEl.value.slice(en);
        codeEl.selectionStart = codeEl.selectionEnd = s + 2;
        dirty = true; drawGutter();
      }
    });

    root.querySelector('.rn-lang-label').textContent = LANG_LABEL[lang];
    if (path) {
      try { codeEl.value = FS.read(path); } catch (e) { /* 忽略 */ }
    }
    drawGutter(); setFile();
    write('就绪。这段 JavaScript 会真实执行：支持 console.*、async/await、return。', 'info');
    setTimeout(function () { codeEl.scrollTop = 0; gutter.scrollTop = 0; }, 150);
    return { el: root, title: '代码运行器', focus: function () { codeEl.focus(); } };
  }

  Object.assign(apps, {
    mdviewer: {
      id: 'mdviewer', name: 'Markdown 查看器', en: 'Markdown Viewer', icon: 'markdown',
      desc: '渲染 .md 文档与大纲', category: '实用工具',
      width: 900, height: 620, minW: 560, minH: 400, dock: false, order: 11, create: createMDViewer
    },
    runner: {
      id: 'runner', name: '代码运行器', en: 'Code Runner', icon: 'run',
      desc: '真实执行 JavaScript', category: '开发',
      width: 820, height: 620, minW: 560, minH: 420, dock: true, order: 4, create: createRunner
    },
    vim: {
      id: 'vim', name: 'Vim', en: 'Vim', icon: 'code',
      desc: '模态编辑器 · hjkl / i / :wq', category: '开发',
      width: 900, height: 640, minW: 520, minH: 340, dock: true, order: 5,
      create: function (win, opts) { return L.Vim.createApp(win, opts || {}); }
    }
  });
})(window);
