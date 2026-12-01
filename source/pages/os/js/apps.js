/* LumenOS · 内置应用（一）：文件管理器、文本编辑器、图片预览、便签、关于、终端 */
(function (global) {
  'use strict';
  var L = global.Lumen || (global.Lumen = {});
  var FS = L.FS;
  var apps = L.apps || (L.apps = {});

  /* ---------------- 公共工具 ---------------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function h(html) {
    var t = document.createElement('template');
    t.innerHTML = String(html).trim();
    return t.content.firstElementChild;
  }
  function ic(name, size, cls) { return L.icon(name, size, cls); }
  function fmtDate(ts) {
    var d = new Date(ts || Date.now());
    return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }
  function human(n) {
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1024 / 1024).toFixed(1) + ' MB';
  }
  var TEXT_EXT = ['txt', 'md', 'log', 'conf', 'cfg', 'ini', 'json', 'js', 'py', 'sh', 'html', 'css', 'svg', 'c', 'cpp', 'yaml', 'yml', 'bashrc', 'profile', ''];

  /* ============================================================
     文件管理器
     ============================================================ */
  var SIDEBAR = [
    { group: '快捷方式', items: [
      { name: '主页', icon: 'home', path: FS.HOME },
      { name: '桌面', icon: 'desktop', path: FS.HOME + '/Desktop' },
      { name: '文档', icon: 'documents', path: FS.HOME + '/Documents' },
      { name: '下载', icon: 'downloads', path: FS.HOME + '/Downloads' },
      { name: '图片', icon: 'pictures', path: FS.HOME + '/Pictures' },
      { name: '音乐', icon: 'music', path: FS.HOME + '/Music' },
      { name: '视频', icon: 'video', path: FS.HOME + '/Videos' }
    ] },
    { group: '系统位置', items: [
      { name: '此电脑', icon: 'computer', path: '/' },
      { name: '系统配置 /etc', icon: 'folder', path: '/etc' },
      { name: '程序 /usr', icon: 'folder', path: '/usr' },
      { name: '临时目录 /tmp', icon: 'folder', path: '/tmp' }
    ] },
    { group: '其他', items: [
      { name: '回收站', icon: 'trash', path: 'trash:' }
    ] }
  ];

  function createFiles(win, opts) {
    opts = opts || {};
    var startTrash = opts.path === 'trash:';
    var initial = startTrash ? FS.HOME : (opts.path ? FS.normalize(opts.path) : FS.HOME);
    if (!FS.isDir(initial)) initial = FS.dirname(initial);
    var cwd = initial, history = [startTrash ? 'trash:' : initial], hIdx = 0;
    var view = 'grid', selected = null, filter = '', isTrash = startTrash;

    var root = h('<div class="fm">' +
      '<div class="fm-toolbar">' +
        '<div class="fm-nav">' +
          '<button class="fm-btn" data-act="back" title="后退">' + ic('chevron-left', 18) + '</button>' +
          '<button class="fm-btn" data-act="forward" title="前进">' + ic('chevron-right', 18) + '</button>' +
          '<button class="fm-btn" data-act="up" title="上一级">' + ic('arrow-up', 17) + '</button>' +
          '<button class="fm-btn" data-act="home" title="主页">' + ic('home', 17) + '</button>' +
        '</div>' +
        '<div class="fm-address-wrap"><span class="fm-addr-icon">' + ic('folder', 14) + '</span><input class="fm-address" spellcheck="false"></div>' +
        '<div class="fm-search-wrap">' + ic('search', 15) + '<input class="fm-search" placeholder="搜索当前目录" spellcheck="false"></div>' +
        '<div class="fm-spacer"></div>' +
        '<button class="fm-btn" data-act="newfile" title="新建文件">' + ic('file-plus', 17) + '</button>' +
        '<button class="fm-btn" data-act="newfolder" title="新建文件夹">' + ic('folder-plus', 17) + '</button>' +
        '<button class="fm-btn" data-act="view" title="切换视图">' + ic('layout-grid', 17) + '</button>' +
      '</div>' +
      '<div class="fm-main">' +
        '<div class="fm-sidebar"></div>' +
        '<div class="fm-content">' +
          '<div class="fm-crumbs"></div>' +
          '<div class="fm-trash-bar hidden"><span></span><button class="st-btn small" data-act="empty-trash">清空回收站</button></div>' +
          '<div class="fm-scroll"><div class="fm-grid"></div></div>' +
          '<div class="fm-status"></div>' +
        '</div>' +
      '</div></div>');

    var addr = root.querySelector('.fm-address');
    var search = root.querySelector('.fm-search');
    var grid = root.querySelector('.fm-grid');
    var crumbs = root.querySelector('.fm-crumbs');
    var status = root.querySelector('.fm-status');
    var trashBar = root.querySelector('.fm-trash-bar');
    var sidebar = root.querySelector('.fm-sidebar');

    function renderSidebar() {
      var html = '';
      SIDEBAR.forEach(function (g) {
        html += '<div class="fm-side-group"><div class="fm-side-label">' + g.group + '</div>';
        g.items.forEach(function (it) {
          var active = (!isTrash && it.path === cwd) || (isTrash && it.path === 'trash:');
          html += '<button class="fm-side-item' + (active ? ' active' : '') + '" data-path="' + esc(it.path) + '">' +
            ic(it.icon, 17) + '<span>' + it.name + '</span></button>';
        });
        html += '</div>';
      });
      html += '<div class="fm-storage"><div class="fm-storage-text"><span>系统盘</span><span>12 GB / 64 GB</span></div>' +
        '<div class="fm-storage-bar"><i style="width:19%"></i></div><div class="fm-storage-note">Lumen VFS · 本地存储</div></div>';
      sidebar.innerHTML = html;
    }

    function renderCrumbs() {
      if (isTrash) { crumbs.innerHTML = '<span class="fm-crumb active">' + ic('trash', 14) + ' 回收站</span>'; return; }
      var segs = cwd.split('/').filter(Boolean), acc = '', html = '';
      html += '<button class="fm-crumb" data-p="/">' + ic('hard-drive', 14) + ' 根目录</button>';
      segs.forEach(function (s, i) {
        acc += '/' + s;
        html += '<span class="fm-crumb-sep">/</span><button class="fm-crumb' + (i === segs.length - 1 ? ' active' : '') + '" data-p="' + esc(acc) + '">' + esc(s) + '</button>';
      });
      crumbs.innerHTML = html;
    }

    function currentItems() {
      if (isTrash) return FS.listTrash();
      var items = FS.list(cwd);
      if (filter) items = items.filter(function (it) { return it.name.toLowerCase().indexOf(filter.toLowerCase()) >= 0; });
      return items;
    }

    function render() {
      renderSidebar(); renderCrumbs();
      addr.value = isTrash ? '回收站' : FS.shortPath(cwd);
      trashBar.classList.toggle('hidden', !isTrash);
      trashBar.querySelector('span').textContent = isTrash ? '回收站中的项目可还原或彻底删除' : '';
      var items = currentItems();
      grid.className = 'fm-grid' + (view === 'list' ? ' list' : '');
      if (!items.length) {
        grid.innerHTML = '<div class="fm-empty">' + ic(isTrash ? 'trash' : 'folder-open', 46) +
          '<div>' + (filter ? '没有匹配的项目' : (isTrash ? '回收站是空的' : '此文件夹为空')) + '</div>' +
          '<span>' + (filter ? '试试其他关键字' : '拖入文件或点击工具栏的「新建」创建内容') + '</span></div>';
      } else {
        grid.innerHTML = items.map(function (it) {
          var ico = L.fileIcon(it.name, it.type === 'dir');
          var meta = it.type === 'dir' ? it.size + ' 个项目' : human(it.size);
          return '<button class="fm-item' + (selected === it.name ? ' selected' : '') + '" data-name="' + esc(it.name) + '" data-type="' + it.type + '">' +
            '<span class="fm-item-icon ' + (it.type === 'dir' ? 'is-dir' : 'is-file') + '">' + ic(ico, view === 'grid' ? 34 : 21) + '</span>' +
            '<span class="fm-item-name">' + esc(it.name) + '</span>' +
            '<span class="fm-item-meta">' + esc(meta) + ' · ' + fmtDate(it.mtime) + '</span></button>';
        }).join('');
      }
      status.innerHTML = '<span>' + items.length + ' 个项目' + (selected ? ' · 已选中 1 个' : '') + '</span>' +
        '<span>' + (isTrash ? '回收站' : esc(cwd)) + '</span>';
      win.setTitle(isTrash ? '回收站' : (cwd === FS.HOME ? '主页' : FS.basename(cwd)));
    }

    /* 选中态只在原地改 class，绝不重建列表：
       一旦 click 里重写 grid.innerHTML，元素被替换，浏览器就不再把
       第二次点击判定为同一元素的 dblclick，双击打开会彻底失效。 */
    function paintStatus() {
      var n = grid.querySelectorAll('.fm-item').length;
      status.innerHTML = '<span>' + n + ' 个项目' + (selected ? ' · 已选中 1 个' : '') + '</span>' +
        '<span>' + (isTrash ? '回收站' : esc(cwd)) + '</span>';
    }
    function select(name) {
      if (selected === name) return;
      selected = name;
      var nodes = grid.querySelectorAll('.fm-item');
      for (var i = 0; i < nodes.length; i++) {
        nodes[i].classList.toggle('selected', nodes[i].dataset.name === selected);
      }
      paintStatus();
    }

    function navigate(p, push) {
      if (p === 'trash:') { isTrash = true; selected = null; }
      else {
        p = FS.normalize(p);
        if (!FS.isDir(p)) { L.OS.notify('无法打开', p + ' 不是目录', 'alert'); return; }
        isTrash = false; cwd = p; selected = null;
      }
      filter = ''; search.value = '';
      if (push !== false) {
        history = history.slice(0, hIdx + 1);
        history.push(isTrash ? 'trash:' : cwd);
        hIdx = history.length - 1;
      }
      render();
    }
    function goHistory(delta) {
      var target = hIdx + delta;
      if (target < 0 || target >= history.length) return;
      hIdx = target;
      var p = history[hIdx];
      if (p === 'trash:') { isTrash = true; } else { isTrash = false; cwd = p; }
      selected = null; render();
    }
    function fullPath(name) { return (cwd === '/' ? '' : cwd) + '/' + name; }

    function openItem(name, type) {
      if (isTrash) { L.OS.notify('回收站', '请先右键选择「还原」', 'info'); return; }
      var p = fullPath(name);
      if (type === 'dir') navigate(p);
      else L.OS.openPath(p);
    }

    function itemMenu(e, name, type) {
      if (isTrash) {
        L.OS.contextMenu(e.clientX, e.clientY, [
          { label: '还原', icon: 'restore', action: function () {
            try { FS.restore(name); L.OS.notify('已还原', name, 'check'); } catch (err) { L.OS.notify('还原失败', err.message, 'alert'); }
          } },
          { label: '彻底删除', icon: 'trash', danger: true, action: function () {
            L.OS.confirm('彻底删除', '「' + name + '」将被永久删除，此操作不可撤销。').then(function (ok) {
              if (ok) { FS.remove(FS.TRASH + '/' + name, null, true); L.OS.notify('已删除', name, 'trash'); }
            });
          } }
        ]);
        return;
      }
      var p = fullPath(name);
      var mdItems = /\.(md|markdown)$/i.test(name) ? [
        { label: '用 Markdown 查看器打开', icon: 'markdown', action: function () { L.OS.openApp('mdviewer', { path: p }); } }
      ] : [];
      L.OS.contextMenu(e.clientX, e.clientY, [
        { label: '打开', icon: 'external', action: function () { openItem(name, type); } },
        { label: '用文本编辑器打开', icon: 'edit', action: function () { L.OS.openApp('editor', { path: p }); } },
        { label: '用 Vim 打开', icon: 'code', action: function () { L.OS.openApp('vim', { path: p }); } },
        { label: '用 VS Code 打开', icon: 'file-code', action: function () { L.OS.openApp('vscode', { path: p }); } }
      ].concat(mdItems).concat([
        { divider: true },
        { label: '重命名', icon: 'edit', action: function () {
          L.OS.prompt('重命名', name).then(function (v) {
            if (!v || v === name) return;
            try { FS.move(p, (cwd === '/' ? '' : cwd) + '/' + v); selected = v; } catch (err) { L.OS.notify('重命名失败', err.message, 'alert'); }
          });
        } },
        { label: '复制路径', icon: 'copy', action: function () { L.OS.copyText(p); L.OS.notify('已复制路径', p, 'copy'); } },
        { label: '在终端中打开', icon: 'terminal', action: function () {
          L.OS.openApp('terminal', { cwd: type === 'dir' ? p : cwd });
        } },
        { divider: true },
        { label: '属性', icon: 'info', action: function () {
          var s = FS.stat(p);
          L.OS.alert('属性 — ' + name,
            '<div class="prop-table"><div><span>名称</span><b>' + esc(name) + '</b></div>' +
            '<div><span>类型</span><b>' + (type === 'dir' ? '文件夹' : '文本文档') + '</b></div>' +
            '<div><span>位置</span><b>' + esc(cwd) + '</b></div>' +
            '<div><span>大小</span><b>' + (type === 'dir' ? s.size + ' 个项目' : human(s.size)) + '</b></div>' +
            '<div><span>修改时间</span><b>' + fmtDate(s.mtime) + '</b></div>' +
            '<div><span>权限</span><b>' + esc(s.mode) + '</b></div>' +
            '<div><span>所有者</span><b>' + s.owner + '</b></div></div>');
        } },
        { label: '移到回收站', icon: 'trash', danger: true, action: function () {
          try { FS.trash(p); selected = null; L.OS.notify('已移到回收站', name, 'trash'); }
          catch (err) { L.OS.notify('删除失败', err.message, 'alert'); }
        } }
      ]));
    }

    root.addEventListener('click', function (e) {
      var actBtn = e.target.closest('[data-act]');
      if (actBtn) {
        var a = actBtn.dataset.act;
        if (a === 'back') goHistory(-1);
        else if (a === 'forward') goHistory(1);
        else if (a === 'up') navigate(cwd === '/' ? '/' : FS.dirname(cwd));
        else if (a === 'home') navigate(FS.HOME);
        else if (a === 'view') { view = view === 'grid' ? 'list' : 'grid'; actBtn.innerHTML = ic(view === 'grid' ? 'layout-grid' : 'list', 17); render(); }
        else if (a === 'newfolder') L.OS.prompt('新建文件夹', '新建文件夹').then(function (v) {
          if (!v) return;
          try { FS.mkdir(fullPath(v)); L.OS.notify('已创建文件夹', v, 'folder'); } catch (err) { L.OS.notify('创建失败', err.message, 'alert'); }
        });
        else if (a === 'newfile') L.OS.prompt('新建文件', '未命名.txt').then(function (v) {
          if (!v) return;
          try { FS.write(fullPath(v), ''); L.OS.openApp('editor', { path: fullPath(v) }); } catch (err) { L.OS.notify('创建失败', err.message, 'alert'); }
        });
        else if (a === 'empty-trash') L.OS.confirm('清空回收站', '回收站中的所有项目将被永久删除。').then(function (ok) {
          if (ok) { FS.emptyTrash(); L.OS.notify('回收站已清空', '', 'trash'); }
        });
        return;
      }
      var crumb = e.target.closest('.fm-crumb');
      if (crumb) { navigate(crumb.dataset.p); return; }
      var side = e.target.closest('.fm-side-item');
      if (side) { navigate(side.dataset.path); return; }
    });

    grid.addEventListener('click', function (e) {
      var item = e.target.closest('.fm-item');
      select(item ? item.dataset.name : null);
    });
    grid.addEventListener('dblclick', function (e) {
      var item = e.target.closest('.fm-item');
      if (item) openItem(item.dataset.name, item.dataset.type);
    });
    /* 右键绑在整个窗口上：网格下方、滚动区的内边距都算「空白处」，
       只绑 .fm-grid 会让这些区域漏出浏览器自带的右键菜单。 */
    root.addEventListener('contextmenu', function (e) {
      var item = e.target.closest('.fm-item');
      if (item) {
        e.preventDefault();
        select(item.dataset.name);
        itemMenu(e, item.dataset.name, item.dataset.type);
        return;
      }
      /* 工具栏、侧栏、面包屑、状态栏：吞掉事件，不弹菜单 */
      if (e.target.closest('.fm-toolbar, .fm-sidebar, .fm-crumbs, .fm-status, .fm-trash-bar')) {
        e.preventDefault();
        return;
      }
      e.preventDefault();
      if (isTrash) {
        L.OS.contextMenu(e.clientX, e.clientY, [
          { label: '清空回收站', icon: 'trash', danger: true, action: function () {
            L.OS.confirm('清空回收站', '回收站中的所有项目将被永久删除。').then(function (ok) {
              if (ok) { FS.emptyTrash(); L.OS.notify('回收站已清空', '', 'trash'); }
            });
          } },
          { divider: true },
          { label: '回到主页', icon: 'home', action: function () { navigate(FS.HOME); } }
        ]);
        return;
      }
      L.OS.contextMenu(e.clientX, e.clientY, [
        { label: '新建文件夹', icon: 'folder-plus', action: function () { root.querySelector('[data-act="newfolder"]').click(); } },
        { label: '新建文件', icon: 'file-plus', action: function () { root.querySelector('[data-act="newfile"]').click(); } },
        { label: '新建 Markdown', icon: 'markdown', action: function () {
          L.OS.prompt('新建 Markdown', '未命名.md').then(function (v) {
            if (!v) return;
            var p = fullPath(v);
            try { FS.write(p, '# ' + v.replace(/\.md$/i, '') + '\n\n'); L.OS.openApp('mdviewer', { path: p }); }
            catch (err) { L.OS.notify('创建失败', err.message, 'alert'); }
          });
        } },
        { divider: true },
        { label: '在终端中打开', icon: 'terminal', action: function () { L.OS.openApp('terminal', { cwd: cwd }); } },
        { label: '刷新', icon: 'refresh', action: function () { render(); } },
        { label: '回到主页', icon: 'home', action: function () { navigate(FS.HOME); } },
        { divider: true },
        { label: '更改壁纸…', icon: 'wallpaper', action: function () { L.OS.openApp('settings', { section: 'appearance' }); } }
      ]);
    });
    addr.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { navigate(addr.value === '回收站' ? 'trash:' : addr.value); addr.blur(); }
    });
    search.addEventListener('input', function () { filter = search.value.trim(); render(); });
    var unsub = FS.onChange(render);
    render();
    return { el: root, title: '文件', destroy: unsub };
  }

  /* ============================================================
     文本编辑器
     ============================================================ */
  function createEditor(win, opts) {
    opts = opts || {};
    var path = opts.path || null;
    var dirty = false;
    var root = h('<div class="ed">' +
      '<div class="ed-toolbar">' +
        '<button class="ed-btn" data-act="new" title="新建 Ctrl+N">' + ic('file-plus', 16) + '新建</button>' +
        '<button class="ed-btn" data-act="open" title="打开 Ctrl+O">' + ic('folder-open', 16) + '打开</button>' +
        '<button class="ed-btn primary" data-act="save" title="保存 Ctrl+S">' + ic('save', 16) + '保存</button>' +
        '<span class="ed-sep"></span><span class="ed-path"></span><span class="ed-spacer"></span><span class="ed-state"></span>' +
      '</div>' +
      '<div class="ed-body"><div class="ed-gutter"></div><textarea class="ed-area" wrap="off" spellcheck="false" placeholder="开始输入…"></textarea></div>' +
      '<div class="ed-status"><span class="ed-pos">行 1, 列 1</span><span class="ed-charset">UTF-8 · LF · 纯文本</span><span class="ed-count">0 字符</span></div></div>');
    var area = root.querySelector('.ed-area');
    var gutter = root.querySelector('.ed-gutter');
    var pathEl = root.querySelector('.ed-path');
    var stateEl = root.querySelector('.ed-state');
    var posEl = root.querySelector('.ed-pos');
    var countEl = root.querySelector('.ed-count');

    function setTitle() { win.setTitle((dirty ? '• ' : '') + (path ? FS.basename(path) : '未命名文档')); }
    function setDirty(v) {
      dirty = v;
      stateEl.textContent = v ? '未保存' : (path ? '已保存' : '新文件');
      stateEl.className = 'ed-state' + (v ? ' dirty' : '');
      setTitle();
    }
    function updateGutter() {
      var n = area.value.split('\n').length;
      var s = '';
      for (var i = 1; i <= n; i++) s += i + '<br>';
      gutter.innerHTML = s;
      countEl.textContent = area.value.length + ' 字符 · ' + n + ' 行';
    }
    function updatePos() {
      var before = area.value.slice(0, area.selectionStart);
      var lines = before.split('\n');
      posEl.textContent = '行 ' + lines.length + ', 列 ' + (lines[lines.length - 1].length + 1);
    }
    function load(p) {
      try {
        var content = FS.read(p);
        path = FS.normalize(p); area.value = content;
        pathEl.innerHTML = ic('file-text', 14) + esc(FS.shortPath(path));
        setDirty(false); updateGutter(); updatePos();
      } catch (e) { L.OS.notify('打开失败', e.message, 'alert'); }
    }
    function save() {
      if (!path) {
        return L.OS.prompt('保存文件', FS.HOME + '/Documents/未命名.txt').then(function (v) {
          if (!v) return;
          path = FS.normalize(v); doSave();
        });
      }
      doSave();
    }
    function doSave() {
      try {
        FS.write(path, area.value);
        pathEl.innerHTML = ic('file-text', 14) + esc(FS.shortPath(path));
        setDirty(false);
        L.OS.notify('文件已保存', FS.shortPath(path), 'save');
      } catch (e) { L.OS.notify('保存失败', e.message, 'alert'); }
    }
    function newDoc() {
      if (dirty) return L.OS.confirm('新建文档', '当前文档有未保存的修改，确定放弃吗？').then(function (ok) { if (ok) reset(); });
      reset();
    }
    function reset() { path = null; area.value = ''; pathEl.textContent = '未命名文档'; setDirty(false); updateGutter(); updatePos(); area.focus(); }

    root.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]'); if (!b) return;
      if (b.dataset.act === 'new') newDoc();
      else if (b.dataset.act === 'save') save();
      else if (b.dataset.act === 'open') L.OS.filePicker(function (p) { load(p); });
    });
    area.addEventListener('input', function () { setDirty(true); updateGutter(); updatePos(); });
    area.addEventListener('scroll', function () { gutter.scrollTop = area.scrollTop; });
    area.addEventListener('keyup', updatePos);
    area.addEventListener('click', updatePos);
    area.addEventListener('keydown', function (e) {
      if (e.key === 's' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); }
      else if (e.key === 'o' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); L.OS.filePicker(function (p) { load(p); }); }
      else if (e.key === 'n' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); newDoc(); }
      else if (e.key === 'Tab') {
        e.preventDefault();
        var s = area.selectionStart, en = area.selectionEnd;
        area.value = area.value.slice(0, s) + '    ' + area.value.slice(en);
        area.selectionStart = area.selectionEnd = s + 4;
        setDirty(true); updateGutter();
      }
    });
    if (path) load(path);
    else { pathEl.textContent = '未命名文档'; setDirty(false); updateGutter(); }
    return { el: root, title: '文本编辑器', focus: function () { area.focus(); } };
  }

  /* ============================================================
     SVG 预览器
     ============================================================ */
  function createViewer(win, opts) {
    var p = opts && opts.path;
    var content = '';
    try { content = FS.read(p); } catch (e) { content = ''; }
    var root = h('<div class="vw"><div class="vw-stage"></div><div class="vw-bar"><span></span><span>SVG · Lumen 图像查看器</span></div></div>');
    var stage = root.querySelector('.vw-stage');
    try { stage.innerHTML = content; } catch (e) { stage.textContent = '无法预览此文件'; }
    var svg = stage.querySelector('svg');
    if (svg) { svg.setAttribute('width', '100%'); svg.setAttribute('height', '100%'); }
    root.querySelector('.vw-bar span').textContent = FS.basename(p);
    return { el: root, title: '图像查看器' };
  }

  /* ============================================================
     便签
     ============================================================ */
  function createNotes(win) {
    var KEY = 'lumenos.notes.v1';
    var notes = [];
    try { notes = JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { notes = []; }
    if (!notes.length) notes = [
      { id: 1, title: '欢迎使用便签', text: '这里的内容会自动保存在浏览器本地。\n\n试试：\n· 点击左上角 + 新建便签\n· 选中便签后直接编辑\n· 用终端 echo "hello" > ~/Documents/a.txt 创建文件', time: Date.now() },
      { id: 2, title: 'LumenOS 快捷键', text: 'Super / 活动：应用概览\nCtrl + L：终端清屏\nCtrl + S：编辑器保存\nAlt + F4（演示）：关闭窗口\nEsc：关闭概览与面板\n双击标题栏：最大化', time: Date.now() }
    ];
    var activeId = notes[0].id;
    var timer = null;
    var root = h('<div class="nt"><div class="nt-side"><div class="nt-head"><span>我的便签</span><button data-act="add" title="新建便签">' + ic('plus', 17) + '</button></div><div class="nt-list"></div><div class="nt-foot">' + ic('check', 13) + ' 自动保存到本地</div></div>' +
      '<div class="nt-editor"><input class="nt-title" placeholder="标题"><textarea class="nt-area" placeholder="写点什么…"></textarea><div class="nt-meta"><span></span><button data-act="del">' + ic('trash', 15) + ' 删除便签</button></div></div></div>');
    var listEl = root.querySelector('.nt-list');
    var titleEl = root.querySelector('.nt-title');
    var areaEl = root.querySelector('.nt-area');
    var metaEl = root.querySelector('.nt-meta span');

    function persist() { try { localStorage.setItem(KEY, JSON.stringify(notes)); } catch (e) { /* noop */ } }
    function current() { return notes.filter(function (n) { return n.id === activeId; })[0]; }
    function renderList() {
      listEl.innerHTML = notes.map(function (n) {
        var preview = (n.text || '').split('\n').filter(Boolean)[0] || '空便签';
        return '<button class="nt-item' + (n.id === activeId ? ' active' : '') + '" data-id="' + n.id + '">' +
          '<b>' + esc(n.title || '无标题') + '</b><span>' + esc(preview.slice(0, 30)) + '</span></button>';
      }).join('');
    }
    function select(id) { activeId = id; var n = current(); titleEl.value = n.title; areaEl.value = n.text; metaEl.textContent = '最后编辑 ' + fmtDate(n.time); renderList(); }
    function save() {
      var n = current(); if (!n) return;
      n.title = titleEl.value; n.text = areaEl.value; n.time = Date.now();
      metaEl.textContent = '已保存 ' + fmtDate(n.time);
      clearTimeout(timer); timer = setTimeout(persist, 300);
      renderList();
    }
    root.addEventListener('click', function (e) {
      var it = e.target.closest('.nt-item');
      if (it) { select(Number(it.dataset.id)); return; }
      var b = e.target.closest('[data-act]'); if (!b) return;
      if (b.dataset.act === 'add') {
        var id = Date.now();
        notes.unshift({ id: id, title: '新便签', text: '', time: id });
        activeId = id; persist(); renderList(); select(id); titleEl.focus();
      } else if (b.dataset.act === 'del') {
        L.OS.confirm('删除便签', '确定删除「' + (current() || {}).title + '」吗？').then(function (ok) {
          if (!ok) return;
          notes = notes.filter(function (n) { return n.id !== activeId; });
          if (!notes.length) notes = [{ id: Date.now(), title: '新便签', text: '', time: Date.now() }];
          activeId = notes[0].id; persist(); renderList(); select(activeId);
        });
      }
    });
    titleEl.addEventListener('input', save);
    areaEl.addEventListener('input', save);
    renderList(); select(activeId);
    return { el: root, title: '便签' };
  }

  /* ============================================================
     关于系统
     ============================================================ */
  function createAbout(win) {
    var root = h('<div class="ab"><div class="ab-hero"><div class="ab-logo">' + L.logo(78) + '</div>' +
      '<div><div class="ab-name">LumenOS</div><div class="ab-ver">1.0 "Aurora" · GNU/Linux 6.8.0-lumen</div>' +
      '<div class="ab-tagline">一个运行在浏览器标签页里的现代 Linux 风格桌面</div></div></div>' +
      '<div class="ab-grid">' +
        '<div class="ab-card"><span>发行版</span><b>LumenOS 1.0 (Aurora)</b></div>' +
        '<div class="ab-card"><span>内核</span><b>Linux 6.8.0-lumen</b></div>' +
        '<div class="ab-card"><span>桌面环境</span><b>Lumen Shell (Web)</b></div>' +
        '<div class="ab-card"><span>窗口管理器</span><b>Lumen Compositor</b></div>' +
        '<div class="ab-card"><span>架构</span><b>x86_64 / WebAssembly-free</b></div>' +
        '<div class="ab-card"><span>用户</span><b>user@lumen</b></div>' +
      '</div>' +
      '<div class="ab-note">' + ic('info', 17) + '<div><b>哪些是真的</b><br>内核、进程、内存这些是模拟的：Shell 由 JavaScript 解释执行，' +
      '文件保存在浏览器 localStorage，<b>不会触碰你的真实磁盘</b>。但网络是真的——顶栏网络图标来自 <code>navigator.onLine</code> / ' +
      '<code>navigator.connection</code>，内置浏览器真的从互联网下载并渲染网页。若要在浏览器里跑真正的 Linux 内核，' +
      '需要 v86 / JSLinux 之类的 WebAssembly 虚拟机与磁盘镜像。</div></div>' +
      '<div class="ab-actions"><button data-act="terminal">' + ic('terminal', 16) + ' 打开终端</button>' +
      '<button data-act="settings">' + ic('settings', 16) + ' 系统设置</button>' +
      '<button data-act="docs">' + ic('help', 16) + ' 命令速查</button></div>' +
      '<div class="ab-copy">© 2026 LumenOS Project · 以 Linux 与开源桌面生态为灵感 · 纯前端实现，零依赖</div></div>');
    root.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]'); if (!b) return;
      if (b.dataset.act === 'terminal') L.OS.openApp('terminal', { command: 'neofetch' });
      else if (b.dataset.act === 'settings') L.OS.openApp('settings');
      else L.OS.openApp('browser', { url: 'docs://linux' });
    });
    return { el: root, title: '关于本系统' };
  }

  /* ---------------- 注册 ---------------- */
  Object.assign(apps, {
    files: { id: 'files', name: '文件', en: 'Files', icon: 'folder', desc: '浏览与管理文件系统', category: '系统',
      width: 900, height: 590, minW: 620, minH: 380, dock: true, order: 1, create: createFiles },
    terminal: { id: 'terminal', name: '终端', en: 'Terminal', icon: 'terminal', desc: 'Linux 风格命令行', category: '系统',
      width: 780, height: 480, minW: 480, minH: 280, dock: true, order: 2,
      create: function (win, opts) { return L.Terminal.create(win, opts); } },
    editor: { id: 'editor', name: '文本编辑器', en: 'Text Editor', icon: 'edit', desc: '编辑纯文本文件', category: '实用工具',
      width: 720, height: 520, minW: 460, minH: 320, dock: true, order: 3, create: createEditor },
    notes: { id: 'notes', name: '便签', en: 'Notes', icon: 'file-text', desc: '随手记录想法', category: '实用工具',
      width: 660, height: 450, minW: 480, minH: 320, dock: false, order: 12, create: createNotes },
    viewer: { id: 'viewer', name: '图像查看器', en: 'Image Viewer', icon: 'image', desc: '预览 SVG 图像', category: '实用工具',
      width: 540, height: 420, minW: 360, minH: 280, dock: false, order: 13, create: createViewer },
    about: { id: 'about', name: '关于本系统', en: 'About', icon: 'info', desc: '系统信息与技术说明', category: '系统',
      width: 660, height: 580, minW: 480, minH: 400, dock: true, order: 9, create: createAbout }
  });

  L.ui = { esc: esc, h: h, ic: ic, fmtDate: fmtDate, human: human, TEXT_EXT: TEXT_EXT };
  L.appsPart1 = true;
  /* ============================================================
     内置浏览器（真实加载互联网网页，受站点 X-Frame-Options 约束）
     ============================================================ */
  function pageHome() {
    var hour = new Date().getHours();
    var greet = hour < 6 ? '夜深了' : hour < 11 ? '早上好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好';
    var web = [
      { u: 'https://example.com', t: 'example.com', d: '最简示例站点', e: 1 },
      { u: 'https://www.wikipedia.org', t: 'Wikipedia', d: '自由百科全书', e: 1 },
      { u: 'https://news.ycombinator.com', t: 'Hacker News', d: '技术社区', e: 1 },
      { u: 'https://developer.mozilla.org', t: 'MDN', d: 'Web 开发文档' },
      { u: 'https://www.bing.com', t: 'Bing', d: '搜索引擎' },
      { u: 'https://github.com', t: 'GitHub', d: '代码托管' }
    ];
    var local = [
      { u: 'about:os', i: 'info', t: '关于 LumenOS', d: '了解这个桌面' },
      { u: 'docs://linux', i: 'terminal', t: 'Linux 命令速查', d: '常用命令一览' },
      { u: 'about:kernel', i: 'cpu', t: 'Linux 内核', d: '内核与发行版' },
      { u: 'about:fhs', i: 'folder', t: 'FHS 目录结构', d: '每个目录做什么' },
      { u: 'about:gnu', i: 'package', t: 'GNU 项目', d: '自由软件运动' },
      { u: 'about:shortcuts', i: 'keyboard', t: '快捷键', d: '更快地使用桌面' }
    ];
    return '<div class="br-home"><div class="br-logo">' + L.logo(54) + '</div>' +
      '<div class="br-hi">' + greet + '，user</div><div class="br-sub">输入网址即可真实访问互联网</div>' +
      '<div class="br-search">' + ic('search', 18) + '<input id="br-search" placeholder="搜索网页，或输入网址（如 example.com）" spellcheck="false"><kbd>Enter</kbd></div>' +
      '<div class="br-section-title">真实网站 · 在窗口内加载</div><div class="br-cards">' + web.map(function (l) {
        return '<button class="br-card web" data-web="' + l.u + '"><span class="br-card-ic">' + ic('globe', 21) + '</span>' +
          (l.e ? '' : '<i class="br-card-tag" title="该站点通常会拒绝被嵌入">需新标签页</i>') +
          '<b>' + l.t + '</b><small>' + l.d + '</small></button>';
      }).join('') + '</div>' +
      '<div class="br-section-title" style="margin-top:24px">LumenOS 内置文档</div><div class="br-cards">' + local.map(function (l) {
        return '<button class="br-card" data-link="' + l.u + '"><span class="br-card-ic">' + ic(l.i, 21) + '</span><b>' + l.t + '</b><small>' + l.d + '</small></button>';
      }).join('') + '</div>' +
      '<div class="br-tip">' + ic('shield', 15) + ' 网址在窗口内真实加载；若站点禁止被嵌入，用地址栏右侧的 ↗ 在新标签页打开。</div></div>';
  }
  function pageSearch(q) {
    var all = [
      { u: 'about:os', t: '关于 LumenOS — 系统概览', d: '版本、内核、桌面环境与技术说明' },
      { u: 'docs://linux', t: 'Linux 常用命令速查', d: '文件、系统、文本处理命令' },
      { u: 'about:kernel', t: 'Linux 内核是什么', d: '内核、GNU 用户空间与发行版的关系' },
      { u: 'about:gnu', t: 'GNU 项目与自由软件', d: 'GNU 工具链与 GPL 协议' },
      { u: 'about:fhs', t: 'FHS 文件系统层次标准', d: '/etc、/usr、/var 各自存放什么' },
      { u: 'about:shortcuts', t: 'LumenOS 键盘快捷键', d: '活动概览、终端、编辑器快捷键' }
    ];
    var target = 'https://www.bing.com/search?q=' + encodeURIComponent(q || '');
    var hits = all.filter(function (a) { return !q || (a.t + a.d + a.u).toLowerCase().indexOf(q.toLowerCase()) >= 0; });
    return '<div class="br-doc"><div class="br-back" data-link="home">' + ic('chevron-left', 15) + ' 返回起始页</div>' +
      '<h1>搜索 · ' + esc(q || '') + '</h1><p class="br-lead">搜索引擎通常会拒绝被嵌入窗口，所以默认在新标签页中打开。</p>' +
      '<div class="br-searching"><button class="st-btn primary" data-external="' + esc(target) + '">' + ic('globe', 16) +
      ' 在 Bing 中搜索</button><button class="st-btn" data-web="' + esc(target) + '">' + ic('external', 16) + ' 尝试在窗口内打开</button></div>' +
      '<div class="br-section-title" style="margin:24px 0 10px">内置文档结果 · ' + hits.length + '</div>' +
      (hits.length ? hits.map(function (a) {
        return '<a class="br-result" data-link="' + a.u + '"><b>' + esc(a.t) + '</b><span>' + esc(a.u) + '</span><small>' + esc(a.d) + '</small></a>';
      }).join('') : '<div class="br-none">没有匹配的内置文档，试试上面的真实搜索。</div>') + '</div>';
  }
  function pageDocs() {
    var rows = [
      ['pwd', '显示当前目录'], ['ls -la', '列出全部文件及详情'], ['cd ~/Desktop', '切换到桌面'],
      ['cat /etc/os-release', '查看系统版本'], ['tree ~', '树状显示主目录'], ['mkdir -p a/b/c', '递归创建目录'],
      ['touch note.txt', '创建空文件'], ['echo "hi" > a.txt', '写入文件'], ['echo "more" >> a.txt', '追加内容'],
      ['cat a.txt | grep hi', '管道过滤'], ['rm -r old/', '递归删除目录'], ['mv a.txt b.txt', '移动或重命名'],
      ['neofetch', '显示系统信息'], ['ps / free -h / df -h', '进程、内存、磁盘'], ['history / clear', '历史记录与清屏'],
      ['vim 读我.md', '用 Vim 编辑文件'], ['open settings', '打开系统设置'], ['theme light', '切换浅色主题']
    ];
    return '<div class="br-doc"><div class="br-back" data-link="home">' + ic('chevron-left', 15) + ' 返回起始页</div>' +
      '<h1>Linux 常用命令速查</h1><p class="br-lead">在 LumenOS 终端中，下面这些命令都可以直接使用。</p>' +
      '<div class="br-table">' + rows.map(function (r) {
        return '<div class="br-tr"><code>' + esc(r[0]) + '</code><span>' + esc(r[1]) + '</span></div>';
      }).join('') + '</div>' +
      '<div class="br-callout">' + ic('sparkles', 17) + '<div><b>试试管道与重定向</b><br><code>cat /etc/os-release | grep NAME</code><br><code>ls -la /etc > ~/Documents/etc.txt</code><br>后者会把输出真实写入虚拟文件系统，再用文件管理器打开看看。</div></div></div>';
  }
  function pageAbout(kind) {
    var data = {
      'about:os': { icon: 'info', title: '关于 LumenOS', lead: '浏览器中的现代 Linux 风格桌面环境', body:
        '<p>LumenOS 是对 Linux 桌面环境的一次前端演绎：它实现了窗口合成器（拖拽、缩放、最大化、焦点管理）、FHS 风格虚拟文件系统、Shell、文件管理器、系统监视器以及一整套设置面板。</p>' +
        '<h2>设计来源</h2><ul><li>GNOME Shell — 活动概览、顶栏、通知中心</li><li>KDE Plasma — 磨砂玻璃、悬浮 Dock、强调色系统</li><li>FHS — 文件系统层次结构标准</li><li>GNU coreutils — 命令命名与输出格式</li></ul>' +
        '<h2>移植的软件</h2><ul><li><b>Vim</b> — 模态编辑、motion、操作符、计数前缀、撤销栈、搜索与命令行，直接读写虚拟文件系统。' +
        '终端里输入 <code>vim 文件名</code> 即可启动，也可以从 Dock 或文件管理器右键打开。</li></ul>' +
        '<h2>边界</h2><p>这里没有真实的 Linux 内核。Shell 由 JavaScript 解释执行，文件保存在浏览器 localStorage。' +
        '网络部分则是<b>真的</b>：顶栏的 Wi-Fi 图标读的是 <code>navigator.onLine</code> 与 <code>navigator.connection</code>，' +
        '浏览器窗口里的网页真的从互联网上下载并渲染，被 <code>X-Frame-Options</code> 拒绝的站点会提示你改用新标签页打开。' +
        '它安全、离线可用，也可以随意折腾。</p>' },
      'about:kernel': { icon: 'cpu', title: 'Linux 内核', lead: '内核不是操作系统，但它是核心', body:
        '<p>严格来说，Linux 只是<b>内核</b>：负责进程调度、内存管理、设备驱动、文件系统与网络栈。我们日常说的「Linux 系统」，通常是内核 + GNU 用户空间工具 + 桌面环境 + 应用程序组成的完整发行版，因此也有人称之为 GNU/Linux。</p>' +
        '<h2>一个发行版通常包含</h2><ul><li>Linux 内核与驱动</li><li>GNU coreutils、glibc、bash</li><li>systemd 等初始化系统</li><li>包管理器（apt / pacman / dnf）</li><li>GNOME、KDE Plasma 等桌面环境</li></ul>' +
        '<p>如果想在浏览器里跑真内核，需要 v86、JSLinux 这类 WebAssembly 虚拟机加载真实的 kernel + rootfs 镜像。</p>' },
      'about:gnu': { icon: 'package', title: 'GNU 项目', lead: '自由软件运动的起点', body:
        '<p>GNU 是「GNU is Not Unix」的递归缩写，由 Richard Stallman 于 1983 年发起，目标是构建一套完全自由的操作系统。它贡献了 GCC、glibc、coreutils、bash、Emacs 等基础组件。</p>' +
        '<h2>四项自由</h2><ul><li>为任何目的运行程序的自由</li><li>学习并修改源码的自由</li><li>再分发副本的自由</li><li>发布改进版本的自由</li></ul>' +
        '<p>GPL 通过「著佐权（copyleft）」保证这些自由在衍生作品中延续。</p>' },
      'about:fhs': { icon: 'folder', title: 'FHS 目录结构', lead: '每个目录都有它该放的东西', body:
        '<div class="br-table"><div class="br-tr"><code>/</code><span>根目录，一切的开始</span></div>' +
        '<div class="br-tr"><code>/bin</code><span>所有用户可用的基础命令</span></div>' +
        '<div class="br-tr"><code>/boot</code><span>内核与引导加载程序</span></div>' +
        '<div class="br-tr"><code>/etc</code><span>系统级配置文件</span></div>' +
        '<div class="br-tr"><code>/home</code><span>普通用户的家目录</span></div>' +
        '<div class="br-tr"><code>/proc</code><span>内核与进程的虚拟信息</span></div>' +
        '<div class="br-tr"><code>/usr</code><span>用户级程序、库与只读数据</span></div>' +
        '<div class="br-tr"><code>/var</code><span>日志、缓存等可变数据</span></div>' +
        '<div class="br-tr"><code>/tmp</code><span>临时文件</span></div></div>' +
        '<p>在 LumenOS 的文件管理器里点「此电脑」，或者在终端执行 <code>tree /</code> 就能看到一棵模拟的 FHS 树。</p>' },
      'about:shortcuts': { icon: 'keyboard', title: '键盘快捷键', lead: '用键盘更快地在桌面上移动', body:
        '<div class="br-table"><div class="br-tr"><code>Super / 活动</code><span>打开应用概览</span></div>' +
        '<div class="br-tr"><code>Esc</code><span>关闭概览、菜单与面板</span></div>' +
        '<div class="br-tr"><code>Alt + `</code><span>在同应用窗口间切换</span></div>' +
        '<div class="br-tr"><code>双击标题栏</code><span>最大化 / 还原窗口</span></div>' +
        '<div class="br-tr"><code>Ctrl + L</code><span>终端清屏</span></div>' +
        '<div class="br-tr"><code>Ctrl + C</code><span>终端取消当前输入</span></div>' +
        '<div class="br-tr"><code>Tab</code><span>终端命令 / 路径补全</span></div>' +
        '<div class="br-tr"><code>↑ / ↓</code><span>终端命令历史</span></div>' +
        '<div class="br-tr"><code>Ctrl + S / O / N</code><span>编辑器保存 / 打开 / 新建</span></div></div>' }
    }[kind] || null;
    if (!data) return null;
    return '<div class="br-doc"><div class="br-back" data-link="home">' + ic('chevron-left', 15) + ' 返回起始页</div>' +
      '<div class="br-doc-head">' + ic(data.icon, 26) + '<div><h1>' + data.title + '</h1><p class="br-lead">' + data.lead + '</p></div></div>' + data.body + '</div>';
  }
  function pageOffline(url) {
    return '<div class="br-offline">' + ic('wifi-off', 52) + '<h1>无法访问此网站</h1>' +
      '<p><code>' + esc(url || '') + '</code> 加载失败。</p>' +
      '<p class="br-lead">当前处于离线状态，或域名无法解析。接入网络后重试即可。</p>' +
      '<div class="br-offline-actions"><button class="st-btn" data-act="retry">' + ic('refresh', 16) + ' 重新加载</button>' +
      '<button class="st-btn" data-external="' + esc(url || '') + '">' + ic('external', 16) + ' 在新标签页打开</button></div>' +
      '<button class="st-btn" data-link="home">返回起始页</button></div>';
  }
  /* 已知会用 X-Frame-Options / frame-ancestors 拒绝嵌入的站点。
     命中时不再让用户盯着空白 iframe，直接给一页可读的说明与出口。 */
  var NO_EMBED = ['google.com', 'bing.com', 'github.com', 'developer.mozilla.org', 'youtube.com',
    'x.com', 'twitter.com', 'facebook.com', 'instagram.com', 'linkedin.com', 'reddit.com',
    'stackoverflow.com', 'zhihu.com', 'weibo.com', 'bilibili.com', 'baidu.com', 'taobao.com',
    'jd.com', 'qq.com', 'amazon.com', 'microsoft.com', 'apple.com', 'cloudflare.com'];
  function embedBlocked(url) {
    var host;
    try { host = new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return false; }
    return NO_EMBED.some(function (d) { return host === d || host.slice(-d.length - 1) === '.' + d; });
  }
  function pageBlocked(url) {
    var host = '';
    try { host = new URL(url).hostname; } catch (e) { host = url; }
    return '<div class="br-offline">' + ic('shield', 52) + '<h1>这个网站不允许被嵌入</h1>' +
      '<p><code>' + esc(host) + '</code> 通过 <code>X-Frame-Options</code> 或 CSP 的 <code>frame-ancestors</code> ' +
      '禁止自己的页面出现在别人的窗口里。</p>' +
      '<p class="br-lead">这是站点的安全策略，浏览器无法绕过，只能换一个真实的顶层标签页来打开它。</p>' +
      '<div class="br-offline-actions"><button class="st-btn" data-external="' + esc(url) + '">' + ic('external', 16) + ' 在新标签页打开</button>' +
      '<button class="st-btn" data-act="force-embed">' + ic('globe', 16) + ' 仍然尝试嵌入</button></div>' +
      '<button class="st-btn" data-link="home">返回起始页</button></div>';
  }

  function createBrowser(win, opts) {
    opts = opts || {};
    var initial = opts.url || 'home';
    var history = [{ kind: /^https?:/i.test(initial) ? 'web' : 'local', url: initial }];
    var hIdx = 0;
    var currentWebUrl = '';
    var loadTimer = null;
    var forceOnce = false;   /* 用户点「仍然尝试嵌入」后，本次放行 */

    var root = h('<div class="br"><div class="br-toolbar">' +
      '<button class="br-nav" data-act="back" title="后退">' + ic('chevron-left', 18) + '</button>' +
      '<button class="br-nav" data-act="forward" title="前进">' + ic('chevron-right', 18) + '</button>' +
      '<button class="br-nav" data-act="reload" title="刷新">' + ic('refresh', 16) + '</button>' +
      '<div class="br-url-wrap">' + ic('globe', 14) + '<input class="br-url" spellcheck="false" placeholder="输入网址或搜索词"></div>' +
      '<button class="br-nav" data-act="external" title="在新标签页打开">' + ic('external', 16) + '</button>' +
      '<button class="br-nav" data-act="home" title="起始页">' + ic('home', 17) + '</button>' +
      '</div><div class="br-progress"><i></i></div>' +
      '<div class="br-note hidden">' + ic('shield', 15) +
        '<div class="br-note-tx"><b>还在加载…</b> 如果迟迟一片空白，可能是这个站点用 <code>X-Frame-Options</code> 拒绝了嵌入。</div>' +
        '<button class="br-note-btn" data-act="note-ext">' + ic('external', 13) + ' 新标签页打开</button>' +
        '<button class="br-note-x" data-act="note-close" title="关闭提示">' + ic('x', 14) + '</button>' +
      '</div>' +
      '<div class="br-stage"><div class="br-local br-page"></div>' +
      '<iframe class="br-frame hidden" title="网页内容" referrerpolicy="no-referrer-when-downgrade" ' +
      'sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads"></iframe>' +
      '</div></div>');

    var local = root.querySelector('.br-local');
    var frame = root.querySelector('.br-frame');
    var urlEl = root.querySelector('.br-url');
    var progress = root.querySelector('.br-progress');
    var note = root.querySelector('.br-note');
    var notedHosts = {};        /* 每个站点只提示一次，避免反复打扰 */
    var noteTimer = null;

    function setLoading(on) { progress.classList.toggle('on', on); }
    function hideNote() { note.classList.add('hidden'); }
    function showLocal() {
      frame.classList.add('hidden');
      local.classList.remove('hidden');
      setLoading(false);
      hideNote();
    }
    function maybeNote(url) {
      /* 只有迟迟没有 load 事件（4s）才提示：正常站点先让内容呈现，不打扰 */
      clearTimeout(noteTimer);
      if (notedHosts[hostOf(url)]) { hideNote(); return; }
      noteTimer = setTimeout(function () {
        if (history[hIdx].kind !== 'web' || currentWebUrl !== url) return;
        if (!progress.classList.contains('on')) return;
        note.classList.remove('hidden');
      }, 4000);
    }
    function showFrame(url) {
      local.classList.add('hidden');
      frame.classList.remove('hidden');
      hideNote();
      if (currentWebUrl === url) {
        frame.src = 'about:blank';
        setTimeout(function () { frame.src = url; }, 60);
      } else {
        currentWebUrl = url;
        frame.src = url;
      }
      setLoading(true);
      clearTimeout(loadTimer);
      loadTimer = setTimeout(function () { setLoading(false); }, 15000);
      maybeNote(url);
    }
    frame.addEventListener('load', function () {
      if (frame.src === 'about:blank') return;
      clearTimeout(loadTimer);
      clearTimeout(noteTimer);
      hideNote();
      setLoading(false);
    });

    function hostOf(u) {
      try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; }
    }
    function render() {
      var item = history[hIdx];
      if (item.kind === 'web') {
        urlEl.value = item.url;
        win.setTitle(hostOf(item.url));
        if (navigator.onLine === false) {
          showLocal();
          local.innerHTML = pageOffline(item.url);
          local.scrollTop = 0;
          return;
        }
        if (embedBlocked(item.url) && !forceOnce) {
          showLocal();
          local.innerHTML = pageBlocked(item.url);
          local.scrollTop = 0;
          return;
        }
        forceOnce = false;
        showFrame(item.url);
        return;
      }
      showLocal();
      var u = item.url;
      var html = u === 'home' ? pageHome() :
        (u.indexOf('search:') === 0 ? pageSearch(u.slice(7)) :
          (u === 'docs://linux' ? pageDocs() : (pageAbout(u) || pageOffline(u))));
      local.innerHTML = html;
      local.scrollTop = 0;
      urlEl.value = u === 'home' ? 'lumen://start' : u;
      win.setTitle(u === 'home' ? 'Lumen 浏览器' : (u.indexOf('search:') === 0 ? '搜索 — ' + u.slice(7) : u));
    }
    function nav(kind, url, push) {
      if (push !== false) {
        history = history.slice(0, hIdx + 1);
        history.push({ kind: kind, url: url });
        hIdx = history.length - 1;
      }
      render();
    }
    function openExternal(u) {
      if (!u) return;
      var w = null;
      try { w = window.open(u, '_blank', 'noopener,noreferrer'); } catch (e) { /* 弹窗被拦截 */ }
      if (w) L.OS.notify('已在新标签页打开', u, 'external');
      else L.OS.notify('弹窗被浏览器拦截', '请允许本站弹出窗口，或手动复制链接：' + u, 'alert');
    }
    function search(q) {
      q = (q || '').trim();
      if (!q) return;
      nav('local', 'search:' + q);
      openExternal('https://www.bing.com/search?q=' + encodeURIComponent(q));
    }
    function go(raw) {
      raw = (raw || '').trim();
      if (!raw) return;
      if (raw === 'lumen://start' || raw === 'home' || raw === 'start') { nav('local', 'home'); return; }
      if (/^docs:\/\//.test(raw) || /^about:/.test(raw)) { nav('local', raw); return; }
      if (/^search:/.test(raw)) { nav('local', raw); return; }
      var url = raw;
      if (!/^https?:\/\//i.test(url)) {
        if (/^[\w-]+(\.[\w-]+)+(:\d+)?([\/?#].*)?$/.test(url)) url = 'https://' + url;
        else { search(raw); return; }
      }
      nav('web', url);
    }

    root.addEventListener('click', function (e) {
      var ext = e.target.closest('[data-external]');
      if (ext) { e.preventDefault(); openExternal(ext.dataset.external); return; }
      var web = e.target.closest('[data-web]');
      if (web) { e.preventDefault(); go(web.dataset.web); return; }
      var link = e.target.closest('[data-link]');
      if (link) { e.preventDefault(); go(link.dataset.link); return; }
      var b = e.target.closest('[data-act]'); if (!b) return;
      var act = b.dataset.act;
      if (act === 'back' && hIdx > 0) { hIdx--; render(); }
      else if (act === 'forward' && hIdx < history.length - 1) { hIdx++; render(); }
      else if (act === 'reload') {
        var cur = history[hIdx];
        if (cur.kind === 'web') { currentWebUrl = ''; showFrame(cur.url); }
        else render();
      } else if (act === 'home') nav('local', 'home');
      else if (act === 'retry') render();
      else if (act === 'note-ext') { openExternal(currentWebUrl || history[hIdx].url); hideNote(); }
      else if (act === 'note-close') { notedHosts[hostOf(currentWebUrl)] = true; hideNote(); }
      else if (act === 'force-embed') { forceOnce = true; render(); }
      else if (act === 'external') {
        var c = history[hIdx];
        openExternal(c.kind === 'web' ? c.url : (global.location.href || ''));
      }
    });
    urlEl.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.stopPropagation(); go(urlEl.value); urlEl.blur(); }
      else if (e.key === 'Escape') { urlEl.value = history[hIdx].kind === 'web' ? history[hIdx].url : ''; urlEl.blur(); }
    });
    urlEl.addEventListener('focus', function () { urlEl.select(); });
    local.addEventListener('keydown', function (e) {
      if (e.target.id === 'br-search' && e.key === 'Enter') { e.stopPropagation(); go(e.target.value); }
    });

    render();
    return { el: root, title: 'Lumen 浏览器', destroy: function () {
      clearTimeout(loadTimer);
      clearTimeout(noteTimer);
      try { frame.src = 'about:blank'; } catch (e) { /* noop */ }
    } };
  }

  /* ============================================================
     系统监视器
     ============================================================ */
  function createMonitor(win) {
    var cpu = [], mem = [];
    for (var i = 0; i < 60; i++) { cpu.push(16 + Math.random() * 18); mem.push(24 + Math.random() * 6); }
    var procs = [
      { pid: 812, name: 'lumen-shell', cpu: 4.2, mem: 312, user: 'user' },
      { pid: 901, name: 'lumen-compositor', cpu: 3.1, mem: 248, user: 'user' },
      { pid: 1208, name: 'lumen-browser', cpu: 2.4, mem: 196, user: 'user' },
      { pid: 588, name: 'lumen-display-manager', cpu: 0.8, mem: 84, user: 'root' },
      { pid: 441, name: 'NetworkManager', cpu: 0.3, mem: 42, user: 'root' },
      { pid: 312, name: 'systemd-journald', cpu: 0.2, mem: 28, user: 'root' },
      { pid: 1, name: 'systemd', cpu: 0.1, mem: 18, user: 'root' }
    ];
    var root = h('<div class="mon"><div class="mon-cards">' +
      '<div class="mon-card"><div class="mon-card-top"><span>' + ic('cpu', 17) + ' CPU</span><b id="mon-cpu-v">—</b></div><canvas class="mon-canvas" id="mon-cpu-c"></canvas><div class="mon-card-foot">8 核 · Lumen Virtual CPU</div></div>' +
      '<div class="mon-card"><div class="mon-card-top"><span>' + ic('activity', 17) + ' 内存</span><b id="mon-mem-v">—</b></div><canvas class="mon-canvas" id="mon-mem-c"></canvas><div class="mon-card-foot">16.0 GiB 总量</div></div>' +
      '</div>' +
      '<div class="mon-stats"><div><span>磁盘</span><b>12.4 / 64 GB</b><i style="--v:19%"></i></div>' +
      '<div><span>网络 ↓ / ↑</span><b id="mon-net">0.4 / 0.1 MB/s</b><i style="--v:28%"></i></div>' +
      '<div><span>运行时间</span><b id="mon-up">—</b><i style="--v:42%"></i></div></div>' +
      '<div class="mon-procs"><div class="mon-proc-head"><b>进程</b><span>共 ' + procs.length + ' 个 · 按 CPU 排序</span></div>' +
      '<div class="mon-table"><div class="mon-tr mon-th"><span>PID</span><span>名称</span><span>用户</span><span>CPU</span><span>内存</span></div><div id="mon-rows"></div></div></div></div>');
    var cpuC = root.querySelector('#mon-cpu-c'), memC = root.querySelector('#mon-mem-c');
    var cpuV = root.querySelector('#mon-cpu-v'), memV = root.querySelector('#mon-mem-v');
    var rowsEl = root.querySelector('#mon-rows');

    function draw(canvas, data, color, fill) {
      var w = canvas.clientWidth, hh = canvas.clientHeight;
      if (!w || !hh) return;
      var dpr = global.devicePixelRatio || 1;
      canvas.width = w * dpr; canvas.height = hh * dpr;
      var c = canvas.getContext('2d');
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, w, hh);
      c.strokeStyle = 'rgba(128,140,170,.16)'; c.lineWidth = 1;
      for (var g = 1; g < 4; g++) { var y = hh / 4 * g; c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
      for (var g2 = 1; g2 < 6; g2++) { var x = w / 6 * g2; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, hh); c.stroke(); }
      var step = w / (data.length - 1);
      var pt = function (i) { return [i * step, hh - 6 - (data[i] / 100) * (hh - 14)]; };
      var grad = c.createLinearGradient(0, 0, 0, hh);
      grad.addColorStop(0, fill); grad.addColorStop(1, 'rgba(0,0,0,0)');
      c.beginPath(); c.moveTo(0, hh);
      data.forEach(function (v, i) { c.lineTo(pt(i)[0], pt(i)[1]); });
      c.lineTo(w, hh); c.closePath(); c.fillStyle = grad; c.fill();
      c.beginPath();
      data.forEach(function (v, i) { var p = pt(i); if (i === 0) c.moveTo(p[0], p[1]); else c.lineTo(p[0], p[1]); });
      c.strokeStyle = color; c.lineWidth = 2; c.lineJoin = 'round'; c.stroke();
      var last = pt(data.length - 1);
      c.beginPath(); c.arc(last[0] - 2, last[1], 3.5, 0, Math.PI * 2); c.fillStyle = color; c.fill();
    }
    function render() {
      var accent = L.OS.state.accent || '#8b7cff';
      draw(cpuC, cpu, accent, accent + '44');
      draw(memC, mem, '#4bd6c0', '#4bd6c033');
      cpuV.textContent = cpu[cpu.length - 1].toFixed(1) + '%';
      memV.textContent = (mem[mem.length - 1] / 100 * 16).toFixed(1) + ' GiB';
      rowsEl.innerHTML = procs.map(function (p) {
        return '<div class="mon-tr"><span>' + p.pid + '</span><span>' + ic('terminal2', 13) + ' ' + p.name + '</span>' +
          '<span>' + p.user + '</span><span>' + p.cpu.toFixed(1) + '%</span><span>' + p.mem + ' MB</span></div>';
      }).join('');
      var s = Math.floor((Date.now() - L.OS.bootTime) / 1000);
      root.querySelector('#mon-up').textContent = Math.floor(s / 3600) + ' 时 ' + Math.floor(s % 3600 / 60) + ' 分';
      root.querySelector('#mon-net').textContent = (Math.random() * 1.2).toFixed(1) + ' / ' + (Math.random() * .4).toFixed(1) + ' MB/s';
    }
    function tick() {
      var lastC = cpu[cpu.length - 1];
      cpu.push(Math.max(5, Math.min(88, lastC + (Math.random() - .5) * 17 + (24 - lastC) * .08)));
      cpu.shift();
      mem.push(Math.max(20, Math.min(70, mem[mem.length - 1] + (Math.random() - .5) * 1.4)));
      mem.shift();
      procs.forEach(function (p) { p.cpu = Math.max(.1, p.cpu + (Math.random() - .5) * .8); });
      procs.sort(function (a, b) { return b.cpu - a.cpu; });
      render();
    }
    var timer = setInterval(tick, 1000);
    var onResize = function () { render(); };
    global.addEventListener('resize', onResize);
    setTimeout(render, 60);
    return { el: root, title: '系统监视器', destroy: function () {
      clearInterval(timer); global.removeEventListener('resize', onResize);
    } };
  }

  /* ============================================================
     计算器（自写表达式解析，不使用 eval）
     ============================================================ */
  function calcEval(src) {
    var s = src.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/\s/g, '');
    if (!s) return 0;
    var tokens = s.match(/\d+\.?\d*|\.\d+|[()+\-*/%]/g);
    if (!tokens || tokens.join('').length !== s.length) throw new Error('表达式无效');
    var i = 0;
    function factor() {
      var t = tokens[i];
      if (t === undefined) throw new Error('表达式不完整');
      if (t === '-') { i++; return -factor(); }
      if (t === '+') { i++; return factor(); }
      if (t === '(') { i++; var v = expr(); if (tokens[i] !== ')') throw new Error('缺少右括号'); i++; return v; }
      if (/^[\d.]+$/.test(t)) { i++; var n = parseFloat(t); if (isNaN(n)) throw new Error('数字无效'); return n; }
      throw new Error('表达式无效');
    }
    function term() {
      var v = factor();
      while (tokens[i] && '*/%'.indexOf(tokens[i]) >= 0) {
        var op = tokens[i++], r = factor();
        if (op === '*') v *= r; else if (op === '/') { if (r === 0) throw new Error('不能除以零'); v /= r; }
        else { if (r === 0) throw new Error('不能对零取模'); v %= r; }
      }
      return v;
    }
    function expr() {
      var v = term();
      while (tokens[i] && '+-'.indexOf(tokens[i]) >= 0) {
        var op = tokens[i++], r = term();
        v = op === '+' ? v + r : v - r;
      }
      return v;
    }
    var result = expr();
    if (i !== tokens.length) throw new Error('表达式无效');
    if (!isFinite(result)) throw new Error('结果无效');
    return Math.round(result * 1e10) / 1e10;
  }
  function createCalculator(win) {
    var expr = '';
    var keys = [
      ['C', 'fn'], ['⌫', 'fn'], ['%', 'op'], ['÷', 'op'],
      ['7', ''], ['8', ''], ['9', ''], ['×', 'op'],
      ['4', ''], ['5', ''], ['6', ''], ['−', 'op'],
      ['1', ''], ['2', ''], ['3', ''], ['+', 'op'],
      ['±', 'fn'], ['0', ''], ['.', ''], ['=', 'eq']
    ];
    var root = h('<div class="calc"><div class="calc-display"><div class="calc-expr"></div><div class="calc-result">0</div></div>' +
      '<div class="calc-grid">' + keys.map(function (k) {
        return '<button class="calc-key ' + k[1] + '" data-k="' + esc(k[0]) + '">' + k[0] + '</button>';
      }).join('') + '</div><div class="calc-foot">支持键盘输入 · Enter 计算 · Esc 清空</div></div>');
    var exprEl = root.querySelector('.calc-expr');
    var resultEl = root.querySelector('.calc-result');
    function render() {
      exprEl.textContent = expr || ' ';
      var val = '0';
      if (expr) { try { val = String(calcEval(expr)); } catch (e) { val = '—'; } }
      resultEl.textContent = val;
      resultEl.classList.toggle('error', val === '—');
      win.setTitle('计算器 · ' + (val === '—' ? '…' : val));
    }
    function press(k) {
      if (k === 'C') expr = '';
      else if (k === '⌫') expr = expr.slice(0, -1);
      else if (k === '±') { if (expr) expr = expr.charAt(0) === '-' ? expr.slice(1) : '-' + expr; }
      else if (k === '=') {
        try { expr = String(calcEval(expr || '0')); } catch (e) { L.OS.notify('计算错误', e.message, 'alert'); }
      } else expr += k;
      render();
    }
    root.addEventListener('click', function (e) {
      var b = e.target.closest('.calc-key'); if (b) press(b.dataset.k);
    });
    render();
    return { el: root, title: '计算器', onKey: function (e) {
      if (/^[0-9.]$/.test(e.key)) press(e.key);
      else if ('+-*/%'.indexOf(e.key) >= 0) press(e.key === '*' ? '×' : e.key === '/' ? '÷' : e.key === '-' ? '−' : e.key);
      else if (e.key === 'Enter' || e.key === '=') { e.preventDefault(); press('='); }
      else if (e.key === 'Backspace') { e.preventDefault(); press('⌫'); }
      else if (e.key === 'Escape') press('C');
      else if (e.key === '(' || e.key === ')') press(e.key);
    } };
  }

  /* ============================================================
     系统设置
     ============================================================ */
  var ACCENTS = ['#8b7cff', '#4bd6c0', '#ff7a9c', '#ffab5e', '#5aa9ff', '#a3e635'];
  var WALLS = [
    { id: 'aurora', name: '极光' }, { id: 'sunset', name: '落日' },
    { id: 'midnight', name: '午夜' }, { id: 'daylight', name: '晨光' }
  ];
  function createSettings(win, opts) {
    opts = opts || {};
    var section = opts.section || 'appearance';
    var root = h('<div class="st"><div class="st-nav"><div class="st-nav-head">' + ic('settings', 18) + ' 系统设置</div><div class="st-nav-list"></div>' +
      '<div class="st-nav-foot">LumenOS 1.0 Aurora</div></div><div class="st-content"></div></div>');
    var nav = root.querySelector('.st-nav-list');
    var content = root.querySelector('.st-content');
    var sections = [
      { id: 'appearance', name: '外观', icon: 'palette' },
      { id: 'system', name: '系统', icon: 'cpu' },
      { id: 'shortcuts', name: '快捷键', icon: 'keyboard' },
      { id: 'about', name: '关于', icon: 'info' }
    ];
    function switchRow(label, desc, key) {
      var on = !!L.OS.state[key];
      return '<div class="st-row"><div class="st-row-text"><b>' + label + '</b><span>' + desc + '</span></div>' +
        '<button class="st-switch' + (on ? ' on' : '') + '" data-opt="' + key + '" aria-label="切换"><i></i></button></div>';
    }
    function render() {
      nav.innerHTML = sections.map(function (s) {
        return '<button class="st-nav-item' + (section === s.id ? ' active' : '') + '" data-sec="' + s.id + '">' + ic(s.icon, 17) + s.name + '</button>';
      }).join('');
      var st = L.OS.state;
      if (section === 'appearance') {
        content.innerHTML = '<h1>外观</h1><p class="st-lead">让桌面看起来像你喜欢的样子。</p>' +
          '<div class="st-section"><h2>主题</h2><div class="st-choices">' +
            '<button class="st-choice theme-choice' + (st.theme === 'dark' ? ' active' : '') + '" data-theme="dark"><span class="st-preview dark"><i></i><i></i><i></i></span><b>深色</b><small>沉浸、专注</small></button>' +
            '<button class="st-choice theme-choice' + (st.theme === 'light' ? ' active' : '') + '" data-theme="light"><span class="st-preview light"><i></i><i></i><i></i></span><b>浅色</b><small>明亮、清爽</small></button>' +
          '</div></div>' +
          '<div class="st-section"><h2>强调色</h2><div class="st-swatches">' + ACCENTS.map(function (c) {
            return '<button class="st-swatch' + (st.accent === c ? ' active' : '') + '" data-accent="' + c + '" style="--c:' + c + '" title="' + c + '">' + (st.accent === c ? ic('check', 17) : '') + '</button>';
          }).join('') + '</div><div class="st-hint">影响按钮、选中项、图表与 Dock 高亮。</div></div>' +
          '<div class="st-section"><h2>壁纸</h2><div class="st-walls">' + WALLS.map(function (w) {
            return '<button class="st-wall wall-' + w.id + (st.wallpaper === w.id ? ' active' : '') + '" data-wall="' + w.id + '"><span>' + (st.wallpaper === w.id ? ic('check', 18) : '') + '</span><b>' + w.name + '</b></button>';
          }).join('') + '</div></div>' +
          '<div class="st-section"><h2>界面效果</h2>' +
            switchRow('磨砂玻璃', '窗口与面板的背景模糊', 'blur') +
            switchRow('减少动画', '关闭窗口与面板的过渡效果', 'reduceMotion') +
            switchRow('时钟显示秒数', '在顶栏时钟中显示秒', 'showSeconds') +
            switchRow('Dock 自动隐藏', '窗口盖住底部时收起，鼠标移到屏幕底端唤回', 'dockAutoHide') +
          '</div>';
      } else if (section === 'system') {
        content.innerHTML = '<h1>系统</h1><p class="st-lead">这台虚拟机器的基本信息。</p>' +
          '<div class="st-section"><h2>设备信息</h2><div class="st-info">' +
            '<div><span>主机名</span><b>lumen</b></div><div><span>用户名</span><b>user</b></div>' +
            '<div><span>操作系统</span><b>LumenOS 1.0 Aurora</b></div><div><span>内核</span><b>Linux 6.8.0-lumen</b></div>' +
            '<div><span>桌面环境</span><b>Lumen Shell (Web)</b></div><div><span>处理器</span><b>Lumen Virtual CPU × 8</b></div>' +
            '<div><span>内存</span><b>16.0 GiB</b></div><div><span>架构</span><b>x86_64</b></div>' +
            '<div><span>语言</span><b>简体中文 (zh_CN.UTF-8)</b></div><div><span>时区</span><b>Asia/Shanghai (CST, +0800)</b></div>' +
          '</div></div>' +
          '<div class="st-section"><h2>存储</h2><div class="st-storage"><div><b>系统盘</b><span>已使用 12.4 GB，共 64 GB</span></div><i style="--v:19%"></i></div>' +
          '<div class="st-hint">用户文件保存在浏览器 localStorage，不会上传到任何服务器。</div></div>' +
          '<div class="st-section"><h2>维护</h2><div class="st-btn-row">' +
            '<button class="st-btn" data-act="empty-trash">' + ic('trash', 16) + ' 清空回收站</button>' +
            '<button class="st-btn" data-act="open-monitor">' + ic('activity', 16) + ' 系统监视器</button>' +
            '<button class="st-btn danger" data-act="reset">' + ic('refresh', 16) + ' 恢复初始状态</button>' +
'<button class="st-btn danger" data-act="reinstall">' + ic('reboot', 16) + ' 重新安装系统</button>' +
          '</div><div class="st-hint">「恢复初始状态」会重置文件系统、主题与壁纸，但不会清除浏览器中的其他网站数据。</div></div>';
      } else if (section === 'shortcuts') {
        var sc = [['Super / 点击「活动」', '打开应用概览'], ['Esc', '关闭概览、菜单与对话框'],
          ['双击窗口标题栏', '最大化 / 还原'], ['拖拽窗口到边缘', '调整窗口大小'],
          ['Alt + `', '同应用的窗口间切换'], ['Ctrl + Alt + T', '打开终端'],
          ['Ctrl + L', '终端清屏'], ['Ctrl + C', '终端取消输入'],
          ['Tab', '终端补全命令 / 路径'], ['↑ / ↓', '终端历史命令'],
          ['Ctrl + S', '编辑器保存'], ['Ctrl + O / Ctrl + N', '编辑器打开 / 新建'],
          ['Enter', '计算器求值'], ['右键桌面', '桌面快捷菜单']];
        content.innerHTML = '<h1>键盘快捷键</h1><p class="st-lead">熟悉之后，几乎可以不用鼠标。</p>' +
          '<div class="st-section"><div class="st-keys">' + sc.map(function (r) {
            return '<div><kbd>' + esc(r[0]) + '</kbd><span>' + esc(r[1]) + '</span></div>';
          }).join('') + '</div></div>';
      } else {
        content.innerHTML = '<h1>关于</h1><div class="st-about">' + L.logo(72) +
          '<div class="st-about-name">LumenOS</div><div class="st-about-ver">1.0 "Aurora" · 基于 Linux 设计语言</div>' +
          '<p>一个纯前端实现的现代图形桌面环境演示：窗口管理、虚拟文件系统、Shell、系统工具一应俱全，零依赖、可离线运行。</p>' +
          '<p class="st-about-note">本系统不运行真实 Linux 内核，也不执行真实系统命令。</p>' +
          '<button class="st-btn" data-act="about-app">' + ic('info', 16) + ' 查看完整系统信息</button></div>';
      }
      content.scrollTop = 0;
    }
    root.addEventListener('click', function (e) {
      var sec = e.target.closest('[data-sec]');
      if (sec) { section = sec.dataset.sec; render(); return; }
      var theme = e.target.closest('[data-theme]');
      if (theme) { L.OS.setTheme(theme.dataset.theme); return; }
      var acc = e.target.closest('[data-accent]');
      if (acc) { L.OS.setAccent(acc.dataset.accent); return; }
      var wall = e.target.closest('[data-wall]');
      if (wall) { L.OS.setWallpaper(wall.dataset.wall); return; }
      var opt = e.target.closest('[data-opt]');
      if (opt) { L.OS.setOption(opt.dataset.opt, !L.OS.state[opt.dataset.opt]); return; }
      var b = e.target.closest('[data-act]'); if (!b) return;
      if (b.dataset.act === 'empty-trash') L.OS.confirm('清空回收站', '回收站中的所有项目将被永久删除。').then(function (ok) {
        if (ok) { FS.emptyTrash(); L.OS.notify('回收站已清空', '', 'trash'); }
      });
      else if (b.dataset.act === 'open-monitor') L.OS.openApp('monitor');
      else if (b.dataset.act === 'about-app') L.OS.openApp('about');
else if (b.dataset.act === 'reinstall') {
  if (L.Installer) L.Installer.open();
  else L.OS.notify('安装程序不可用', 'js/installer.js 没有加载', 'alert');
}
      else if (b.dataset.act === 'reset') L.OS.confirm('恢复初始状态',
        '将重置虚拟文件系统、主题、壁纸与界面选项。你创建的文件和便签将无法恢复，确定继续吗？').then(function (ok) {
        if (ok) { FS.reset(); L.OS.resetState(); L.OS.notify('已恢复初始状态', '系统现在是全新的', 'check'); }
      });
    });
    var unsub = L.OS.onStateChange(render);
    render();
    return { el: root, title: '设置', destroy: unsub };
  }

  /* ---------------- 注册第二批应用 ---------------- */
  Object.assign(apps, {
    browser: { id: 'browser', name: '浏览器', en: 'Browser', icon: 'globe', desc: '离线内置文档浏览器', category: '网络',
      width: 840, height: 600, minW: 560, minH: 400, dock: true, order: 4, create: createBrowser },
    monitor: { id: 'monitor', name: '系统监视器', en: 'System Monitor', icon: 'activity', desc: '实时资源与进程', category: '系统',
      width: 760, height: 580, minW: 560, minH: 420, dock: true, order: 5, create: createMonitor },
    calculator: { id: 'calculator', name: '计算器', en: 'Calculator', icon: 'calculator', desc: '基础算术运算', category: '实用工具',
      width: 340, height: 500, minW: 300, minH: 420, dock: true, order: 6, create: createCalculator },
    settings: { id: 'settings', name: '设置', en: 'Settings', icon: 'settings', desc: '外观与系统选项', category: '系统',
      width: 800, height: 590, minW: 620, minH: 420, dock: true, order: 7, create: createSettings }
  });
})(window);
