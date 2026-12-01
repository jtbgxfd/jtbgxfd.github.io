/* LumenOS · 终端与 Shell 引擎
   纯 JavaScript 实现的模拟 shell，支持管道、重定向、历史与 Tab 补全。
   它不会执行任何真实系统命令。 */
(function (global) {
  'use strict';
  var L = global.Lumen || (global.Lumen = {});
  var FS = L.FS;

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  var CLS = { '1': 't-red', '2': 't-green', '3': 't-yellow', '4': 't-blue', '5': 't-purple', '6': 't-cyan', '7': 't-dim', 'b': 't-bold', '0': '' };
  function fmt(s) {
    s = String(s == null ? '' : s);
    var out = '', open = false, last = 0, re = /§([0-9b])/g, m;
    while ((m = re.exec(s)) !== null) {
      out += esc(s.slice(last, m.index));
      if (open) { out += '</span>'; open = false; }
      if (m[1] !== '0') { out += '<span class="' + CLS[m[1]] + '">'; open = true; }
      last = m.index + m[0].length;
    }
    out += esc(s.slice(last));
    if (open) out += '</span>';
    return out;
  }
  function strip(s) { return String(s == null ? '' : s).replace(/§[0-9b]/g, ''); }
  var C = {
    r: function (s) { return '§1' + s + '§0'; }, g: function (s) { return '§2' + s + '§0'; },
    y: function (s) { return '§3' + s + '§0'; }, b: function (s) { return '§4' + s + '§0'; },
    p: function (s) { return '§5' + s + '§0'; }, c: function (s) { return '§6' + s + '§0'; },
    d: function (s) { return '§7' + s + '§0'; }, B: function (s) { return '§b' + s + '§0'; }
  };
  function dispWidth(s) {
    var w = 0;
    for (var i = 0; i < s.length; i++) w += s.charCodeAt(i) > 255 ? 2 : 1;
    return w;
  }
  function pad(s, width) { var d = width - dispWidth(s); return s + (d > 0 ? new Array(d + 1).join(' ') : ''); }
  function fmtDate(ts) {
    var d = new Date(ts || Date.now());
    return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }
  function human(n) {
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KiB';
    return (n / 1024 / 1024).toFixed(1) + ' MiB';
  }
  function err(msg) { throw new Error(msg); }

  /* ---------------- 命令表 ---------------- */
  var MAN = {
    ls: 'ls [-a|-l] [路径]  — 列出目录内容', cd: 'cd [路径]  — 切换工作目录（cd ~ 回家，cd .. 返回上级）',
    pwd: 'pwd  — 显示当前工作目录', cat: 'cat <文件>  — 输出文件内容', echo: 'echo <文本>  — 输出文本，支持 $HOME 等变量',
    mkdir: 'mkdir [-p] <目录>  — 创建目录', touch: 'touch <文件>  — 创建空文件',
    rm: 'rm [-r] <路径>  — 删除文件或目录', mv: 'mv <源> <目标>  — 移动 / 重命名',
    cp: 'cp <源> <目标>  — 复制文件', tree: 'tree [路径]  — 以树状图显示目录',
    find: 'find [关键字]  — 在文件树中搜索', grep: 'grep [-i] <模式> [文件]  — 过滤匹配的行',
    head: 'head [-n N] [文件]  — 显示开头若干行', tail: 'tail [-n N] [文件]  — 显示末尾若干行',
    wc: 'wc [-l] [文件]  — 统计行数 / 字数', neofetch: 'neofetch  — 显示系统信息',
    ps: 'ps  — 显示进程快照', free: 'free [-h]  — 显示内存使用', df: 'df [-h]  — 显示磁盘空间',
    clear: 'clear  — 清屏（Ctrl+L）', history: 'history  — 显示命令历史',
    open: 'open <应用名|文件>  — 打开应用或文件', theme: 'theme dark|light  — 切换系统主题',
    wallpaper: 'wallpaper aurora|sunset|midnight|daylight  — 更换壁纸',
    run: 'run <文件.js>  — 在浏览器中真实执行 JavaScript 文件',
    ping: 'ping [主机]  — 用真实 HTTP 探测测量往返耗时（浏览器没有 ICMP）',
    curl: 'curl [-I] <url>  — 真实发起一次 HTTP 请求并打印状态与耗时',
    vim: 'vim [文件]  — 全屏模态编辑器（i 插入、Esc 退出插入、:w 保存、:q 退出）',
    reinstall: 'reinstall [应用id]  — 打开系统安装向导；带应用 id 时只重装该应用',
    help: 'help  — 显示所有可用命令', exit: 'exit  — 关闭终端窗口'
  };

  function fmtVal(v) {
    if (typeof v === 'string') return v;
    if (v === undefined) return 'undefined';
    if (v === null) return 'null';
    if (typeof v === 'function') return '[Function ' + (v.name || 'anonymous') + ']';
    try { var s = JSON.stringify(v); return s === undefined ? String(v) : s; } catch (e) { return String(v); }
  }

  var COMMANDS = {
    help: function () {
      return [
        C.B(C.c('LumenOS Shell  ·  可用命令')) + C.d('   （输入 man <命令> 查看详情）'), '',
        C.B(C.y('文件与目录')),
        '  ls  cd  pwd  cat  echo  mkdir  touch  rm  mv  cp  tree  find',
        C.B(C.y('文本处理')),
        '  grep  head  tail  wc  man  clear  history',
        C.B(C.y('系统信息')),
        '  neofetch  uname  hostname  whoami  date  uptime  ps  top  free  df  env  id  which',
        C.B(C.y('网络（真实请求）')),
        '  ping  curl  ifconfig',
        C.B(C.y('运行与桌面')),
        '  vim  run  open  theme  wallpaper  accent  apt  sudo  fortune  cowsay  reboot  poweroff  exit', '',
        C.d('支持：管道  |   重定向  >  >>   历史  ↑↓   补全  Tab   清屏  Ctrl+L')
      ].join('\n');
    },
    man: function (a) {
      var k = a[0];
      if (!k) return 'man: 需要指定命令名，例如 man ls';
      return MAN[k] ? C.B(k) + '\n    ' + MAN[k] : 'man: 没有 ' + k + ' 的手册页';
    },
    pwd: function (a, x) { return x.cwd; },
    whoami: function () { return FS.USER; },
    hostname: function () { return FS.HOST; },
    id: function () { return 'uid=1000(' + FS.USER + ') gid=1000(' + FS.USER + ') groups=1000(' + FS.USER + '),27(sudo),100(users)'; },
    groups: function () { return FS.USER + ' users audio video plugdev'; },
    date: function () { return new Date().toLocaleString('zh-CN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }) + ' CST'; },
    uptime: function () {
      var s = Math.floor((Date.now() - (L.OS && L.OS.bootTime || Date.now() - 3487000)) / 1000);
      var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
      return ' ' + fmtDate() + ' up ' + h + ' hours, ' + m + ' minutes,  1 user,  load average: 0.14, 0.21, 0.18';
    },
    uname: function (a) {
      if (a[0] === '-a' || a[0] === '--all') return 'Linux ' + FS.HOST + ' 6.8.0-lumen #1 SMP PREEMPT_DYNAMIC x86_64 GNU/Linux';
      if (a[0] === '-r') return '6.8.0-lumen';
      if (a[0] === '-m') return 'x86_64';
      if (a[0] === '-s') return 'Linux';
      return 'Linux';
    },
    echo: function (a, x) {
      return a.map(function (t) {
        return t.replace(/\$(\w+)/g, function (m, k) {
          var v = { HOME: FS.HOME, USER: FS.USER, HOSTNAME: FS.HOST, SHELL: '/bin/bash', PWD: x.cwd, PATH: '/usr/local/bin:/usr/bin:/bin', TERM: 'xterm-256color', EDITOR: 'nano', LANG: 'zh_CN.UTF-8' }[k];
          return v === undefined ? '' : v;
        });
      }).join(' ');
    },
    ls: function (a, x) {
      var flags = a.filter(function (s) { return s.charAt(0) === '-'; });
      var paths = a.filter(function (s) { return s.charAt(0) !== '-'; });
      var showAll = flags.some(function (f) { return f.indexOf('a') >= 0; });
      var long = flags.some(function (f) { return f.indexOf('l') >= 0; });
      if (!paths.length) paths = ['.'];
      var out = [];
      paths.forEach(function (p, pi) {
        var full = FS.normalize(p, x.cwd);
        var node = FS.get(full, x.cwd);
        if (!node) { out.push(C.r('ls: 无法访问 \'' + p + '\': 没有那个文件或目录')); return; }
        var items;
        if (node.type === 'file') items = [{ name: FS.basename(full), type: 'file', mode: node.mode, mtime: node.mtime, size: (node.content || '').length, owner: node.owner }];
        else {
          items = FS.list(full, x.cwd);
          if (!showAll) items = items.filter(function (it) { return it.name.charAt(0) !== '.'; });
        }
        if (paths.length > 1) out.push((pi ? '\n' : '') + C.B(C.b(full)) + ':');
        if (long) {
          out.push('总用量 ' + (items.length * 4));
          items.forEach(function (it) {
            var mode = it.type === 'dir' ? C.b(C.B('d' + (it.mode || 'rwxr-xr-x').slice(1))) : (/\bx\b/.test(it.mode || '') ? C.g(it.mode) : (it.mode || '-rw-r--r--'));
            var nm = it.type === 'dir' ? C.b(C.B(it.name)) : (/\bx\b/.test(it.mode || '') ? C.g(it.name) : it.name);
            out.push(mode + ' 1 ' + (it.owner || FS.USER) + ' ' + FS.USER + '  ' + pad(String(it.type === 'dir' ? '4.0K' : human(it.size)), 9) + ' ' + fmtDate(it.mtime) + '  ' + nm);
          });
        } else {
          var max = 0;
          items.forEach(function (it) { max = Math.max(max, dispWidth(it.name) + 2); });
          max = Math.max(max, 12);
          var perRow = 3, line = '';
          items.forEach(function (it, i) {
            var nm = it.type === 'dir' ? C.b(C.B(it.name)) : (/\bx\b/.test(it.mode || '') ? C.g(it.name) : it.name);
            line += nm + new Array(Math.max(0, max - dispWidth(strip(nm))) + 1).join(' ');
            if ((i + 1) % perRow === 0 || i === items.length - 1) { out.push(line.replace(/\s+$/, '')); line = ''; }
          });
          if (!items.length) out.push(C.d('（空目录）'));
        }
      });
      return out.join('\n');
    },
    cd: function (a, x) {
      var p = a[0] || '~';
      if (p === '-') { var prev = x.prevCwd || FS.HOME; x.setCwd(prev); return prev; }
      var full = FS.normalize(p, x.cwd);
      var n = FS.get(full);
      if (!n) err('cd: ' + p + ': 没有那个文件或目录');
      if (n.type !== 'dir') err('cd: ' + p + ': 不是目录');
      x.setCwd(full);
      return '';
    },
    cat: function (a, x) {
      if (!a.length) return x.stdin || C.d('cat: 缺少文件参数（可从管道读取）');
      return a.map(function (p) { return FS.read(p, x.cwd); }).join('\n');
    },
    mkdir: function (a, x) {
      var rec = a.indexOf('-p') >= 0;
      var paths = a.filter(function (s) { return s !== '-p'; });
      if (!paths.length) err('mkdir: 缺少操作数');
      paths.forEach(function (p) { FS.mkdir(p, x.cwd, rec); });
      return '';
    },
    touch: function (a, x) {
      if (!a.length) err('touch: 缺少文件操作数');
      a.forEach(function (p) { FS.touch(p, x.cwd); });
      return '';
    },
rm: function (a, x) {
  var flags = a.filter(function (s) { return s.charAt(0) === '-'; }).join('');
  var paths = a.filter(function (s) { return s.charAt(0) !== '-'; });
  if (!paths.length) err('rm: 缺少操作数');

  /* shell 侧通配符展开 */
  paths = paths.reduce(function (acc, raw) {
    if (raw.indexOf('*') < 0) { acc.push(raw); return acc; }
    var full = FS.normalize(raw, x.cwd);
    var dirPart = FS.dirname(full);
    var namePat = FS.basename(full);
    var par = FS.get(dirPart);
    if (!par || par.type !== 'dir') { acc.push(raw); return acc; }
    var re = new RegExp('^' + namePat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
    Object.keys(par.children).forEach(function (k) {
      if (re.test(k)) acc.push((dirPart === '/' ? '' : dirPart) + '/' + k);
    });
    return acc;
  }, []);

  var recursive = flags.indexOf('r') >= 0 || flags.indexOf('R') >= 0;
  var out = [];

  /* 递归删除：先删子项，再删自身；挂载点自身报 EBUSY 但子项照删 */
  function rmTree(p) {
    var node = FS.get(p);
    if (!node) { out.push(C.r('rm: 无法删除 \'' + p + '\': 没有那个文件或目录')); return; }
    if (node.type === 'dir') {
      if (!recursive) { out.push(C.r('rm: 无法删除 \'' + p + '\': 是一个目录')); return; }
      Object.keys(node.children || {}).forEach(function (k) {
        rmTree((p === '/' ? '' : p) + '/' + k);
      });
    }
    try { FS.remove(p, null, true); }
    catch (e) {
      if (e.code === 'EBUSY') out.push(C.r(e.message));  // 挂载点，记一笔，继续
      else out.push(C.r(e.message));
    }
  }

  paths.forEach(function (p) { rmTree(FS.normalize(p, x.cwd)); });

  /* 真实 Linux：init 被删 → 内核 panic。
     判断根下关键系统目录是否已被清空 */
  var rootNode = FS.get('/');
  var kids = rootNode && rootNode.children ? Object.keys(rootNode.children) : [];
  var stillHasCore = ['bin','sbin','etc','lib','usr'].some(function (k) { return kids.indexOf(k) >= 0; });
  if (!stillHasCore && paths.length > 3) {
    setTimeout(function () { if (L.OS && L.OS.crash) L.OS.crash(); }, 420);
  }

  return out.join('\n');
},
    mv: function (a, x) {
      if (a.length < 2) err('mv: 缺少目标文件');
      FS.move(a[0], a[1], x.cwd); return '';
    },
    cp: function (a, x) {
      if (a.length < 2) err('cp: 缺少目标文件');
      FS.copy(a[0], a[1], x.cwd); return '';
    },
    tree: function (a, x) {
      var p = a[0] || '.';
      var full = FS.normalize(p, x.cwd);
      if (!FS.isDir(full)) err('tree: ' + p + ': 不是目录');
      var t = FS.tree(full);
      var dirs = 1, files = 0;
      t.split('\n').forEach(function (l) { if (l.indexOf('└──') < 0 && l.indexOf('├──') < 0) return; files++; });
      return C.b(C.B(FS.shortPath(full))) + '\n' + t.replace(/([├└]── )(\S+)/g, function (m, a1, b) { return a1 + (b.indexOf('.') > 0 ? b : C.b(C.B(b))); }) +
        '\n\n' + C.d(dirs + ' 个目录（含子目录），' + files + ' 个条目');
    },
    find: function (a, x) {
      var q = a[0] || '';
      var base = a[1] || '/';
      var res = FS.findAll(q, FS.normalize(base, x.cwd));
      if (!res.length) return C.d('未找到与 "' + q + '" 匹配的结果');
      return res.slice(0, 60).map(function (it) { return it.path; }).join('\n') +
        (res.length > 60 ? '\n' + C.d('… 还有 ' + (res.length - 60) + ' 条') : '');
    },
    grep: function (a, x) {
      var icase = a.indexOf('-i') >= 0;
      var args = a.filter(function (s) { return s !== '-i'; });
      var pat = args.shift();
      if (!pat) err('grep: 缺少匹配模式');
      var text;
      if (args.length) text = args.map(function (p) { return FS.read(p, x.cwd); }).join('\n');
      else text = x.stdin || '';
      var re;
      try { re = new RegExp(pat, icase ? 'i' : ''); } catch (e) { err('grep: 无效的正则表达式'); }
      var hits = text.split('\n').filter(function (l) { return re.test(l); });
      if (!hits.length) return '';
      return hits.map(function (l) {
        return strip(l).replace(re, function (m) { return '§1' + m + '§0'; });
      }).join('\n');
    },
    head: function (a, x) {
      var n = 10, i = a.indexOf('-n');
      if (i >= 0) { n = parseInt(a[i + 1], 10) || 10; a.splice(i, 2); }
      var t = a.length ? FS.read(a[0], x.cwd) : (x.stdin || '');
      return t.split('\n').slice(0, n).join('\n');
    },
    tail: function (a, x) {
      var n = 10, i = a.indexOf('-n');
      if (i >= 0) { n = parseInt(a[i + 1], 10) || 10; a.splice(i, 2); }
      var t = a.length ? FS.read(a[0], x.cwd) : (x.stdin || '');
      return t.split('\n').slice(-n).join('\n');
    },
    wc: function (a, x) {
      var t = a.length ? FS.read(a[0], x.cwd) : (x.stdin || '');
      var lines = t ? t.split('\n').length : 0;
      var words = t.trim() ? t.trim().split(/\s+/).length : 0;
      return pad(String(lines), 6) + pad(String(words), 8) + pad(String(t.length), 8) + (a[0] ? ' ' + a[0] : '');
    },
    neofetch: function () {
      var logo = [
        '       §5.------------.§0',
        '    §5.-´§0  §4LumenOS§0   §5`-.§0',
        '   §5/§0   §6▄▄▄§0   §6▄▄▄§0   §5\\§0',
        '  §5|§0  §6▀▀▀§0  §6▄§0  §6▀▀▀§0  §5|§0',
        '  §5|§0      §4◈§0        §5|§0',
        '   §5\\§0   §6▄▄▄▄▄▄▄▄▄§0   §5/§0',
        '    §5`-.____________.-´§0',
        '       §5`------------´§0'
      ];
      var boot = L.OS ? Math.floor((Date.now() - L.OS.bootTime) / 1000) : 3487;
      var info = [
        C.B(C.c(FS.USER + '@' + FS.HOST)), C.d('--------------------'),
        C.B(C.y('OS')) + ': LumenOS 1.0 Aurora x86_64',
        C.B(C.y('Host')) + ': Web Browser / Virtual Machine',
        C.B(C.y('Kernel')) + ': 6.8.0-lumen',
        C.B(C.y('Uptime')) + ': ' + Math.floor(boot / 60) + ' mins',
        C.B(C.y('Shell')) + ': lumen-sh 1.0',
        C.B(C.y('DE')) + ': Lumen Shell (Web)',
        C.B(C.y('WM')) + ': Lumen Compositor',
        C.B(C.y('Terminal')) + ': lumen-terminal',
        C.B(C.y('CPU')) + ': Lumen Virtual CPU (8) @ 3.20GHz',
        C.B(C.y('Memory')) + ': 4210MiB / 16000MiB',
        C.B(C.y('Disk')) + ': 12G / 64G (19%)',
        '', C.d('████████') + ' ' + C.g('████████') + ' ' + C.y('████████') + ' ' + C.b('████████') + ' ' + C.p('████████') + ' ' + C.c('████████')
      ];
      var lines = [], n = Math.max(logo.length, info.length);
      for (var i = 0; i < n; i++) lines.push((logo[i] || '                          ') + '   ' + (info[i] || ''));
      return lines.join('\n');
    },
    ps: function () {
      var rows = [
        ['1', '?', '00:00:02', '/sbin/init'], ['312', '?', '00:00:01', 'systemd-journald'],
        ['441', '?', '00:00:03', 'NetworkManager'], ['588', '?', '00:00:00', 'lumen-display-manager'],
        ['812', 'tty1', '00:00:12', 'lumen-shell'], ['901', '?', '00:00:04', 'lumen-compositor'],
        ['1044', '?', '00:00:01', 'lumen-dock'], ['1208', 'pts/0', '00:00:00', 'bash'],
        ['1211', 'pts/0', '00:00:00', 'ps']
      ];
      return C.B('    PID TTY          TIME CMD') + '\n' + rows.map(function (r) {
        return '  ' + pad(r[0], 6) + pad(r[1], 8) + pad(r[2], 12) + r[3];
      }).join('\n');
    },
    top: function () { return C.B('top - ' + fmtDate() + ' up 0:58, 1 user, load average: 0.14, 0.21, 0.18') + '\n' +
      'Tasks: 48 total, 1 running, 47 sleeping, 0 stopped, 0 zombie\n' +
      C.B('%Cpu(s):') + '  6.2 us,  2.1 sy,  0.0 ni, 91.2 id,  0.5 wa\n' +
      C.B('MiB Mem :') + '  16000.0 total,  9216.0 free,  4210.0 used,  2574.0 buff/cache\n' +
      '\n' + COMMANDS.ps(); },
    free: function (a) {
      var h = a.indexOf('-h') >= 0;
      var f = function (kb) { return h ? (kb / 1048576).toFixed(1) + 'Gi' : String(kb); };
      return C.B('               total        used        free      shared  buff/cache   available') + '\n' +
        'Mem:       ' + pad(f(16384000), 12) + pad(f(4311040), 12) + pad(f(9437184), 12) + pad(f(262144), 12) + pad(f(2635776), 12) + pad(f(12320768), 12) + '\n' +
        'Swap:      ' + pad(f(4194304), 12) + pad(f(0), 12) + pad(f(4194304), 12);
    },
    df: function (a) {
      var h = a.indexOf('-h') >= 0;
      return C.B('文件系统        容量  已用  可用 已用% 挂载点') + '\n' +
        '/dev/sda1       ' + (h ? '64G' : '67108864') + '   ' + (h ? '12G' : '12582912') + '   ' + (h ? '49G' : '51380224') + '  19% /\n' +
        'tmpfs           ' + (h ? '8.0G' : '8388608') + '  ' + (h ? '128M' : '131072') + '  ' + (h ? '7.9G' : '8257536') + '   2% /tmp\n' +
        'lumen-vfs       ' + (h ? '1.0M' : '1024') + '   ' + (h ? '24K' : '24') + '  ' + (h ? '976K' : '1000') + '   3% /home';
    },
    ifconfig: function () { return 'eth0: flags=4163<UP,BROADCAST,RUNNING,MULTICAST>  mtu 1500\n' +
      '        inet 10.0.2.15  netmask 255.255.255.0  broadcast 10.0.2.255\n' +
      '        inet6 fe80::a00:27ff:fe4e:66a1  prefixlen 64  scopeid 0x20<link>\n' +
      '        RX packets 12841  bytes 9843201 (9.8 MB)   TX packets 8321  bytes 1204832 (1.2 MB)\n\n' +
      'lo: flags=73<UP,LOOPBACK,RUNNING>  mtu 65536\n        inet 127.0.0.1  netmask 255.0.0.0'; },
    ip: function () { return COMMANDS.ifconfig(); },
    env: function (a, x) {
      return ['HOME=' + FS.HOME, 'USER=' + FS.USER, 'LOGNAME=' + FS.USER, 'HOSTNAME=' + FS.HOST,
        'SHELL=/bin/bash', 'PWD=' + x.cwd, 'TERM=xterm-256color', 'LANG=zh_CN.UTF-8',
        'PATH=/usr/local/bin:/usr/bin:/bin', 'DESKTOP_SESSION=lumen', 'XDG_CURRENT_DESKTOP=Lumen'].join('\n');
    },
    which: function (a) {
      if (!a.length) return 'which: 缺少参数';
      return a.map(function (c) {
        return FS.exists('/usr/bin/' + c) ? '/usr/bin/' + c : (FS.exists('/bin/' + c) ? '/bin/' + c : C.d('which: no ' + c + ' in PATH'));
      }).join('\n');
    },
    history: function (a, x) { return x.history.map(function (h, i) { return '  ' + pad(String(i + 1), 5) + '  ' + h; }).join('\n'); },
    clear: function () { return { text: '', action: 'clear' }; },
    exit: function () { return { text: '', action: 'exit' }; },
    open: function (a, x) {
      if (!a.length) return 'open: 需要应用名或文件路径\n' + C.d('可用：files terminal editor browser monitor settings calculator notes about');
      var key = a[0];
      if (L.apps && L.apps[key]) return { text: '', action: function () { L.OS.openApp(key); } };
      var p = FS.normalize(key, x.cwd);
      if (FS.exists(p)) return { text: '', action: function () { L.OS.openPath(p); } };
      return C.r('open: 找不到 "' + key + '"');
    },
    run: function (a, x) {
      if (!a.length) return 'run: 需要指定脚本文件\n' + C.d('用法: run ~/Desktop/项目/hello.py.js（先用编辑器写一个 .js 文件）');
      var code;
      try { code = FS.read(a[0], x.cwd); } catch (e) { err(e.message); }
      var logs = [];
      function push() { logs.push(Array.prototype.slice.call(arguments).map(fmtVal).join(' ')); }
      var con = { log: push, info: push, warn: push, error: push, table: push };
      try {
        var fn = new Function('console', '"use strict";\n' + code);
        var ret = fn(con);
        if (ret !== undefined) logs.push(C.d('↩ ' + fmtVal(ret)));
      } catch (e) {
        return C.r('run: 执行失败 — ' + (e && e.message || e));
      }
      return logs.length ? logs.join('\n') : C.d('（脚本执行完成，没有输出）');
    },
    theme: function (a) {
      if (a[0] !== 'dark' && a[0] !== 'light') return '用法: theme dark|light';
      return { text: '', action: function () { L.OS.setTheme(a[0]); L.OS.notify('主题已切换', '当前主题：' + (a[0] === 'dark' ? '深色' : '浅色'), 'palette'); } };
    },
    wallpaper: function (a) {
      var names = ['aurora', 'sunset', 'midnight', 'daylight'];
      if (names.indexOf(a[0]) < 0) return '用法: wallpaper ' + names.join('|');
      return { text: '', action: function () { L.OS.setWallpaper(a[0]); } };
    },
    accent: function (a) {
      if (!/^#[0-9a-fA-F]{6}$/.test(a[0] || '')) return '用法: accent #8b7cff';
      return { text: '', action: function () { L.OS.setAccent(a[0]); } };
    },
    apt: function (a) {
      if (a[0] === 'update') return [
        C.d('命中:1 http://archive.lumen.invalid/lumen aurora InRelease'),
        C.d('获取:2 http://archive.lumen.invalid/lumen aurora/main amd64 Packages [1,204 kB]'),
        C.g('已下载 1,204 kB，耗时 1 秒。'),
        C.B('正在读取软件包列表... 完成') + '\n' + C.g('所有软件包均为最新。') + C.d('  （这是模拟输出）')
      ].join('\n');
      if (a[0] === 'list') return 'lumen-shell/aurora 1.0-1 amd64\nlumen-terminal/aurora 1.0-1 amd64\nlumen-files/aurora 1.0-1 amd64\nlinux-image-6.8.0-lumen/aurora 6.8.0-1 amd64';
      if (a[0] === 'install') return C.y('正在读取软件包列表... 完成') + '\n' + C.d('演示系统不安装真实软件包，但你的好奇心值得一个 A+。');
      return '用法: apt update | apt list | apt install <包名>   ' + C.d('（模拟）');
    },
reinstall: function (a) {
  if (a.length) {
    var id = a[0];
    if (!L.Store || !L.Store.META || !L.Store.META[id]) {
      return C.r('reinstall: 应用市场里没有 "' + id + '"') + '\n' +
        C.d('可用：' + Object.keys(L.Store && L.Store.META || {}).join(' '));
    }
    if (L.Store.BUILTIN && L.Store.BUILTIN.indexOf(id) >= 0) {
      return C.y('reinstall: ' + id + ' 是系统自带应用，无需重装') +
        C.d('（想重装整个系统，直接运行 reinstall）');
    }
    return {
      text: C.y('正在重新安装 ' + id + ' …'),
      lazy: function () {
        return L.Store.remove(id).then(function () {
          return L.Store.install(id);
        }).then(function () {
          return C.g('✓ ' + id + ' 已重新安装');
        }, function (e) {
          return C.r('reinstall: ' + (e && e.message || e));
        });
      }
    };
  }
  return {
    text: C.y('正在启动安装程序…') + '\n' +
      C.d('提示：安装会清空整个虚拟文件系统与已安装应用。'),
    action: function () {
      if (!L.Installer) {
        L.OS.notify('安装程序不可用', 'js/installer.js 没有加载', 'alert');
        return;
      }
      L.Installer.open();
    }
  };
},s
    sudo: function (a) {
      if (a.join(' ').indexOf('rm -rf /') >= 0) return C.r('拒绝执行。') + '\n' + C.d('LumenOS 安全模块已记录此次尝试，并向 /var/log/syslog 写了一条笔记。');
      return C.r('user 不在 sudoers 文件中。此事将被报告。') + '\n' + C.d('提示：这是一台演示系统，你本来就拥有全部权限 :)');
    },
    ping: function (a) {
      var host = a[0] || 'example.com';
      var url = /^https?:\/\//i.test(host) ? host : 'https://' + host + '/';
      var head = 'PING ' + host + ' (' + host + ') 56(84) bytes of data.';
      if (typeof fetch !== 'function') return C.r(head) + '\n' + C.r('ping: 当前环境没有 fetch，无法探测。');
      if (location.protocol === 'file:') {
        return C.d(head) + '\n' +
          C.r('ping: 浏览器不提供 ICMP；当前页面以 file:// 打开，跨站请求会被同源策略拦下。') + '\n' +
          C.d('      把 LumenOS 放到 http(s) 服务器上（python3 -m http.server 8080）后再 ping。');
      }
      return {
        text: C.d(head),
        lazy: function () {
          return (function () {
            var seqs = [];
            function once(i) {
              var t0 = performance.now();
              return fetch(url + (url.indexOf('?') >= 0 ? '&' : '?') + 'probe=' + i + Date.now(),
                { mode: 'no-cors', cache: 'no-store' })
                .then(function () { return (performance.now() - t0); })
                .then(function (ms) {
                  seqs.push('64 bytes from ' + host + ': icmp_seq=' + i + ' time=' + (ms).toFixed(1) + ' ms');
                }, function () {
                  seqs.push('请求超时: icmp_seq=' + i);
                })
                .then(function () { return i < 3 ? once(i + 1) : null; });
            }
            return once(1).then(function () {
              seqs.push('');
              seqs.push('--- ' + host + ' ping statistics ---');
              seqs.push('3 packets transmitted, 3 received, 0% packet loss');
              seqs.push(C.d('（浏览器没有 ICMP：以上为真实 HTTP 探测的往返耗时，含 DNS 与 TLS）'));
              return seqs.join('\n');
            });
          })();
        }
      };
    },
    curl: function (a) {
      var target = a.filter(function (s) { return s.charAt(0) !== '-'; })[0];
      if (!target) return '用法: curl [-I] <url>   ' + C.d('（真实发起一次 HTTP 请求）');
      var url;
      if (/^https?:\/\//i.test(target)) url = target;
      else if (target.charAt(0) === '/') url = location.origin + target;
      else url = 'https://' + target;
      if (typeof fetch !== 'function') return C.r('curl: 当前环境没有 fetch。');
      if (location.protocol === 'file:') {
        return C.r('curl: (' + 'file 协议) 浏览器禁止从 file:// 页面发出跨站请求。') + '\n' +
          C.d('      用本地服务器打开本系统即可让 curl 真正联网：python3 -m http.server 8080');
      }
      return {
        text: C.d('* 正在连接 ' + url),
        lazy: function () {
          var t0 = performance.now();
          function done(ms) { return 'time_total: ' + ms + ' ms'; }
          return fetch(url, { method: 'GET', cache: 'no-store', credentials: 'omit' })
            .then(function (r) {
              return r.text().then(function (body) {
                var ms = (performance.now() - t0).toFixed(0);
                return 'HTTP/1.1 ' + r.status + ' ' + (r.statusText || '') + '\n' +
                  'content-type: ' + (r.headers.get('content-type') || '—') + '\n' +
                  'content-length: ' + (body.length) + ' bytes' + '\n' +
                  done(ms) + '   ' + C.d('（真实请求）');
              });
            })
            .catch(function () {
              /* 没有 CORS 头的站点读不到内容，退回不透明请求，只报告连通性与耗时 */
              var t1 = performance.now();
              return fetch(url, { mode: 'no-cors', cache: 'no-store', credentials: 'omit' })
                .then(function () {
                  return C.d('* 已连通，但对端没有返回 CORS 头，响应内容不可读（opaque）') + '\n' +
                    done((performance.now() - t1).toFixed(0)) + '   ' + C.d('（真实往返耗时，不含上面那次被拒的 CORS 尝试）');
                })
                .catch(function (e) {
                  return C.r('curl: 请求失败 — ' + ((e && e.message) || e)) + '\n' +
                    C.d('提示: DNS 解析失败、网络断开或证书问题都会走到这里。');
                });
            });
        }
      };
    },
    fortune: function () {
      var f = [
        '在 Unix 哲学里，一切皆文件；在 LumenOS 里，一切皆 DOM。',
        '「计算机科学中的所有问题，都可以用再加一层抽象来解决。」',
        'rm -rf / 很快，重建人生很慢。',
        '当你不知道该做什么时，先 ls 一下。',
        '最好的调试工具，依然是充足的睡眠。',
        'There is no place like ~'
      ];
      return C.c(f[Math.floor(Math.random() * f.length)]);
    },
    cowsay: function (a) {
      var msg = a.join(' ') || 'Moo! LumenOS';
      var w = dispWidth(msg) + 2;
      return ' ' + new Array(w + 1).join('_') + '\n< ' + msg + ' >\n ' + new Array(w + 1).join('-') + '\n' +
        '        \\   ^__^\n         \\  (oo)\\_______\n            (__)\\       )\\/\\\n                ||----w |\n                ||     ||';
    },
    reboot: function () { return { text: C.y('正在重启系统…'), action: function () { L.OS.reboot(); } }; },
    poweroff: function () { return { text: C.y('正在关机…'), action: function () { L.OS.shutdown(); } }; },
    shutdown: function () { return COMMANDS.poweroff(); }
  };
  COMMANDS.ll = function (a, x) { return COMMANDS.ls(['-la'].concat(a), x); };
  COMMANDS.dir = COMMANDS.ls;
  COMMANDS.cls = COMMANDS.clear;
  COMMANDS['ip a'] = COMMANDS.ifconfig;

  L.commandNames = Object.keys(COMMANDS);

  /* ---------------- 解析与执行 ---------------- */
  function tokenize(line) {
    var out = [], cur = '', q = null, quoted = false, i = 0;
    function flush() { if (cur !== '' || quoted) { out.push({ v: cur, q: quoted }); cur = ''; quoted = false; } }
    while (i < line.length) {
      var c = line[i];
      if (q) { if (c === q) q = null; else cur += c; i++; continue; }
      if (c === '"' || c === "'") { q = c; quoted = true; i++; continue; }
      if (/\s/.test(c)) { flush(); i++; continue; }
      if (c === '|' || c === '>' || c === '<') {
        flush();
        if (c === '>' && line[i + 1] === '>') { out.push({ op: '>>' }); i += 2; }
        else { out.push({ op: c }); i++; }
        continue;
      }
      cur += c; i++;
    }
    flush();
    return out;
  }
  function runSegment(tokens, stdin, state) {
    if (!tokens.length) return { text: stdin || '' };
    var name = tokens[0].v;
    var args = tokens.slice(1).map(function (t) { return t.v; });
    var fn = COMMANDS[name];
    if (!fn) return { text: C.r('lumen-sh: ' + name + ': 未找到命令') + '\n' + C.d('输入 help 查看可用命令。') };
    var ctx = {
      cwd: state.cwd, stdin: stdin || '', history: state.history,
      prevCwd: state.prevCwd,
      setCwd: function (p) { state.prevCwd = state.cwd; state.cwd = p; }
    };
    var res = fn(args, ctx);
    if (typeof res === 'string') return { text: res };
    return { text: res.text || '', action: res.action, lazy: res.lazy };
  }

  function evaluate(line, state) {
    var tokens = tokenize(line);
    var redirect = null;
    for (var i = 0; i < tokens.length; i++) {
      if (tokens[i].op === '>' || tokens[i].op === '>>') {
        redirect = { mode: tokens[i].op, target: (tokens[i + 1] || {}).v };
        tokens = tokens.slice(0, i);
        break;
      }
    }
    var segments = [[]];
    tokens.forEach(function (t) {
      if (t.op === '|') segments.push([]);
      else segments[segments.length - 1].push(t);
    });
    var stdin = '', output = '', actions = [], lazy = null;
    segments.forEach(function (seg) {
      var r = runSegment(seg, stdin, state);
      stdin = strip(r.text);
      output = r.text;
      lazy = r.lazy || null;
      if (r.action) actions.push(r.action);
    });
    if (redirect) {
      if (!redirect.target) return { text: C.r('lumen-sh: 重定向缺少目标文件'), actions: actions };
      try {
        var p = FS.normalize(redirect.target, state.cwd);
        var old = redirect.mode === '>>' && FS.exists(p) ? FS.read(p, state.cwd) : '';
        FS.write(p, old + strip(output), state.cwd);
        output = '';
      } catch (e) { return { text: C.r('lumen-sh: ' + e.message), actions: actions }; }
    }
    return { text: output, actions: actions, lazy: segments.length > 1 ? null : lazy };
  }

  /* ---------------- 终端 UI ---------------- */
  function promptText(cwd) {
    return C.g(C.B(FS.USER + '@' + FS.HOST)) + C.d(':') + C.b(C.B(FS.shortPath(cwd))) + C.d('$ ');
  }

  function create(win, opts) {
    opts = opts || {};
    var state = { cwd: opts.cwd || FS.HOME, prevCwd: FS.HOME, history: [], histIdx: 0, draft: '' };
    var root = document.createElement('div');
    root.className = 'term';
    root.innerHTML =
      '<div class="term-tabbar"><span class="term-tab active">' + L.icon('terminal2', 14) + ' bash — ' + esc(FS.USER + '@' + FS.HOST) + '</span>' +
      '<button class="term-newtab" title="新建终端">' + L.icon('plus', 15) + '</button><span class="term-spacer"></span>' +
      '<button class="term-tool" data-act="clear" title="清屏 Ctrl+L">' + L.icon('refresh', 14) + '</button>' +
      '<span class="term-badge">lumen-sh 1.0</span></div>' +
      '<div class="term-screen"><div class="term-out"></div>' +
      '<div class="term-line"><span class="term-prompt"></span><input class="term-input" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="终端输入"></div></div>';

    var out = root.querySelector('.term-out');
    var input = root.querySelector('.term-input');
    var promptEl = root.querySelector('.term-prompt');

    function updatePrompt() { promptEl.innerHTML = fmt(promptText(state.cwd)); }
    function scroll() { var s = root.querySelector('.term-screen'); s.scrollTop = s.scrollHeight; }
    function print(html) {
      var div = document.createElement('div');
      div.className = 'term-block';
      div.innerHTML = html;
      out.appendChild(div);
      scroll();
    }
    function clear() { out.innerHTML = ''; }
    function focus() { setTimeout(function () { input.focus(); }, 30); }

    var busy = false;
    function runActions(list) {
      (list || []).forEach(function (act) {
        if (act === 'clear') clear();
        else if (act === 'exit') L.OS.closeWindow(win.id);
        else if (typeof act === 'function') setTimeout(act, 260);
      });
    }
    /* 在终端里启动 vim：接管屏幕，退出后回到 shell */
    function startVim(argstr) {
      if (!L.Vim) { print(fmt(C.r('vim: 编辑器没有加载'))); updatePrompt(); return; }
      var args = String(argstr || '').trim().split(/\s+/).filter(Boolean);
      var file = null, lineNo = 0;
      args.forEach(function (a) {
        if (/^\+\d+$/.test(a)) lineNo = Number(a.slice(1));
        else if (a.charAt(0) !== '-') file = a;
      });
      var screenEl = root.querySelector('.term-screen');
      var slot = document.createElement('div');
      slot.className = 'term-vim-slot';
      root.appendChild(slot);
      screenEl.classList.add('hidden');
      var v = L.Vim.open(slot, {
        cwd: state.cwd,
        path: file,
        onExit: function (info) {
          screenEl.classList.remove('hidden');
          if (slot.parentElement) slot.parentElement.removeChild(slot);
          print(fmt(C.d('已退出 Vim · ') + C.B(info.name) + C.d(' · ' + info.lines + ' 行')));
          updatePrompt();
          focus();
          scroll();
        }
      });
      if (lineNo) { v.moveTo(lineNo - 1, 0); v.render(); v.focus(); }
      scroll();
    }

    function submit(line) {
      if (busy) return;
      var raw = line.trim();
      print(fmt(promptText(state.cwd)) + fmt(raw));
      input.value = '';
      if (!raw) { updatePrompt(); return; }
      state.history.push(raw);
      state.histIdx = state.history.length;
      state.draft = '';
      var mv = raw.match(/^(?:vim|vi|nvim)(?:\s+(.*))?$/);
      if (mv) { startVim(mv[1] || ''); return; }
      var r;
      try { r = evaluate(raw, state); }
      catch (e) { r = { text: C.r(e.message || String(e)), actions: [] }; }
      if (r.text) print(fmt(r.text));
      /* 异步命令（ping / curl）：先占位，结果回来再追加，提示符固定在最下方不受影响 */
      if (typeof r.lazy === 'function') {
        busy = true;
        input.readOnly = true;
        r.lazy().then(function (t) {
          if (t) print(fmt(t));
        }, function (e) {
          print(fmt(C.r(String((e && e.message) || e))));
        }).then(function () {
          busy = false;
          input.readOnly = false;
          updatePrompt();
          runActions(r.actions);
          scroll();
        });
        return;
      }
      updatePrompt();
      runActions(r.actions);
      scroll();
    }

    function complete() {
      var v = input.value, pos = input.selectionStart;
      var before = v.slice(0, pos);
      var m = before.match(/(^|\s)([^\s]*)$/);
      if (!m) return;
      var frag = m[2], start = pos - frag.length;
      var isFirst = before.trim().indexOf(' ') < 0;
      var candidates;
      if (isFirst) {
        candidates = L.commandNames.filter(function (c) { return c.indexOf(frag) === 0; });
      } else {
        var slash = frag.lastIndexOf('/');
        var dirPart = slash >= 0 ? frag.slice(0, slash + 1) : '';
        var namePart = slash >= 0 ? frag.slice(slash + 1) : frag;
        var base = FS.normalize(dirPart || '.', state.cwd);
        var items = FS.exists(base) && FS.isDir(base) ? FS.list(base) : [];
        candidates = items.filter(function (it) { return it.name.indexOf(namePart) === 0; })
          .map(function (it) { return dirPart + it.name + (it.type === 'dir' ? '/' : ''); });
      }
      if (!candidates.length) return;
      if (candidates.length === 1) {
        var rep = candidates[0];
        input.value = v.slice(0, start) + rep + v.slice(pos);
        input.selectionStart = input.selectionEnd = start + rep.length;
      } else {
        var common = candidates.reduce(function (a, b) {
          var i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
          return a.slice(0, i);
        });
        if (common.length > frag.length) {
          input.value = v.slice(0, start) + common + v.slice(pos);
          input.selectionStart = input.selectionEnd = start + common.length;
        }
        print(fmt(C.d('  ' + candidates.slice(0, 24).join('    '))));
      }
    }

    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); submit(input.value); }
      else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (state.histIdx === state.history.length) state.draft = input.value;
        state.histIdx = Math.max(0, state.histIdx - 1);
        input.value = state.history[state.histIdx] || state.draft;
        input.selectionStart = input.value.length;
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        state.histIdx = Math.min(state.history.length, state.histIdx + 1);
        input.value = state.histIdx === state.history.length ? state.draft : (state.history[state.histIdx] || '');
        input.selectionStart = input.value.length;
      } else if (e.key === 'Tab') { e.preventDefault(); complete(); }
      else if (e.key === 'l' && e.ctrlKey) { e.preventDefault(); clear(); }
      else if (e.key === 'c' && e.ctrlKey) {
        e.preventDefault(); print(fmt(promptText(state.cwd) + '^C')); input.value = '';
      } else if (e.key === 'u' && e.ctrlKey) { e.preventDefault(); input.value = ''; }
    });
    root.querySelector('.term-screen').addEventListener('mousedown', function (e) {
      if (e.target.tagName === 'INPUT') return;
      if (global.getSelection && String(global.getSelection()) ) return;
      setTimeout(function () { input.focus(); }, 0);
    });
    root.querySelector('[data-act="clear"]').addEventListener('click', function () { clear(); input.focus(); });
    root.querySelector('.term-newtab').addEventListener('click', function () { L.OS.openApp('terminal'); });

    updatePrompt();
    print(fmt(C.c(C.B('LumenOS 1.0 "Aurora" · GNU/Linux 6.8.0-lumen · x86_64')) + '\n' +
      C.d('Web Desktop Environment  |  这是一个浏览器内的模拟 Shell，不会执行真实系统命令。') + '\n' +
      C.d('输入 ') + C.B('help') + C.d(' 查看命令，') + C.B('neofetch') + C.d(' 查看系统信息，或试试 ') + C.B('tree ~') + C.d('。') + '\n'));
    if (opts.command) submit(opts.command);
    focus();

    return { el: root, title: '终端', focus: focus, destroy: function () { } };
  }

  /** 供「代码运行器」等应用调用：批量执行 shell 脚本，返回纯文本输出 */
  function execShell(code, cwd) {
    var state = { cwd: cwd || FS.HOME, prevCwd: FS.HOME, history: [] };
    var outs = [], actions = [];
    String(code).split('\n').forEach(function (line) {
      if (!line.trim() || /^\s*#/.test(line)) return;
      var r;
      try { r = evaluate(line, state); }
      catch (e) { outs.push(strip(e.message)); return; }
      if (r.text) outs.push(strip(r.text));
      (r.actions || []).forEach(function (a) { if (typeof a === 'function') actions.push(a); });
    });
    actions.forEach(function (a) { try { a(); } catch (e) { /* noop */ } });
    return outs.join('\n');
  }

  L.Terminal = { create: create, format: fmt, commands: COMMANDS, exec: execShell };
})(window);
