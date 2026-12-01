/* LumenOS · 虚拟文件系统 (VFS)
   FHS 风格的内存文件树，支持 localStorage 持久化、回收站、路径解析。
   注意：这是前端模拟的 Linux 文件系统，并非真实内核挂载点。 */
(function (global) {
  'use strict';
  var L = global.Lumen || (global.Lumen = {});
  var STORE_KEY = 'lumenos.fs.v2';
  var HOME = '/home/user';
  var HOST = 'lumen';
  var USER = 'user';
  var listeners = [];

  function now() { return Date.now(); }
  function dir(children, mode) {
    return { type: 'dir', children: children || {}, mode: mode || 'drwxr-xr-x', mtime: now(), owner: USER };
  }
  function file(content, mode) {
    return { type: 'file', content: content || '', mode: mode || '-rw-r--r--', mtime: now(), owner: USER };
  }
  function stamp(m, d, h, mi) { return new Date(new Date().getFullYear(), m - 1, d, h || 10, mi || 0).getTime(); }

  function buildInitial() {
    var root = dir({
      bin: dir({
        bash: file('', '-rwxr-xr-x'), ls: file('', '-rwxr-xr-x'), cat: file('', '-rwxr-xr-x'),
        cd: file('', '-rwxr-xr-x'), mkdir: file('', '-rwxr-xr-x'), rm: file('', '-rwxr-xr-x'),
        grep: file('', '-rwxr-xr-x'), echo: file('', '-rwxr-xr-x'), tree: file('', '-rwxr-xr-x'),
        nano: file('', '-rwxr-xr-x'), python3: file('', '-rwxr-xr-x'), systemctl: file('', '-rwxr-xr-x')
      }),
      boot: dir({ 'vmlinuz-6.8.0-lumen': file('Linux kernel image (simulated)'), 'grub': dir({ 'grub.cfg': file('# GRUB configuration\nset default=0\nset timeout=5') }) }),
      dev: dir({ null: file(''), sda1: file(''), tty1: file('') }),
      etc: dir({
        'os-release': file('NAME="LumenOS"\nVERSION="1.0 (Aurora)"\nID=lumen\nID_LIKE=debian\nPRETTY_NAME="LumenOS 1.0 Aurora"\nVERSION_ID="1.0"\nHOME_URL="https://example.invalid/lumenos"\nSUPPORT_URL="https://example.invalid/lumenos/support"\nBUG_REPORT_URL="https://example.invalid/lumenos/issues"\n'),
        hostname: file(HOST + '\n'),
        hosts: file('127.0.0.1\tlocalhost\n127.0.1.1\t' + HOST + '\n::1\tlocalhost ip6-localhost\n'),
        passwd: file('root:x:0:0:root:/root:/bin/bash\n' + USER + ':x:1000:1000:Lumen User:' + HOME + ':/bin/bash\n'),
        fstab: file('# <file system>  <mount point>  <type>  <options>  <dump>  <pass>\n/dev/sda1  /  ext4  defaults  0  1\ntmpfs      /tmp tmpfs  defaults  0  0\n'),
        issue: file('LumenOS 1.0 Aurora \\n \\l\n\n'),
        'lumen.conf': file('# LumenOS desktop configuration\n[desktop]\ntheme=dark\nwallpaper=aurora\naccent=#8b7cff\n[shell]\nPS1=user@lumen:~\$\n')
      }),
      home: dir({
        user: dir({
          '.bashrc': file('# ~/.bashrc: executed by bash(1) for non-login shells\nexport PS1="\\u@\\h:\\w\\$ "\nalias ll="ls -la"\nalias gs="git status"\nalias update="sudo apt update && sudo apt upgrade"\nexport EDITOR=nano\n'),
          '.profile': file('# ~/.profile\nif [ -n "$BASH_VERSION" ]; then\n  if [ -f "$HOME/.bashrc" ]; then . "$HOME/.bashrc"; fi\nfi\n'),
          'Desktop': dir({
            '欢迎使用.txt': file('欢迎来到 LumenOS！\n\n这是一个运行在浏览器里的 Linux 风格桌面环境。\n你可以：\n  · 双击桌面图标打开文件或文件夹\n  · 从底部 Dock 启动应用\n  · 打开终端，试试 ls、tree、neofetch、cat /etc/os-release\n  · 按 Super/点击左上角「活动」搜索应用\n  · 在「设置」里切换主题、壁纸与强调色\n\n小提示：你在文本编辑器里保存的文件会留在浏览器本地存储中。\n'),
            '读我.md': file('# LumenOS 1.0 "Aurora"\n\n> 基于 Linux 设计语言构建的现代图形桌面环境\n\n## 这是什么\n\n一个纯前端实现的桌面环境演示：窗口管理器、虚拟文件系统、\nShell、文件管理器与系统工具全部运行在浏览器标签页内。\n它**不是**真实的 Linux 内核，也不执行任何系统命令。\n\n## 设计参考\n\n- GNOME Shell 的活动概览与顶栏\n- KDE Plasma 的磨砂玻璃与悬浮 Dock\n- FHS 文件系统层次结构标准\n\n## 试试这些命令\n\n```\nneofetch\nls -la /etc\ntree ~\ncat /etc/os-release | grep NAME\nps\nfree -h\nsudo apt update\n```\n'),
            'hello.c': file('#include <stdio.h>\n\nint main(void) {\n    printf("hello from real gcc\\n");\n    for (int i = 1; i <= 3; i++)\n        printf("i = %d\\n", i);\n    return 0;\n}\n'),
            '项目': dir({
              'notes.md': file('# 项目笔记\n\n- [x] 窗口管理器：拖拽 / 缩放 / 最大化\n- [x] 虚拟文件系统：FHS + 回收站 + 持久化\n- [x] Shell：管道、重定向、Tab 补全\n- [ ] 多工作区拖放\n- [ ] 窗口贴边布局\n'),
              'hello.py': file('#!/usr/bin/env python3\nprint("Hello from LumenOS!")\n')
            })
          }),
          'Documents': dir({
            '待办.txt': file('1. 探索 /etc 目录\n2. 用终端创建一个属于自己的文件\n3. 换个壁纸\n4. 打开系统监视器看看曲线\n'),
            '笔记.md': file('# 关于 Linux\n\nLinux 是一个内核，配合 GNU 用户空间工具构成完整的操作系统。\n常见的桌面环境有 GNOME、KDE Plasma、Xfce 等。\n\n目录速览：\n  /bin    基础命令\n  /etc    系统配置\n  /home   用户主目录\n  /proc   内核与进程信息（虚拟文件系统）\n  /usr    用户级程序与只读数据\n  /var    可变数据，如日志\n')
          }),
          'Downloads': dir({
            'lumenos-1.0-notes.txt': file('LumenOS 1.0 Aurora — Release Notes\n\n* 全新窗口合成器与动画\n* 内置 9 款应用\n* Shell 支持管道、重定向与历史记录\n* 深色 / 浅色主题与 4 款壁纸\n')
          }),
          'Pictures': dir({
            'aurora.svg': file('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 240"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#8b7cff"/><stop offset="1" stop-color="#4bd6c0"/></linearGradient></defs><rect width="400" height="240" fill="#12142a"/><circle cx="200" cy="120" r="80" fill="url(#g)"/></svg>')
          }),
          'Music': dir({}),
          'Videos': dir({}),
          '.local': dir({ share: dir({ Trash: dir({ files: dir({}), info: dir({}) }) }) }),
          '.config': dir({ 'lumen.ini': file('[General]\nTheme=dark\nWallpaper=aurora\nAccent=#8b7cff\n') })
        })
      }),
      lib: dir({ 'x86_64-linux-gnu': dir({ 'libc.so.6': file('') }) }),
      media: dir({}),
      mnt: dir({}),
      opt: dir({ 'lumen': dir({ 'apps': dir({}) }) }),
      proc: dir({
        version: file('Linux version 6.8.0-lumen (gcc 13.2.0) #1 SMP PREEMPT_DYNAMIC\n'),
        cpuinfo: file('processor\t: 0\nvendor_id\t: BrowserEngine\ncpu family\t: 6\nmodel name\t: Lumen Virtual CPU @ 3.20GHz\ncores\t\t: 8\n\nprocessor\t: 1\nmodel name\t: Lumen Virtual CPU @ 3.20GHz\ncores\t\t: 8\n'),
        meminfo: file('MemTotal:       16384000 kB\nMemFree:         9216000 kB\nMemAvailable:   12032000 kB\nBuffers:          512000 kB\nCached:          4096000 kB\nSwapTotal:       4194304 kB\nSwapFree:        4194304 kB\n'),
        uptime: file('3487.21 27650.08\n')
      }),
      root: dir({}),
      sbin: dir({ init: file('', '-rwxr-xr-x'), systemctl: file('', '-rwxr-xr-x') }),
      srv: dir({}),
      sys: dir({}),
      tmp: dir({ 'session.log': file('[session] lumen-session started\n[session] compositor ready\n') }),
      usr: dir({
        bin: dir({ neofetch: file('', '-rwxr-xr-x'), nano: file('', '-rwxr-xr-x'), git: file('', '-rwxr-xr-x'), node: file('', '-rwxr-xr-x') }),
        lib: dir({}),
        share: dir({
          applications: dir({}),
          doc: dir({ lumen: dir({ 'FAQ.md': file('# LumenOS FAQ\n\nQ: 我能在这里运行真正的 Linux 命令吗？\nA: 不能，Shell 是浏览器内用 JavaScript 实现的模拟器，\n   支持常见的文件与系统查询命令，但不会触碰你的真实系统。\n\nQ: 文件保存在哪里？\nA: localStorage，仅在当前浏览器内持久。\n\nQ: 如何重置系统？\nA: 设置 → 系统 → 恢复初始状态。\n') }) }),
          icons: dir({})
        })
      }),
      var: dir({
        log: dir({ syslog: file('Nov 12 21:29:41 lumen systemd[1]: Started Lumen Display Manager.\nNov 12 21:29:42 lumen lumen-shell[812]: Compositor initialized (WebGL2 / CSS backend).\nNov 12 21:29:42 lumen lumen-shell[812]: Workspace 1 ready.\nNov 12 21:29:43 lumen NetworkManager[441]: wlan0: connected to LumenNet-5G\n') }),
        tmp: dir({})
      })
    });
    root.mtime = stamp(11, 12, 9, 20);
    ['home/user/Desktop/欢迎使用.txt', 'home/user/Desktop/读我.md'].forEach(function (p) {
      var n = p.split('/').reduce(function (acc, k) { return acc.children[k]; }, root);
      n.mtime = stamp(11, 12, 21, 29);
    });
    return root;
  }

  var root = buildInitial();

  /* ---------- 路径工具 ---------- */
  function normalize(p, cwd) {
    if (p === undefined || p === null || p === '' || p === '.') p = cwd || HOME;
    p = String(p).trim();
    if (p === '~' || p.indexOf('~/') === 0) p = HOME + p.slice(1);
    if (p.charAt(0) !== '/') p = (cwd || HOME) + '/' + p;
    var out = [];
    p.split('/').forEach(function (seg) {
      if (!seg || seg === '.') return;
      if (seg === '..') { out.pop(); return; }
      out.push(seg);
    });
    return '/' + out.join('/');
  }
  function basename(p) { p = normalize(p); return p === '/' ? '/' : p.split('/').pop(); }
  function dirname(p) { p = normalize(p); return p === '/' ? '/' : p.slice(0, p.lastIndexOf('/')) || '/'; }
  function shortPath(p) {
    p = normalize(p);
    return p === HOME ? '~' : (p.indexOf(HOME + '/') === 0 ? '~' + p.slice(HOME.length) : p);
  }
  function get(p, cwd) {
    p = normalize(p, cwd);
    if (p === '/') return root;
    var node = root;
    var segs = p.split('/').filter(Boolean);
    for (var i = 0; i < segs.length; i++) {
      if (!node || node.type !== 'dir') return null;
      node = node.children[segs[i]];
      if (!node) return null;
    }
    return node;
  }
  function exists(p, cwd) { return !!get(p, cwd); }
  function isDir(p, cwd) { var n = get(p, cwd); return !!n && n.type === 'dir'; }
  function list(p, cwd) {
    var n = get(p, cwd);
    if (!n || n.type !== 'dir') return [];
    return Object.keys(n.children).map(function (k) {
      var c = n.children[k];
      return { name: k, type: c.type, mode: c.mode, mtime: c.mtime, owner: c.owner || USER,
        size: c.type === 'file' ? (c.content || '').length : Object.keys(c.children || {}).length,
        origin: c.origin || null };
    }).sort(function (a, b) {
      if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
      return a.name.localeCompare(b.name, 'zh-CN');
    });
  }
  function parentNode(p, cwd) {
    p = normalize(p, cwd);
    if (p === '/') return null;
    return get(dirname(p));
  }
  function sizeOf(node) {
    if (!node) return 0;
    if (node.type === 'file') return (node.content || '').length;
    return Object.keys(node.children || {}).reduce(function (s, k) { return s + sizeOf(node.children[k]); }, 0);
  }
  function countAll(node) {
    if (!node) return 0;
    if (node.type === 'file') return 1;
    return Object.keys(node.children).reduce(function (s, k) { return s + 1 + countAll(node.children[k]); }, 0);
  }
  function clone(node) { return JSON.parse(JSON.stringify(node)); }

  function mkdir(p, cwd, recursive) {
    p = normalize(p, cwd);
    if (p === '/') throw new Error('mkdir: 根目录已存在');
    if (get(p)) throw new Error('mkdir: 无法创建目录 "' + shortPath(p) + '": 文件已存在');
    var segs = p.split('/').filter(Boolean);
    var cur = root;
    for (var i = 0; i < segs.length; i++) {
      var name = segs[i];
      if (!cur.children[name]) {
        if (i < segs.length - 1 && !recursive) throw new Error('mkdir: 无法创建目录 "' + shortPath(p) + '": 上级目录不存在');
        cur.children[name] = dir();
        cur.mtime = now();
      } else if (cur.children[name].type !== 'dir') {
        throw new Error('mkdir: "' + name + '" 不是目录');
      }
      cur = cur.children[name];
    }
    emit(); return p;
  }
  function write(p, content, cwd) {
    p = normalize(p, cwd);
    if (p === '/') throw new Error('无法写入根目录');
    var par = parentNode(p);
    var name = basename(p);
    if (!par) throw new Error('写入失败: 上级目录不存在');
    var n = par.children[name];
    if (n && n.type === 'dir') throw new Error('"' + name + '" 是一个目录');
    if (n) { n.content = String(content); n.mtime = now(); }
    else par.children[name] = file(String(content));
    par.mtime = now();
    emit(); return p;
  }
  function read(p, cwd) {
    var n = get(p, cwd);
    if (!n) throw new Error('cat: ' + (p || '') + ': 没有那个文件或目录');
    if (n.type === 'dir') throw new Error('cat: ' + p + ': 是一个目录');
    return n.content || '';
  }
  function touch(p, cwd) {
    p = normalize(p, cwd);
    if (!get(p)) return write(p, '', cwd);
    get(p).mtime = now(); emit(); return p;
  }
 function remove(p, cwd, recursive) {
  p = normalize(p, cwd);

  /* 模拟挂载点：/ 和少数伪文件系统挂载点本身不可删，
     但它们里面的内容可以删 */
  var MOUNTS = ['/', '/proc', '/sys', '/dev', '/tmp', '/home', '/boot', '/media', '/mnt'];
  if (MOUNTS.indexOf(p) >= 0) {
    /* 真实 Linux：删除挂载点报 EBUSY，但遍历继续，
       所以我们只抛给调用方记录，不阻止子项删除 */
    var e = new Error('rm: 无法删除 \'' + p + '\': 设备或资源忙');
    e.code = 'EBUSY';
    throw e;
  }

  var par = parentNode(p), name = basename(p);
  var n = par && par.children[name];
  if (!n) throw new Error('rm: 无法删除 "' + name + '": 没有那个文件或目录');
  if (n.type === 'dir' && Object.keys(n.children).length && !recursive)
    throw new Error('rm: 无法删除 "' + name + '": 目录非空（试试 rm -r）');
  delete par.children[name];
  par.mtime = now();
  emit(); return true;
}
  function move(src, dst, cwd) {
    src = normalize(src, cwd);
    var dest = normalize(dst, cwd);
    var n = get(src);
    if (!n) throw new Error('mv: "' + shortPath(src) + '": 没有那个文件或目录');
    if (src === '/' || src === HOME) throw new Error('mv: 拒绝移动系统目录');
    if (isDir(dest)) dest = dest.replace(/\/$/, '') + '/' + basename(src);
    if (dest === src) return dest;
    if (dest.indexOf(src + '/') === 0) throw new Error('mv: 不能把目录移动到它自己里面');
    var sp = parentNode(src), dp = parentNode(dest);
    if (!dp) throw new Error('mv: 目标目录不存在');
    var dn = basename(dest);
    if (dp.children[dn]) throw new Error('mv: 目标已存在: ' + dn);
    delete sp.children[basename(src)];
    dp.children[dn] = n;
    sp.mtime = dp.mtime = now();
    emit(); return dest;
  }
  function copy(src, dst, cwd) {
    src = normalize(src, cwd);
    var dest = normalize(dst, cwd);
    var n = get(src);
    if (!n) throw new Error('cp: 没有那个文件或目录');
    if (n.type === 'dir' && Object.keys(n.children).length) throw new Error('cp: 暂不支持复制非空目录（试试文件）');
    if (isDir(dest)) dest = dest.replace(/\/$/, '') + '/' + basename(src) + '.copy';
    var dp = parentNode(dest);
    if (!dp) throw new Error('cp: 目标目录不存在');
    dp.children[basename(dest)] = clone(n);
    dp.children[basename(dest)].mtime = now();
    emit(); return dest;
  }
  function stat(p, cwd) {
    var n = get(p, cwd);
    if (!n) return null;
    return { name: basename(normalize(p, cwd)), type: n.type, mode: n.mode, mtime: n.mtime,
      owner: n.owner || USER, size: n.type === 'file' ? (n.content || '').length : Object.keys(n.children).length,
      path: normalize(p, cwd) };
  }
  function walk(p, out, depth, max) {
    out = out || []; depth = depth || 0; max = max || 5;
    if (depth > max) return out;
    list(p).forEach(function (it) {
      var full = (p === '/' ? '' : p) + '/' + it.name;
      out.push({ path: full, name: it.name, type: it.type, depth: depth });
      if (it.type === 'dir') walk(full, out, depth + 1, max);
    });
    return out;
  }
  function tree(p, prefix, depth) {
    p = normalize(p); prefix = prefix || ''; depth = depth || 0;
    if (depth > 6) return '';
    var items = list(p);
    var lines = [];
    items.forEach(function (it, i) {
      var last = i === items.length - 1;
      lines.push(prefix + (last ? '└── ' : '├── ') + it.name);
      if (it.type === 'dir') {
        var sub = tree((p === '/' ? '' : p) + '/' + it.name, prefix + (last ? '    ' : '│   '), depth + 1);
        if (sub) lines.push(sub);
      }
    });
    return lines.join('\n');
  }
  function findAll(query, base) {
    query = (query || '').toLowerCase();
    return walk(base || '/', [], 0, 7).filter(function (it) {
      return !query || it.name.toLowerCase().indexOf(query) >= 0;
    });
  }

  /* ---------- 回收站 ---------- */
  var TRASH = HOME + '/.local/share/Trash/files';
  function trash(p, cwd) {
    p = normalize(p, cwd);
    if (p === '/' || p === HOME || p.indexOf(TRASH) === 0) throw new Error('无法把此项移入回收站');
    var n = get(p);
    if (!n) throw new Error('没有那个文件或目录');
    n.origin = p;
    var dest = TRASH + '/' + basename(p);
    var i = 2;
    while (get(dest)) { dest = TRASH + '/' + basename(p) + ' (' + i + ')'; i++; }
    move(p, dest, cwd);
    write(TRASH + '/../info/' + basename(dest) + '.trashinfo', '[Trash Info]\nPath=' + p + '\nDeletionDate=' + new Date().toISOString() + '\n');
    emit(); return dest;
  }
  function listTrash() { return list(TRASH); }
  function restore(name) {
    var p = TRASH + '/' + name;
    var n = get(p);
    if (!n) throw new Error('回收站中没有 ' + name);
    var origin = n.origin || HOME + '/Desktop/' + name;
    var dest = origin;
    var i = 2;
    while (get(dest)) { dest = origin + ' (' + i + ')'; i++; }
    move(p, dest);
    var infoNode = get(TRASH + '/../info/' + name + '.trashinfo');
    if (infoNode) { delete parentNode(TRASH + '/../info/' + name + '.trashinfo').children[name + '.trashinfo']; }
    delete n.origin;
    emit(); return dest;
  }
  function emptyTrash() {
    var t = get(TRASH), info = get(TRASH + '/../info');
    if (t) t.children = {};
    if (info) info.children = {};
    emit();
  }

  /* ---------- 持久化 ---------- */
  function persist() {
    try { global.localStorage.setItem(STORE_KEY, JSON.stringify({ v: 2, root: root })); } catch (e) { /* 隐私模式下静默降级 */ }
  }
  function load() {
    try {
      var raw = global.localStorage.getItem(STORE_KEY);
      if (!raw) return;
      var data = JSON.parse(raw);
      if (data && data.v === 2 && data.root && data.root.type === 'dir') root = data.root;
    } catch (e) { /* 数据损坏则使用初始树 */ }
  }
  function reset() { root = buildInitial(); persist(); emit(); }
  function onChange(fn) {
    listeners.push(fn);
    return function () { var i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); };
  }
  function emit() { persist(); listeners.forEach(function (f) { try { f(); } catch (e) { /* noop */ } }); }

  load();

  L.FS = {
    HOME: HOME, USER: USER, HOST: HOST, TRASH: TRASH,
    normalize: normalize, basename: basename, dirname: dirname, shortPath: shortPath,
    get: get, exists: exists, isDir: isDir, list: list, stat: stat, read: read, write: write,
    mkdir: mkdir, touch: touch, remove: remove, move: move, copy: copy, clone: clone,
    tree: tree, walk: walk, findAll: findAll, sizeOf: sizeOf, countAll: countAll,
    trash: trash, listTrash: listTrash, restore: restore, emptyTrash: emptyTrash,
    onChange: onChange, reset: reset, persist: persist
  };
})(window);
