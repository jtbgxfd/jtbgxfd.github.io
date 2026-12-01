/* LumenOS · Harness —— 可接入任意 OpenAI 兼容 API 的智能体工作台
   ——— 对话 / 工具调用 / 读写虚拟文件系统 / 内置 shell ——— */
(function (global) {
  'use strict';
  var L = global.Lumen || (global.Lumen = {});
  var FS = L.FS;
  var apps = L.apps || (L.apps = {});

  var CFG_KEY = 'lumenos.harness.cfg.v1';
  var CONV_KEY = 'lumenos.harness.convs.v1';

  /* ---------------- 小工具 ---------------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function h(html) {
    var t = document.createElement('template');
    t.innerHTML = String(html).trim();
    return t.content.firstElementChild;
  }
  function icon(name, size, cls) { return L.icon(name, size || 16, cls); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function nowTime(ts) {
    var d = new Date(ts || Date.now());
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }
  function md(text) {
    try { return L.MD ? L.MD.parse(String(text)).html : esc(text).replace(/\n/g, '<br>'); }
    catch (e) { return esc(text).replace(/\n/g, '<br>'); }
  }
  function bytes(n) {
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1048576).toFixed(2) + ' MB';
  }

  /* ============================================================
     配置
     ============================================================ */
  var PRESETS = [
    { id: 'openai', name: 'OpenAI', base: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
    { id: 'deepseek', name: 'DeepSeek', base: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
    { id: 'dashscope', name: '通义千问', base: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
    { id: 'moonshot', name: 'Moonshot', base: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k' },
    { id: 'ollama', name: '本地 Ollama', base: 'http://localhost:11434/v1', model: 'qwen2.5-coder' }
  ];

  var DEFAULTS = {
    preset: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    model: 'gpt-4o-mini',
    temp: 0.2,
    maxTurns: 12,
    useTools: true,
    sys: '你是 Harness，运行在 LumenOS 桌面里的智能体工程师。\n' +
      '你可以使用工具直接操作这台机器的文件系统（list_dir / read_file / write_file / edit_file / run_shell 等）。\n' +
      '工作方式：先看清现状再动手；需要信息就调用工具，不要凭猜测编造文件内容；改动后简要说明改了什么。\n' +
      '默认工作目录是 /home/user/Desktop。回答用简体中文，代码与路径保持原样。'
  };

  function loadCfg() {
    var c = {};
    try { c = JSON.parse(localStorage.getItem(CFG_KEY) || '{}') || {}; } catch (e) { c = {}; }
    var out = {};
    Object.keys(DEFAULTS).forEach(function (k) { out[k] = c[k] === undefined ? DEFAULTS[k] : c[k]; });
    return out;
  }
  function saveCfg(c) { try { localStorage.setItem(CFG_KEY, JSON.stringify(c)); } catch (e) { } }

  /* ============================================================
     会话存储
     ============================================================ */
  function loadConvs() {
    try {
      var list = JSON.parse(localStorage.getItem(CONV_KEY) || '[]');
      if (Array.isArray(list) && list.length) return list;
    } catch (e) { }
    return [{ id: uid(), title: '新会话', msgs: [], at: Date.now() }];
  }
  function saveConvs(list) {
    try {
      var slim = list.slice(0, 24).map(function (c) {
        return {
          id: c.id, title: c.title, at: c.at,
          msgs: c.msgs.slice(-60).map(function (m) {
            return {
              role: m.role, content: String(m.content || '').slice(0, 6000),
              tool_calls: m.tool_calls || null, tool_call_id: m.tool_call_id || null,
              name: m.name || null, err: !!m.err, at: m.at
            };
          })
        };
      });
      localStorage.setItem(CONV_KEY, JSON.stringify(slim));
    } catch (e) { }
  }

  /* ============================================================
     工具：定义
     ============================================================ */
  function prop(type, desc, extra) {
    var o = { type: type, description: desc };
    if (extra) Object.keys(extra).forEach(function (k) { o[k] = extra[k]; });
    return o;
  }

  var TOOLS = [
    {
      type: 'function', function: {
        name: 'list_dir',
        description: '列出目录下的文件与子目录。未给 path 时列出当前工作目录。',
        parameters: { type: 'object', properties: { path: prop('string', '绝对路径，如 /home/user/Desktop') } }
      }
    },
    {
      type: 'function', function: {
        name: 'read_file',
        description: '读取文本文件的全部内容。',
        parameters: {
          type: 'object', properties: { path: prop('string', '文件绝对路径') }, required: ['path']
        }
      }
    },
    {
      type: 'function', function: {
        name: 'write_file',
        description: '把内容写入文件（覆盖）。父目录不存在会自动创建。',
        parameters: {
          type: 'object',
          properties: { path: prop('string', '文件绝对路径'), content: prop('string', '完整文件内容') },
          required: ['path', 'content']
        }
      }
    },
    {
      type: 'function', function: {
        name: 'edit_file',
        description: '在文件中把 old_string 精确替换为 new_string（必须唯一匹配）。',
        parameters: {
          type: 'object',
          properties: {
            path: prop('string', '文件绝对路径'),
            old_string: prop('string', '要被替换的原文，需与文件内容完全一致'),
            new_string: prop('string', '替换后的文本')
          },
          required: ['path', 'old_string', 'new_string']
        }
      }
    },
    {
      type: 'function', function: {
        name: 'make_dir',
        description: '创建目录（支持多级）。',
        parameters: { type: 'object', properties: { path: prop('string', '目录绝对路径') }, required: ['path'] }
      }
    },
    {
      type: 'function', function: {
        name: 'delete_path',
        description: '删除文件或目录。',
        parameters: { type: 'object', properties: { path: prop('string', '绝对路径') }, required: ['path'] }
      }
    },
    {
      type: 'function', function: {
        name: 'search_files',
        description: '按文件名或文件内容搜索。返回匹配的文件路径与行号。',
        parameters: {
          type: 'object',
          properties: {
            query: prop('string', '要搜索的字符串'),
            path: prop('string', '搜索起点目录，默认 /home/user'),
            in_content: prop('boolean', 'true 表示搜文件内容，false 只匹配文件名')
          },
          required: ['query']
        }
      }
    },
    {
      type: 'function', function: {
        name: 'run_shell',
        description: '在工作目录执行一条 shell 命令（支持 ls/cat/echo/mkdir/rm/cp/mv/grep/find/wc/head/tail/tree/date 等，不支持管道与后台）。',
        parameters: { type: 'object', properties: { command: prop('string', '完整命令行') }, required: ['command'] }
      }
    }
  ];

  /* ============================================================
     工具：实现
     ============================================================ */
  var MAX_READ = 40000;

  function ensureDir(p) {
    var segs = String(p || '').split('/').filter(Boolean);
    var cur = '';
    for (var i = 0; i < segs.length; i++) {
      cur += '/' + segs[i];
      if (!FS.exists(cur)) { try { FS.mkdir(cur); } catch (e) { } }
    }
  }

  function walkAll(start, out, depth) {
    out = out || [];
    if (depth > 8) return out;
    var list = FS.list(start);
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      var p = (start === '/' ? '' : start) + '/' + it.name;
      out.push({ path: p, name: it.name, type: it.type, size: it.size });
      if (it.type === 'dir') walkAll(p, out, depth + 1);
    }
    return out;
  }

  function execTool(name, a) {
    a = a || {};
    if (name === 'list_dir') {
      var p = a.path || cwd;
      if (!FS.exists(p)) throw new Error('目录不存在: ' + p);
      if (!FS.isDir(p)) throw new Error('不是目录: ' + p);
      var items = FS.list(p);
      if (!items.length) return p + ' 是空目录';
      return p + '\n' + items.map(function (it) {
        return (it.type === 'dir' ? 'd ' : '- ') + it.name + (it.type === 'dir' ? '/' : '  (' + bytes(it.size) + ')');
      }).join('\n');
    }
    if (name === 'read_file') {
      var txt = FS.read(a.path);
      if (txt.length > MAX_READ) return txt.slice(0, MAX_READ) + '\n…（文件过长，已截断，共 ' + txt.length + ' 字符）';
      return txt === '' ? '（空文件）' : txt;
    }
    if (name === 'write_file') {
      ensureDir(FS.dirname(a.path));
      FS.write(a.path, String(a.content == null ? '' : a.content));
      L.FS.persist && L.FS.persist();
      return '已写入 ' + a.path + ' · ' + bytes(String(a.content || '').length);
    }
    if (name === 'edit_file') {
      var src = FS.read(a.path);
      var old = String(a.old_string == null ? '' : a.old_string);
      if (!old) throw new Error('old_string 不能为空');
      var idx = src.indexOf(old);
      if (idx < 0) throw new Error('未找到要替换的文本');
      if (src.indexOf(old, idx + old.length) >= 0) throw new Error('old_string 在文件中出现多次，请提供更长的唯一片段');
      var next = src.slice(0, idx) + String(a.new_string == null ? '' : a.new_string) + src.slice(idx + old.length);
      FS.write(a.path, next);
      L.FS.persist && L.FS.persist();
      return '已修改 ' + a.path + '（替换 ' + old.length + ' → ' + String(a.new_string || '').length + ' 字符）';
    }
    if (name === 'make_dir') {
      ensureDir(a.path);
      return '已创建目录 ' + a.path;
    }
    if (name === 'delete_path') {
      FS.remove(a.path, null, true);
      L.FS.persist && L.FS.persist();
      return '已删除 ' + a.path;
    }
    if (name === 'search_files') {
      var base = a.path || (FS.HOME + '/Desktop');
      var q = String(a.query || '');
      if (!q) throw new Error('query 不能为空');
      var all = walkAll(base, [], 0);
      var hits = [];
      all.forEach(function (it) {
        if (hits.length > 60) return;
        if (it.type !== 'file') return;
        if (a.in_content === false) {
          if (it.name.toLowerCase().indexOf(q.toLowerCase()) >= 0) hits.push(it.path);
          return;
        }
        var body;
        try { body = FS.read(it.path); } catch (e) { return; }
        if (body.indexOf(q) < 0) return;
        body.split('\n').forEach(function (line, i) {
          if (hits.length < 60 && line.indexOf(q) >= 0) hits.push(it.path + ':' + (i + 1) + ': ' + line.trim().slice(0, 160));
        });
      });
      return hits.length ? hits.join('\n') : '没有找到「' + q + '」';
    }
    if (name === 'run_shell') return runShell(a.command);
    throw new Error('未知工具: ' + name);
  }

  /* ---------------- 内置 shell ---------------- */
  var cwd = FS.HOME + '/Desktop';

  function tokenize(s) {
    var out = [], cur = '', q = null, esc2 = false;
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      if (esc2) { cur += ch; esc2 = false; continue; }
      if (ch === '\\') { esc2 = true; continue; }
      if (q) { if (ch === q) q = null; else cur += ch; continue; }
      if (ch === '"' || ch === "'") { q = ch; continue; }
      if (/\s/.test(ch)) { if (cur) { out.push(cur); cur = ''; } continue; }
      cur += ch;
    }
    if (cur) out.push(cur);
    return out;
  }

  function runShell(cmdline) {
    var s = String(cmdline || '').trim();
    if (!s) return '（空命令）';
    /* 简单重定向：echo xxx > file */
    var redir = s.match(/^(.*?)\s*>\s*(\S+)$/);
    if (redir) {
      var outTxt = runShell(redir[1]);
      var target = FS.normalize(redir[2], cwd);
      ensureDir(FS.dirname(target));
      FS.write(target, outTxt === '（空）' ? '' : outTxt);
      return '已写入 ' + target;
    }
    var parts = tokenize(s);
    var c = parts[0], a = parts.slice(1);
    var flags = a.filter(function (x) { return x.charAt(0) === '-'; });
    var args = a.filter(function (x) { return x.charAt(0) !== '-'; });

    if (c === 'pwd') return cwd;
    if (c === 'cd') {
      var d = args[0] || FS.HOME;
      var np = FS.normalize(d, cwd);
      if (!FS.exists(np)) throw new Error('cd: ' + d + ': 没有那个目录');
      if (!FS.isDir(np)) throw new Error('cd: ' + d + ': 不是目录');
      cwd = np;
      return '当前目录 → ' + cwd;
    }
    if (c === 'ls' || c === 'll') {
      var t = FS.normalize(args[0] || '.', cwd);
      if (!FS.exists(t)) throw new Error('ls: ' + args[0] + ': 没有那个文件或目录');
      if (!FS.isDir(t)) return t;
      var rows = FS.list(t);
      if (flags.indexOf('-l') >= 0 || c === 'll') {
        return rows.map(function (r) { return r.mode + '  ' + String(r.size).padStart(6) + '  ' + r.name; }).join('\n') || '（空）';
      }
      return rows.map(function (r) { return r.name + (r.type === 'dir' ? '/' : ''); }).join('  ') || '（空）';
    }
    if (c === 'cat') {
      if (!args.length) throw new Error('cat: 缺少文件名');
      return args.map(function (f) { return FS.read(FS.normalize(f, cwd)); }).join('');
    }
    if (c === 'echo') return args.join(' ');
    if (c === 'mkdir') { args.forEach(function (d) { ensureDir(FS.normalize(d, cwd)); }); return '已创建 ' + args.join(' '); }
    if (c === 'touch') {
      args.forEach(function (f) {
        var p = FS.normalize(f, cwd);
        ensureDir(FS.dirname(p));
        if (!FS.exists(p)) FS.write(p, '');
      });
      return '';
    }
    if (c === 'rm') {
      var rec = flags.some(function (f) { return f.indexOf('r') >= 0; });
      args.forEach(function (f) { FS.remove(FS.normalize(f, cwd), null, rec); });
      return '已删除 ' + args.join(' ');
    }
    if (c === 'cp' || c === 'mv') {
      if (args.length < 2) throw new Error(c + ': 需要源和目标');
      var dst = FS.normalize(args[1], cwd);
      if (c === 'cp') FS.copy(FS.normalize(args[0], cwd), dst);
      else FS.move(FS.normalize(args[0], cwd), dst);
      return '完成 ' + args[0] + ' → ' + args[1];
    }
    if (c === 'wc') {
      var txt = FS.read(FS.normalize(args[0], cwd));
      var lines = txt ? txt.split('\n').length : 0;
      return String(lines).padStart(6) + ' ' + String(txt.length).padStart(8) + ' ' + args[0];
    }
    if (c === 'head' || c === 'tail') {
      var n = 10;
      var ni = a.findIndex(function (x) { return x === '-n'; });
      if (ni >= 0) n = parseInt(a[ni + 1], 10) || 10;
      var files = args.filter(function (x) { return !/^\d+$/.test(x); });
      var body = FS.read(FS.normalize(files[0], cwd)).split('\n');
      return (c === 'head' ? body.slice(0, n) : body.slice(-n)).join('\n');
    }
    if (c === 'grep') {
      if (args.length < 2) throw new Error('grep: 用法 grep <模式> <文件>');
      var pat = args[0];
      var bd = FS.read(FS.normalize(args[1], cwd));
      var res = [];
      bd.split('\n').forEach(function (line, i) {
        if (line.indexOf(pat) >= 0) res.push(args[1] + ':' + (i + 1) + ': ' + line);
      });
      return res.join('\n') || '（没有匹配）';
    }
    if (c === 'find') {
      var start = FS.normalize(args[0] || '.', cwd);
      var nameI = a.indexOf('-name');
      var pat2 = nameI >= 0 ? String(a[nameI + 1] || '').replace(/\*/g, '') : '';
      var all = walkAll(start, [], 0);
      return all.filter(function (it) { return !pat2 || it.name.indexOf(pat2) >= 0; })
        .map(function (it) { return it.path; }).join('\n') || '（没有匹配）';
    }
    if (c === 'tree') {
      var rootP = FS.normalize(args[0] || '.', cwd);
      var lines = [rootP];
      (function rec(p, pre) {
        var kids = FS.list(p);
        kids.forEach(function (k, i) {
          var last = i === kids.length - 1;
          lines.push(pre + (last ? '└── ' : '├── ') + k.name);
          if (k.type === 'dir') rec((p === '/' ? '' : p) + '/' + k.name, pre + (last ? '    ' : '│   '));
        });
      })(rootP, '');
      return lines.join('\n');
    }
    if (c === 'date') return new Date().toString();
    if (c === 'whoami') return FS.USER;
    if (c === 'hostname') return FS.HOST;
    if (c === 'uname') return 'LumenOS 1.0 Aurora x86_64 (browser)';
    if (c === 'clear') return '（清屏）';
    if (c === 'du') {
      var dp = FS.normalize(args[0] || '.', cwd);
      return bytes(FS.sizeOf ? FS.sizeOf(dp) : 0) + '\t' + dp;
    }
    if (c === 'which') return args[0] + ': builtin（LumenOS 内置命令）';
    throw new Error('bash: ' + c + ': command not found');
  }

  /* ============================================================
     API
     ============================================================ */
  function endpoint(baseUrl) {
    var b = String(baseUrl || '').trim().replace(/\/+$/, '');
    if (!b) return '';
    return /\/chat\/completions$/.test(b) ? b : b + '/chat/completions';
  }

  function apiChat(cfg, messages, signal) {
    var url = endpoint(cfg.baseUrl);
    if (!url) return Promise.reject(new Error('还没有填写 API 地址'));
    var headers = { 'Content-Type': 'application/json' };
    if (cfg.apiKey) headers['Authorization'] = 'Bearer ' + cfg.apiKey;
    var body = { model: cfg.model, messages: messages, temperature: Number(cfg.temp) || 0 };
    if (cfg.useTools) { body.tools = TOOLS; body.tool_choice = 'auto'; }
    return fetch(url, {
      method: 'POST', headers: headers, body: JSON.stringify(body), signal: signal
    }).then(function (r) {
      if (!r.ok) {
        return r.text().then(function (t) {
          var msg = t;
          try {
            var j = JSON.parse(t);
            msg = (j.error && (j.error.message || j.error.code)) || j.message || t;
          } catch (e) { }
          throw new Error('HTTP ' + r.status + ' · ' + String(msg).slice(0, 400));
        });
      }
      return r.json();
    }, function (err) {
      if (err && err.name === 'AbortError') throw err;
      throw new Error('请求失败：' + (err && err.message ? err.message : '网络错误') +
        '\n可能是浏览器 CORS 拦截、地址不可达或缺少 API Key。');
    });
  }

  /* ============================================================
     UI
     ============================================================ */
  function createHarness(win) {
    var cfg = loadCfg();
    var convs = loadConvs();
    var curId = convs[0].id;
    var busy = false, abortCtrl = null, pending = '';

    var root = h(
      '<div class="hn">' +
        '<aside class="hn-side">' +
          '<div class="hn-brand">' +
            '<span class="hn-brand-ic">' + icon('agent', 17) + '</span>' +
            '<span class="hn-brand-tx">Harness</span>' +
            '<button class="hn-new" title="新建会话">' + icon('plus', 14) + '</button>' +
          '</div>' +
          '<div class="hn-convlist"></div>' +
          '<button class="hn-cfgbtn">' + icon('settings', 14) + '<span>模型与 API</span></button>' +
        '</aside>' +
        '<main class="hn-main">' +
          '<header class="hn-head">' +
            '<div class="hn-head-l"><span class="hn-htitle">新会话</span></div>' +
            '<div class="hn-head-r">' +
              '<span class="hn-model"></span>' +
              '<button class="hn-stop" hidden>' + icon('stop', 12) + '停止</button>' +
            '</div>' +
          '</header>' +
          '<div class="hn-flow"></div>' +
          '<div class="hn-compose">' +
            '<textarea class="hn-input" rows="1" placeholder="让我做什么…"></textarea>' +
            '<button class="hn-send" title="发送">' + icon('send', 15) + '</button>' +
          '</div>' +
        '</main>' +
        '<div class="hn-settings hidden"></div>' +
      '</div>');

    var flow = root.querySelector('.hn-flow');
    var input = root.querySelector('.hn-input');
    var sendBtn = root.querySelector('.hn-send');
    var stopBtn = root.querySelector('.hn-stop');
    var convList = root.querySelector('.hn-convlist');
    var headTitle = root.querySelector('.hn-htitle');
    var modelTag = root.querySelector('.hn-model');
    var settingsEl = root.querySelector('.hn-settings');

    function getConv() {
      for (var i = 0; i < convs.length; i++) if (convs[i].id === curId) return convs[i];
      curId = convs[0].id;
      return convs[0];
    }

    /* ---------------- 侧栏 ---------------- */
    function renderSide() {
      var html = convs.map(function (c) {
        var last = c.msgs.filter(function (m) { return m.role === 'user'; }).pop();
        var sub = last ? last.content.replace(/\s+/g, ' ').slice(0, 40) : '还没有消息';
        return '<div class="hn-conv' + (c.id === curId ? ' active' : '') + '" data-conv="' + c.id + '">' +
          '<div class="hn-conv-t">' + esc(c.title) + '</div>' +
          '<div class="hn-conv-s">' + esc(sub) + '</div>' +
          '<button class="hn-conv-x" data-del="' + c.id + '" title="删除">' + icon('x', 11) + '</button>' +
          '</div>';
      }).join('');
      convList.innerHTML = html;
      modelTag.textContent = cfg.model || '未配置';
      modelTag.title = cfg.baseUrl || '';
      modelTag.classList.toggle('off', !cfg.baseUrl || !cfg.apiKey);
    }

    /* ---------------- 消息渲染 ---------------- */
    function toolResultOf(conv, id) {
      for (var i = 0; i < conv.msgs.length; i++) {
        var m = conv.msgs[i];
        if (m.role === 'tool' && m.tool_call_id === id) return m;
      }
      return null;
    }

    function toolCardHTML(name, argsStr, res) {
      var ok = res && !res.err;
      var args = {};
      try { args = JSON.parse(argsStr || '{}'); } catch (e) { }
      var summary = '';
      if (name === 'write_file') summary = args.path + ' · ' + bytes(String(args.content || '').length);
      else if (name === 'read_file' || name === 'list_dir' || name === 'make_dir' || name === 'delete_path') summary = args.path || '';
      else if (name === 'edit_file') summary = args.path || '';
      else if (name === 'search_files') summary = '「' + (args.query || '') + '」';
      else if (name === 'run_shell') summary = args.command || '';
      else summary = argsStr || '';
      var body = res ? String(res.content || '') : '执行中…';
      if (body.length > 1600) body = body.slice(0, 1600) + '\n…（输出已截断）';
      return '<div class="hn-tool' + (res ? (ok ? ' ok' : ' err') : ' run') + '">' +
        '<button class="hn-tool-h">' +
          '<span class="hn-tool-ic">' + icon(ok ? 'check' : (res ? 'alert' : 'activity'), 12) + '</span>' +
          '<span class="hn-tool-n">' + esc(name) + '</span>' +
          '<span class="hn-tool-s">' + esc(summary).slice(0, 120) + '</span>' +
          '<span class="hn-tool-ch">' + icon('chevron-down', 12) + '</span>' +
        '</button>' +
        '<pre class="hn-tool-b">' + esc(body) + '</pre>' +
      '</div>';
    }

    function msgHTML(conv, m) {
      if (m.role === 'tool') return '';
      if (m.role === 'user') {
        return '<div class="hn-msg me"><div class="hn-bubble">' + esc(m.content).replace(/\n/g, '<br>') + '</div>' +
          '<div class="hn-time">' + nowTime(m.at) + '</div></div>';
      }
      if (m.role === 'error') {
        return '<div class="hn-msg"><div class="hn-err">' + icon('alert', 14) +
          '<div>' + esc(m.content).replace(/\n/g, '<br>') + '</div></div></div>';
      }
      var body = '';
      if (m.content) body += '<div class="hn-md">' + md(m.content) + '</div>';
      if (m.tool_calls && m.tool_calls.length) {
        body += m.tool_calls.map(function (tc) {
          return toolCardHTML(tc.function && tc.function.name, tc.function && tc.function.arguments, toolResultOf(conv, tc.id));
        }).join('');
      }
      return '<div class="hn-msg ai"><div class="hn-avatar">' + icon('agent', 13) + '</div>' +
        '<div class="hn-ai-body">' + body + '<div class="hn-time">' + nowTime(m.at) + '</div></div></div>';
    }

    function emptyHTML() {
      return '<div class="hn-empty">' +
        '<div class="hn-empty-ic">' + icon('agent', 34) + '</div>' +
        '<h2>Harness</h2>' +
        '<p>接上任意 OpenAI 兼容 API，就能在这个桌面里读写文件、跑命令。</p>' +
        '<div class="hn-chips">' +
          '<button class="hn-chip" data-fill="看看桌面里有哪些文件，挑一个讲讲它做什么">看看桌面文件</button>' +
          '<button class="hn-chip" data-fill="新建一个 hello.py，打印当前时间，然后跑一下">写并运行一个脚本</button>' +
          '<button class="hn-chip" data-fill="把 /home/user/Desktop 下的文本文件整理成一份目录说明">整理目录</button>' +
        '</div>' +
        '<div class="hn-empty-tip">没有 API Key？点左下角「模型与 API」配置，支持 OpenAI / DeepSeek / 通义 / Ollama。</div>' +
      '</div>';
    }

    function renderFlow() {
      var conv = getConv();
      var parts = conv.msgs.map(function (m) { return msgHTML(conv, m); }).join('');
      if (!conv.msgs.length) parts = emptyHTML();
      if (busy) {
        parts += '<div class="hn-msg ai"><div class="hn-avatar">' + icon('agent', 13) + '</div>' +
          '<div class="hn-ai-body"><div class="hn-think"><i></i><i></i><i></i>' +
          (pending ? '<span>' + esc(pending) + '</span>' : '') + '</div></div></div>';
      }
      flow.innerHTML = parts;
      flow.scrollTop = flow.scrollHeight;
      headTitle.textContent = conv.title;
      win.setTitle(conv.title + ' — Harness');
    }

    function syncBusy() {
      stopBtn.hidden = !busy;
      sendBtn.disabled = busy;
      root.classList.toggle('busy', busy);
    }

    /* ---------------- 标题 ---------------- */
    function refreshTitle(conv) {
      if (conv.title && conv.title !== '新会话') return;
      var first = conv.msgs.filter(function (m) { return m.role === 'user'; })[0];
      if (first) conv.title = first.content.replace(/\s+/g, ' ').trim().slice(0, 22) || '新会话';
    }

    /* ---------------- 发送 / 智能体循环 ---------------- */
    function buildPayload(conv) {
      var arr = [];
      if (cfg.sys.trim()) arr.push({ role: 'system', content: cfg.sys });
      conv.msgs.forEach(function (m) {
        if (m.role === 'error') return;
        if (m.role === 'tool') {
          arr.push({ role: 'tool', tool_call_id: m.tool_call_id, content: String(m.content || '') });
          return;
        }
        if (m.role === 'assistant') {
          var o = { role: 'assistant', content: m.content || '' };
          if (m.tool_calls && m.tool_calls.length) o.tool_calls = m.tool_calls;
          arr.push(o);
          return;
        }
        arr.push({ role: 'user', content: String(m.content || '') });
      });
      return arr;
    }

    async function runAgent(text) {
      if (busy) return;
      var conv = getConv();
      conv.msgs.push({ role: 'user', content: text, at: Date.now() });
      conv.at = Date.now();
      refreshTitle(conv);
      busy = true; pending = '正在思考'; syncBusy();
      renderFlow(); renderSide(); saveConvs(convs);

      abortCtrl = global.AbortController ? new AbortController() : null;
      var stopped = false;
      try {
        for (var turn = 0; turn < (Number(cfg.maxTurns) || 12); turn++) {
          pending = turn === 0 ? '正在思考' : '正在处理工具结果';
          renderFlow();
          var data = await apiChat(cfg, buildPayload(conv), abortCtrl ? abortCtrl.signal : undefined);
          var choice = (data.choices && data.choices[0]) || {};
          var m = choice.message || {};
          var rec = {
            role: 'assistant',
            content: m.content || '',
            tool_calls: m.tool_calls || null,
            at: Date.now()
          };
          conv.msgs.push(rec);
          renderFlow(); saveConvs(convs);

          if (!m.tool_calls || !m.tool_calls.length) break;

          for (var i = 0; i < m.tool_calls.length; i++) {
            var tc = m.tool_calls[i];
            var tname = (tc.function && tc.function.name) || '';
            var targs = {};
            try { targs = JSON.parse((tc.function && tc.function.arguments) || '{}'); } catch (e) { targs = {}; }
            pending = '正在执行 ' + tname;
            renderFlow();
            var out = '', err = false;
            try { out = String(execTool(tname, targs)); }
            catch (e2) { out = '错误: ' + (e2 && e2.message ? e2.message : e2); err = true; }
            conv.msgs.push({
              role: 'tool', tool_call_id: tc.id, name: tname,
              content: out, err: err, at: Date.now()
            });
            renderFlow(); saveConvs(convs);
          }
        }
      } catch (e) {
        if (e && e.name === 'AbortError') {
          stopped = true;
          conv.msgs.push({ role: 'error', content: '已停止生成。', at: Date.now() });
        } else {
          conv.msgs.push({ role: 'error', content: (e && e.message) || String(e), at: Date.now() });
        }
      }
      busy = false; pending = ''; abortCtrl = null;
      syncBusy(); renderFlow(); renderSide(); saveConvs(convs);
      if (!stopped) conv.at = Date.now();
    }

    /* ---------------- 输入框 ---------------- */
    function autoGrow() {
      input.style.height = 'auto';
      input.style.height = Math.min(160, input.scrollHeight) + 'px';
    }
    function submit() {
      var v = input.value.trim();
      if (!v || busy) return;
      if (!cfg.baseUrl) { openSettings('先配置 API 地址'); return; }
      input.value = ''; autoGrow();
      runAgent(v);
    }

    input.addEventListener('input', autoGrow);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); }
      e.stopPropagation();
    });
    sendBtn.addEventListener('click', submit);
    stopBtn.addEventListener('click', function () {
      if (abortCtrl) { try { abortCtrl.abort(); } catch (e) { } }
    });

    /* ---------------- 事件委托 ---------------- */
    root.addEventListener('click', function (e) {
      var chip = e.target.closest('.hn-chip');
      if (chip) { input.value = chip.dataset.fill; autoGrow(); input.focus(); return; }

      var toolH = e.target.closest('.hn-tool-h');
      if (toolH) { toolH.parentNode.classList.toggle('open'); return; }

      var del = e.target.closest('[data-del]');
      if (del) {
        var id = del.dataset.del;
        if (convs.length === 1) { convs[0] = { id: convs[0].id, title: '新会话', msgs: [], at: Date.now() }; curId = convs[0].id; }
        else {
          convs = convs.filter(function (c) { return c.id !== id; });
          if (curId === id) curId = convs[0].id;
        }
        saveConvs(convs); renderSide(); renderFlow();
        return;
      }

      var convEl = e.target.closest('[data-conv]');
      if (convEl) {
        curId = convEl.dataset.conv;
        renderSide(); renderFlow();
        return;
      }

      if (e.target.closest('.hn-new')) {
        var nc = { id: uid(), title: '新会话', msgs: [], at: Date.now() };
        convs.unshift(nc); curId = nc.id;
        saveConvs(convs); renderSide(); renderFlow(); input.focus();
        return;
      }
      if (e.target.closest('.hn-cfgbtn')) { openSettings(); return; }
    });

    /* ---------------- 设置面板 ---------------- */
    function openSettings(tip) {
      renderSettings(tip);
      settingsEl.classList.remove('hidden');
    }
    function closeSettings() { settingsEl.classList.add('hidden'); }

    function renderSettings(tip) {
      var pres = PRESETS.map(function (p) {
        return '<button class="hn-preset' + (cfg.preset === p.id ? ' active' : '') + '" data-preset="' + p.id + '">' +
          esc(p.name) + '</button>';
      }).join('');
      settingsEl.innerHTML =
        '<div class="hn-set-card">' +
          '<div class="hn-set-head"><h3>模型与 API</h3>' +
            '<button class="hn-set-x">' + icon('x', 15) + '</button></div>' +
          (tip ? '<div class="hn-set-tip">' + icon('info', 14) + '<span>' + esc(tip) + '</span></div>' : '') +
          '<div class="hn-set-body">' +
            '<label class="hn-field"><span>服务商预设</span><div class="hn-presets">' + pres + '</div></label>' +
            '<label class="hn-field"><span>API 地址（Base URL）</span>' +
              '<input class="hn-in" data-k="baseUrl" value="' + esc(cfg.baseUrl) + '" placeholder="https://api.openai.com/v1"></label>' +
            '<label class="hn-field"><span>API Key</span>' +
              '<input class="hn-in" data-k="apiKey" type="password" value="' + esc(cfg.apiKey) + '" placeholder="sk-…"></label>' +
            '<div class="hn-row2">' +
              '<label class="hn-field"><span>模型</span>' +
                '<input class="hn-in" data-k="model" value="' + esc(cfg.model) + '" placeholder="gpt-4o-mini"></label>' +
              '<label class="hn-field"><span>温度</span>' +
                '<input class="hn-in" data-k="temp" type="number" step="0.1" min="0" max="2" value="' + esc(cfg.temp) + '"></label>' +
            '</div>' +
            '<label class="hn-field"><span>最大工具轮次</span>' +
              '<input class="hn-in" data-k="maxTurns" type="number" min="1" max="50" value="' + esc(cfg.maxTurns) + '"></label>' +
            '<label class="hn-field"><span>系统提示词</span>' +
              '<textarea class="hn-in hn-ta" data-k="sys" rows="4">' + esc(cfg.sys) + '</textarea></label>' +
            '<label class="hn-check"><input type="checkbox" data-k="useTools"' + (cfg.useTools ? ' checked' : '') + '>' +
              '<span>允许调用工具（关掉就只聊天，不碰文件）</span></label>' +
            '<div class="hn-note">浏览器直连 API 需要对方允许跨域。OpenAI 官方域名会拦截，建议用中转地址或本地 Ollama。</div>' +
            '<div class="hn-set-foot">' +
              '<button class="hn-test">测试连接</button>' +
              '<button class="hn-save">保存</button>' +
            '</div>' +
            '<div class="hn-test-out"></div>' +
          '</div>' +
        '</div>';

      settingsEl.onclick = function (e) {
        if (e.target === settingsEl) { closeSettings(); return; }
        if (e.target.closest('.hn-set-x')) { closeSettings(); return; }
        var p = e.target.closest('[data-preset]');
        if (p) {
          var pr = PRESETS.filter(function (x) { return x.id === p.dataset.preset; })[0];
          if (pr) {
            cfg.preset = pr.id; cfg.baseUrl = pr.base; cfg.model = pr.model;
            renderSettings(tip);
          }
          return;
        }
        if (e.target.closest('.hn-test')) { testConn(); return; }
        if (e.target.closest('.hn-save')) { commitSettings(); closeSettings(); return; }
      };
    }

    function readForm() {
      settingsEl.querySelectorAll('[data-k]').forEach(function (el) {
        var k = el.dataset.k;
        if (el.type === 'checkbox') cfg[k] = el.checked;
        else if (el.type === 'number') cfg[k] = Number(el.value);
        else cfg[k] = el.value;
      });
      return cfg;
    }

    function commitSettings() {
      readForm();
      saveCfg(cfg);
      renderSide();
      L.OS.notify('已保存 Harness 配置', cfg.model + ' · ' + (cfg.baseUrl || '未设置地址'), 'check');
    }

    function testConn() {
      readForm();
      var out = settingsEl.querySelector('.hn-test-out');
      out.className = 'hn-test-out';
      out.textContent = '正在连接…';
      var base = String(cfg.baseUrl || '').replace(/\/+$/, '');
      var headers = {};
      if (cfg.apiKey) headers['Authorization'] = 'Bearer ' + cfg.apiKey;
      fetch(base + '/models', { headers: headers })
        .then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        })
        .then(function (j) {
          var n = (j.data && j.data.length) || 0;
          out.className = 'hn-test-out ok';
          out.textContent = '连接成功 · 该服务返回 ' + n + ' 个模型';
        })
        .catch(function (e) {
          out.className = 'hn-test-out err';
          out.textContent = '连接失败：' + (e.message || e) + '（可能是跨域限制或地址/Key 有误）';
        });
    }

    /* ---------------- 初始化 ---------------- */
    renderSide();
    renderFlow();
    syncBusy();
    autoGrow();
    setTimeout(function () { input.focus(); }, 60);

    return {
      el: root,
      title: 'Harness',
      onKey: function (e) {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') { e.preventDefault(); root.querySelector('.hn-new').click(); }
      }
    };
  }

  /* ============================================================
     注册
     ============================================================ */
  apps.harness = {
    id: 'harness', name: 'Harness', en: 'Harness', icon: 'agent',
    desc: '接 API 的智能体，能读写文件', category: '开发',
    width: 1060, height: 700, minW: 760, minH: 500,
    dock: true, order: 8, tone: 'violet', create: createHarness
  };
})(window);
