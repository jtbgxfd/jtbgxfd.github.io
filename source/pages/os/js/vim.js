/* ==========================================================================
   LumenOS · vim
   一个真的能编辑文件的模态编辑器：普通 / 插入 / 可视 / 命令行四种模式，
   支持 motion、操作符、计数前缀、撤销栈、搜索高亮，直接读写 L.FS。
   ========================================================================== */
(function (global) {
  'use strict';

  var L = global.Lumen = global.Lumen || {};
  var FS = L.FS;

  /* ------------------------------ 字符宽度 ------------------------------ */
  var WIDE_RE = /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6\u3000-\u303F]/;
  function isWide(ch) { return ch ? WIDE_RE.test(ch) : false; }
  function cellsOf(str) {
    var n = 0;
    for (var i = 0; i < str.length; i++) n += isWide(str.charAt(i)) ? 2 : 1;
    return n;
  }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function clsOf(ch) {
    if (!ch || /\s/.test(ch)) return 0;
    if (/[0-9A-Za-z_$\u00C0-\u024F]/.test(ch) || isWide(ch)) return 1;
    return 2;
  }

  /* 宽字符在等宽字体里并不正好是西文的两倍宽，包一层固定 2 格宽度的
     inline-block，光标位置才和字形对得上。 */
  function wideify(s) {
    if (!/[^\x00-\xff]/.test(s)) return esc(s);
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      out += isWide(ch) ? '<i class="vim-wide">' + esc(ch) + '</i>' : esc(ch);
    }
    return out;
  }

  var MODE_LABEL = { normal: 'NORMAL', insert: 'INSERT', visual: 'VISUAL', visualLine: 'V-LINE', cmdline: 'COMMAND' };

  /* ================================ Vim ================================ */
  function Vim(host, opts) {
    opts = opts || {};
    this.host = host;
    this.cwd = opts.cwd || FS.HOME;
    this.onExit = opts.onExit || function () { };

    this.lines = [''];
    this.path = null;
    this.name = '[No Name]';
    this.isNew = true;

    this.row = 0;
    this.col = 0;
    this.topRow = 0;
    this.leftCol = 0;

    this.mode = 'normal';
    this.count = 0;
    this.op = null;            /* d / y / c 等待 motion */
    this.prefix = '';          /* g / Z 等前缀键 */
    this.reg = '';             /* 简化寄存器 */
    this.regLine = false;
    this.undoStack = [];
    this.redoStack = [];
    this.dirty = false;

    this.search = '';
    this.searchDir = 1;
    this.visual = null;        /* {row, col} 可视起点 */

    this.cmdPrefix = ':';
    this.cmd = '';
    this.msg = '';
    this.msgErr = false;

    this.showNu = true;
    this.cw = 8;
    this.lh = 18;
    this.cols = 80;
    this.rows = 24;

    if (opts.path) this.open(opts.path);
  }

  /* ------------------------------ 文件 ------------------------------ */
  Vim.prototype.open = function (p) {
    this.path = FS.normalize(p, this.cwd);
    this.name = FS.basename(this.path);
    if (FS.exists(this.path) && !FS.isDir(this.path)) {
      var txt = FS.read(this.path);
      var arr = txt.split('\n');
      if (arr.length > 1 && arr[arr.length - 1] === '') arr.pop();
      this.lines = arr.length ? arr : [''];
      this.isNew = false;
    } else {
      this.isNew = true;
    }
    this.row = 0; this.col = 0; this.topRow = 0; this.leftCol = 0;
    this.dirty = false;
    this.undoStack = []; this.redoStack = [];
    if (this.win && this.win.setTitle) this.win.setTitle(this.name);
  };

  Vim.prototype.text = function () { return this.lines.join('\n') + '\n'; };

  Vim.prototype.setDirty = function () {
    this.dirty = true;
    if (this.win && this.win.setTitle) this.win.setTitle(this.name + ' [+]');
  };

  /* ------------------------------ 挂载 ------------------------------ */
  Vim.prototype.mount = function (win) {
    var self = this;
    this.win = win || null;

    if (getComputedStyle(this.host).position === 'static') this.host.style.position = 'relative';

    var el = document.createElement('div');
    el.className = 'vim';
    el.innerHTML =
      '<div class="vim-body"><div class="vim-rows"></div><div class="vim-cursor"></div></div>' +
      '<div class="vim-status"><b class="vim-mode"></b><span class="vim-name"></span><span class="vim-pos"></span></div>' +
      '<div class="vim-cmd"></div>' +
      '<textarea class="vim-ime" spellcheck="false" autocomplete="off" autocapitalize="off"></textarea>';
    this.host.appendChild(el);
    this.el = el;

    this.bodyEl = el.querySelector('.vim-body');
    this.rowsEl = el.querySelector('.vim-rows');
    this.cursorEl = el.querySelector('.vim-cursor');
    this.modeEl = el.querySelector('.vim-mode');
    this.nameEl = el.querySelector('.vim-name');
    this.posEl = el.querySelector('.vim-pos');
    this.cmdEl = el.querySelector('.vim-cmd');
    this.ime = el.querySelector('.vim-ime');

    this.measure();

    el.addEventListener('mousedown', function (e) { self.focus(); });
    this.ime.addEventListener('keydown', function (e) { self.onKeyDown(e); });
    this.ime.addEventListener('input', function () { self.onInput(); });
    this.ime.addEventListener('compositionend', function () { self.onInput(); });

    this.ro = null;
    if (global.ResizeObserver) {
      this.ro = new ResizeObserver(function () { self.measure(); self.render(); });
      this.ro.observe(this.bodyEl);
    }

    this.render();
    this.focus();
    return this;
  };

  Vim.prototype.focus = function () {
    var self = this;
    setTimeout(function () { if (self.ime) self.ime.focus(); }, 0);
  };

  Vim.prototype.unmount = function () {
    if (this.ro) { this.ro.disconnect(); this.ro = null; }
    if (this.el && this.el.parentElement) this.el.parentElement.removeChild(this.el);
    this.el = null;
  };

  /* ------------------------------ 尺寸 ------------------------------ */
  Vim.prototype.measure = function () {
    if (!this.bodyEl) return;
    var cs = getComputedStyle(this.bodyEl);
    if (!Vim._ctx) Vim._ctx = document.createElement('canvas').getContext('2d');
    var font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
    Vim._ctx.font = font;
    var w = Vim._ctx.measureText('0000000000').width / 10;
    if (w > 0) this.cw = w;
    this.lh = parseFloat(cs.lineHeight);
    if (!this.lh || isNaN(this.lh)) this.lh = Math.round(parseFloat(cs.fontSize) * 1.42);

    var gut = this.showNu ? (String(this.lines.length).length + 1) * this.cw + 10 : 0;
    this.gutterW = gut;
    this.cols = Math.max(10, Math.floor((this.bodyEl.clientWidth - gut - 12) / this.cw));
    this.rows = Math.max(1, Math.floor((this.bodyEl.clientHeight - 2) / this.lh));
    this.el.style.setProperty('--vim-gutter', gut + 'px');
    this.el.style.setProperty('--vim-cw', this.cw + 'px');
    this.el.style.setProperty('--vim-lh', this.lh + 'px');
  };

  /* ------------------------------ 光标 ------------------------------ */
  Vim.prototype.line = function (i) { return this.lines[i] === undefined ? '' : this.lines[i]; };

  Vim.prototype.maxCol = function (row) {
    var len = this.line(row).length;
    if (this.mode === 'insert') return len;
    return Math.max(0, len - 1);
  };

  Vim.prototype.clamp = function () {
    if (this.row < 0) this.row = 0;
    if (this.row > this.lines.length - 1) this.row = this.lines.length - 1;
    var mc = this.maxCol(this.row);
    if (this.col > mc) this.col = mc;
    if (this.col < 0) this.col = 0;
  };

  Vim.prototype.moveTo = function (row, col) {
    this.row = row; this.col = col; this.clamp();
  };

  Vim.prototype.setMode = function (m) {
    this.mode = m;
    if (m === 'insert') this.insSnapped = false;
    if (m === 'normal') { this.op = null; this.prefix = ''; this.count = 0; }
    if (m === 'normal' || m === 'visual' || m === 'visualLine') this.clamp();
    this.render();
  };

  /* ------------------------------ 渲染 ------------------------------ */
  Vim.prototype.render = function () {
    if (!this.el) return;
    var self = this;
    this.measure();

    /* 滚动到可见 */
    if (this.row < this.topRow) this.topRow = this.row;
    if (this.row >= this.topRow + this.rows) this.topRow = this.row - this.rows + 1;
    var curCells = cellsOf(this.line(this.row).slice(0, this.col));
    if (curCells < this.leftCol) this.leftCol = curCells;
    if (curCells >= this.leftCol + this.cols) this.leftCol = Math.max(0, curCells - this.cols + 1);

    var html = '';
    for (var i = 0; i < this.rows; i++) {
      var li = this.topRow + i;
      var top = i * this.lh;
      if (li >= this.lines.length) {
        html += '<div class="vim-row vim-eolrow" style="top:' + top + 'px;height:' + this.lh + 'px">' +
          (this.showNu ? '<span class="vim-num"></span>' : '') + '<span class="vim-tilde">~</span></div>';
        continue;
      }
      var txt = this.line(li);
      html += '<div class="vim-row" style="top:' + top + 'px;height:' + this.lh + 'px">' +
        (this.showNu ? '<span class="vim-num">' + (li + 1) + '</span>' : '') +
        '<span class="vim-text">' + this.rowHTML(txt, li) + '</span></div>';
    }
    this.rowsEl.innerHTML = html;

    /* 光标 */
    var cx = this.gutterW + (curCells - this.leftCol) * this.cw;
    var cy = (this.row - this.topRow) * this.lh;
    var wideChar = this.col < this.line(this.row).length && isWide(this.line(this.row).charAt(this.col));
    this.cursorEl.style.left = cx + 'px';
    this.cursorEl.style.top = cy + 'px';
    this.cursorEl.style.width = (wideChar ? 2 : 1) * this.cw + 'px';
    this.cursorEl.style.height = this.lh + 'px';
    this.cursorEl.className = 'vim-cursor m-' + this.mode;

    /* 状态栏 */
    this.modeEl.textContent = MODE_LABEL[this.mode] || 'NORMAL';
    this.modeEl.className = 'vim-mode mode-' + this.mode;
    this.nameEl.textContent = (this.isNew && !this.path ? '[No Name]' : this.name) + (this.dirty ? ' [+]' : '');
    var pct = this.lines.length <= 1 ? 100 : Math.round((this.row + 1) / this.lines.length * 100);
    this.posEl.textContent = (this.row + 1) + ',' + (this.col + 1) + '   ' + pct + '%';

    /* 命令行 / 消息 */
    if (this.mode === 'cmdline') {
      this.cmdEl.className = 'vim-cmd active';
      this.cmdEl.innerHTML = '<span class="vim-pfx">' + esc(this.cmdPrefix) + '</span>' + esc(this.cmd) + '<i class="vim-caret"></i>';
    } else {
      this.cmdEl.className = 'vim-cmd' + (this.msgErr ? ' err' : '');
      this.cmdEl.innerHTML = esc(this.msg);
    }
  };

  /* 单行 HTML：处理可视选区与搜索高亮 */
  Vim.prototype.rowHTML = function (txt, rowIdx) {
    var n = txt.length;
    if (!n) return '';
    var cls = new Array(n);
    var i;
    for (i = 0; i < n; i++) cls[i] = 0;

    if (this.search) {
      var q = this.search, at = txt.indexOf(q);
      while (at >= 0 && q.length) {
        for (i = at; i < Math.min(n, at + q.length); i++) cls[i] = 1;
        at = txt.indexOf(q, at + q.length);
      }
    }

    if ((this.mode === 'visual' || this.mode === 'visualLine') && this.visual) {
      var a = this.visual, b = { row: this.row, col: this.col };
      if (a.row > b.row || (a.row === b.row && a.col > b.col)) { var t = a; a = b; b = t; }
      if (this.mode === 'visualLine') {
        if (rowIdx >= a.row && rowIdx <= b.row) for (i = 0; i < n; i++) cls[i] = 2;
        if (rowIdx === a.row || rowIdx === b.row) { /* 整行都选 */ }
      } else if (rowIdx >= a.row && rowIdx <= b.row) {
        var s = rowIdx === a.row ? a.col : 0;
        var e = rowIdx === b.row ? b.col : n - 1;
        for (i = s; i <= e && i < n; i++) cls[i] = 2;
      }
    }

    /* 只渲染 [leftCol, leftCol+cols) 的可见部分 */
    var out = '', buf = '', curCls = -1, w = 0, cell = 0;
    function flush() {
      if (!buf) return;
      var body = wideify(buf);
      if (curCls === 1) out += '<mark class="vim-hl-search">' + body + '</mark>';
      else if (curCls === 2) out += '<span class="vim-hl-sel">' + body + '</span>';
      else out += body;
      buf = '';
    }
    for (i = 0; i < n; i++) {
      var ch = txt.charAt(i), cw = isWide(ch) ? 2 : 1;
      if (cell + cw <= this.leftCol) { cell += cw; continue; }
      if (w + cw > this.cols) break;
      if (cls[i] !== curCls) { flush(); curCls = cls[i]; }
      buf += ch; w += cw; cell += cw;
    }
    flush();
    return out;
  };

  /* ------------------------------ 键盘 ------------------------------ */
  var CONTROL = { Escape: 1, Enter: 1, Backspace: 1, Delete: 1, Tab: 1, ArrowLeft: 1, ArrowRight: 1, ArrowUp: 1, ArrowDown: 1, Home: 1, End: 1, PageUp: 1, PageDown: 1 };

  Vim.prototype.onKeyDown = function (e) {
    e.stopPropagation();
    var k = e.key;

    /* 输入法组合期间交给 input 事件 */
    if (e.isComposing || k === 'Process') return;

    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      if (e.metaKey) return;
      this.ctrl(k);
      return;
    }
    if (!CONTROL[k]) return;    /* 其余可打印字符走 input 事件，保证中文可输入 */

    e.preventDefault();
    if (k === 'Escape') return this.escKey();
    if (this.mode === 'insert') return this.insertControl(k);
    if (this.mode === 'cmdline') return this.cmdControl(k);
    return this.normalControl(k);
  };

  Vim.prototype.onInput = function () {
    var v = this.ime.value;
    this.ime.value = '';
    if (!v) return;
    if (this.mode === 'insert') { this.insertText(v); return; }
    if (this.mode === 'cmdline') { this.cmd += v; this.render(); return; }
    for (var i = 0; i < v.length; i++) this.feed(v.charAt(i));
    this.render();
  };

  Vim.prototype.escKey = function () {
    this.msg = ''; this.msgErr = false;
    if (this.mode === 'insert') {
      if (this.col > 0) this.col--;
      this.setMode('normal');
      return;
    }
    if (this.mode === 'cmdline') { this.cmd = ''; this.setMode('normal'); return; }
    if (this.mode === 'visual' || this.mode === 'visualLine') { this.visual = null; this.setMode('normal'); return; }
    this.count = 0; this.op = null; this.prefix = '';
    this.render();
  };

  Vim.prototype.ctrl = function (k) {
    if (k === 'd') { this.scrollHalf(1); return; }
    if (k === 'u') { this.scrollHalf(-1); return; }
    if (k === 'f') { this.page(1); return; }
    if (k === 'b') { this.page(-1); return; }
    if (k === 'r') { this.redo(); return; }
    if (k === 'l') { this.render(); return; }
    if (k === 'g') { this.msg = this.name + (this.dirty ? ' [+]' : '') + '  ' + this.lines.length + ' 行'; this.render(); return; }
  };

  Vim.prototype.scrollHalf = function (dir) {
    var n = Math.max(1, Math.floor(this.rows / 2));
    this.moveTo(this.row + dir * n, this.col);
    this.render();
  };
  Vim.prototype.page = function (dir) {
    this.moveTo(this.row + dir * Math.max(1, this.rows - 2), this.col);
    this.render();
  };

  /* ------------------------------ 普通模式 ------------------------------ */
  Vim.prototype.feed = function (ch) {
    var self = this;

    /* g / Z 前缀 */
    if (this.prefix) {
      var p = this.prefix; this.prefix = '';
      if (p === 'g' && ch === 'g') { this.moveTo(this.count ? this.count - 1 : 0, 0); this.count = 0; return; }
      if (p === 'Z' && ch === 'Z') { this.writeQuit(); return; }
      if (p === 'Z' && ch === 'Q') { this.quit(true); return; }
      if (p === 'd' && ch === 'd') { return; }
      return;
    }

    /* 计数 */
    if (/^\d$/.test(ch)) {
      if (ch === '0' && !this.count) { this.col = 0; this.render(); return; }
      this.count = this.count * 10 + Number(ch);
      this.render();
      return;
    }

    var n = this.count || 1;

    /* 操作符等待 motion */
    if (this.op) {
      var op = this.op;
      if (ch === op) { this.op = null; this.count = 0; this.opLine(op, n); return; }
      this.op = null;
      this.opMotion(op, ch, n);
      this.count = 0;
      return;
    }

    switch (ch) {
      /* ---- 移动 ---- */
      case 'h': this.moveTo(this.row, this.col - n); break;
      case 'l': case ' ': this.moveTo(this.row, this.col + n); break;
      case 'j': this.moveTo(this.row + n, this.col); break;
      case 'k': this.moveTo(this.row - n, this.col); break;
      case '0': this.col = 0; this.clamp(); break;
      case '^': this.col = this.firstNonBlank(this.row); break;
      case '$': this.col = Math.max(0, this.line(this.row).length - 1); break;
      case 'w': this.wordForward(n); break;
      case 'b': this.wordBackward(n); break;
      case 'e': this.wordEnd(n); break;
      case 'W': this.wordForward(n); break;
      case 'B': this.wordBackward(n); break;
      case 'G': this.moveTo(n > 1 ? n - 1 : this.lines.length - 1, 0); break;
      case 'g': this.prefix = 'g'; break;
      case 'H': this.moveTo(this.topRow, this.col); break;
      case 'M': this.moveTo(this.topRow + Math.floor(this.rows / 2), this.col); break;
      case 'L': this.moveTo(this.topRow + this.rows - 1, this.col); break;

      /* ---- 进入插入 ---- */
      case 'i': this.setMode('insert'); break;
      case 'I': this.col = this.firstNonBlank(this.row); this.setMode('insert'); break;
      case 'a': this.col = Math.min(this.line(this.row).length, this.col + 1); this.setMode('insert'); break;
      case 'A': this.col = this.line(this.row).length; this.setMode('insert'); break;
      case 'o': this.openLineBelow(); break;
      case 'O': this.openLineAbove(); break;

      /* ---- 编辑 ---- */
      case 'x': this.deleteChars(n); break;
      case 'X': this.deleteBefore(n); break;
      case 'd': this.op = 'd'; return;
      case 'y': this.op = 'y'; return;
      case 'c': this.op = 'c'; return;
      case 'D': this.deleteToEol(); break;
      case 'C': this.changeToEol(); break;
      case 's': this.deleteChars(n); this.setMode('insert'); break;
      case 'S': this.changeLine(); break;
      case 'Y': this.yankLine(n); break;
      case 'p': this.put(false, n); break;
      case 'P': this.put(true, n); break;
      case 'u': this.undo(); break;
      case 'r': this.prefix = 'r'; break;
      case '~': this.toggleCase(n); break;
      case 'J': this.joinLines(n); break;
      case '>': this.shift(n, 1); break;
      case '<': this.shift(n, -1); break;

      /* ---- 可视 ---- */
      case 'v': this.visual = { row: this.row, col: this.col }; this.setMode('visual'); return;
      case 'V': this.visual = { row: this.row, col: 0 }; this.setMode('visualLine'); return;

      /* ---- 搜索 ---- */
      case '/': this.searchStart('/'); return;
      case '?': this.searchStart('?'); return;
      case 'n': this.searchNext(1); break;
      case 'N': this.searchNext(-1); break;
      case '*': this.searchWord(); break;
      case ':': this.cmdStart(':'); return;
      case 'Z': this.prefix = 'Z'; return;

      default: break;
    }
    this.count = 0;
    this.render();
  };

  /* r 前缀（替换单字符）在 feed 里单独处理 */
  Vim.prototype.feedReplace = function (ch) {
    this.prefix = '';
    if (this.col >= this.line(this.row).length) { this.render(); return; }
    this.snapshot();
    var s = this.line(this.row);
    this.lines[this.row] = s.slice(0, this.col) + ch + s.slice(this.col + 1);
    this.setDirty();
    this.render();
  };

  /* ------------------------------ 控制键（非字符） ------------------------------ */
  Vim.prototype.normalControl = function (k) {
    var n = this.count || 1;
    if (k === 'ArrowLeft') { this.moveTo(this.row, this.col - n); }
    else if (k === 'ArrowRight') { this.moveTo(this.row, this.col + n); }
    else if (k === 'ArrowUp') { this.moveTo(this.row - n, this.col); }
    else if (k === 'ArrowDown') { this.moveTo(this.row + n, this.col); }
    else if (k === 'Home') { this.col = 0; this.clamp(); }
    else if (k === 'End') { this.col = Math.max(0, this.line(this.row).length - 1); }
    else if (k === 'PageUp') { this.page(-1); }
    else if (k === 'PageDown') { this.page(1); }
    else if (k === 'Enter') { this.moveTo(this.row + 1, this.col); }
    else if (k === 'Delete') { this.deleteChars(1); }
    else if (k === 'Backspace') { this.moveTo(this.row, this.col - 1); }
    this.count = 0;
    this.render();
  };

  /* ------------------------------ 插入模式 ------------------------------ */
  Vim.prototype.insertControl = function (k) {
    if (k === 'Enter') { this.insertNewline(); return; }
    if (k === 'Backspace') { this.insertBackspace(); return; }
    if (k === 'Delete') { this.deleteChars(1); return; }
    if (k === 'Tab') { this.insertText('  '); return; }
    if (k === 'ArrowLeft') { this.moveTo(this.row, this.col - 1); return; }
    if (k === 'ArrowRight') { this.moveTo(this.row, this.col + 1); return; }
    if (k === 'ArrowUp') { this.moveTo(this.row - 1, this.col); return; }
    if (k === 'ArrowDown') { this.moveTo(this.row + 1, this.col); return; }
    if (k === 'Home') { this.col = 0; return; }
    if (k === 'End') { this.col = this.line(this.row).length; return; }
    if (k === 'PageUp') { this.page(-1); return; }
    if (k === 'PageDown') { this.page(1); return; }
    this.render();
  };

  Vim.prototype.insertText = function (s) {
    if (!s) return;
    if (!this.insSnapped) { this.snapshot(); this.insSnapped = true; }
    var line = this.line(this.row);
    this.lines[this.row] = line.slice(0, this.col) + s + line.slice(this.col);
    this.col += s.length;
    this.setDirty();
    if (s.indexOf('\n') >= 0) this.splitAtNewlines();
    this.render();
  };

  Vim.prototype.splitAtNewlines = function () {
    var line = this.line(this.row);
    if (line.indexOf('\n') < 0) return;
    var parts = line.split('\n');
    this.lines.splice.apply(this.lines, [this.row, 1].concat(parts));
    this.row = this.row + parts.length - 1;
    this.col = parts[parts.length - 1].length;
  };

  Vim.prototype.insertNewline = function () {
    if (!this.insSnapped) { this.snapshot(); this.insSnapped = true; }
    var line = this.line(this.row);
    var head = line.slice(0, this.col), tail = line.slice(this.col);
    this.lines[this.row] = head;
    this.lines.splice(this.row + 1, 0, tail);
    this.row++;
    this.col = 0;
    this.setDirty();
    this.render();
  };

  Vim.prototype.insertBackspace = function () {
    if (!this.insSnapped) { this.snapshot(); this.insSnapped = true; }
    if (this.col === 0) {
      if (this.row === 0) return;
      var prev = this.line(this.row - 1);
      var cur = this.line(this.row);
      this.lines[this.row - 1] = prev + cur;
      this.lines.splice(this.row, 1);
      this.row--;
      this.col = prev.length;
    } else {
      var s = this.line(this.row);
      this.lines[this.row] = s.slice(0, this.col - 1) + s.slice(this.col);
      this.col--;
    }
    this.setDirty();
    this.render();
  };

  /* ------------------------------ 可视模式 ------------------------------ */
  Vim.prototype.keyVisualChar = function (ch) {
    /* 与普通模式共用移动，但 y/d/c 作用于选区 */
    if (ch === 'y' || ch === 'd' || ch === 'c') {
      this.visualOperate(ch);
      return;
    }
    if (ch === 'o') { var t = this.visual; this.visual = { row: this.row, col: this.col }; this.moveTo(t.row, t.col); this.render(); return; }
    this.feed(ch);
  };

  /* ------------------------------ 操作符 ------------------------------ */
  Vim.prototype.opLine = function (op, n) {
    if (op === 'y') { this.yankLine(n); this.render(); return; }
    if (op === 'd') { this.deleteLines(this.row, n); this.render(); return; }
    if (op === 'c') {
      this.deleteLines(this.row, n, true);
      this.setMode('insert');
      return;
    }
  };

  Vim.prototype.opMotion = function (op, ch, n) {
    var start = { row: this.row, col: this.col };
    var linewise = false;
    var target = null;

    if (ch === 'j' || ch === 'k' || ch === 'G') linewise = true;

    /* 先算出目标位置 */
    var saveRow = this.row, saveCol = this.col;
    if (ch === 'w') this.wordForward(n);
    else if (ch === 'b') this.wordBackward(n);
    else if (ch === 'e') { this.wordEnd(n); }
    else if (ch === 'j') this.moveTo(saveRow + n, saveCol);
    else if (ch === 'k') this.moveTo(saveRow - n, saveCol);
    else if (ch === 'G') this.moveTo(n > 1 ? n - 1 : this.lines.length - 1, saveCol);
    else if (ch === '$') this.col = Math.max(0, this.line(saveRow).length - 1);
    else if (ch === '0') this.col = 0;
    else if (ch === 'h') this.moveTo(saveRow, saveCol - n);
    else if (ch === 'l') this.moveTo(saveRow, saveCol + n);
    else { this.render(); return; }

    target = { row: this.row, col: this.col };
    this.row = saveRow; this.col = saveCol;

    if (linewise) {
      var r1 = Math.min(start.row, target.row), r2 = Math.max(start.row, target.row);
      var cnt = r2 - r1 + 1;
      if (op === 'y') { this.yankLines(r1, cnt); }
      else if (op === 'd') { this.deleteLines(r1, cnt); }
      else {
        this.deleteLines(r1, cnt, true);
        this.setMode('insert');
        return;
      }
      this.render();
      return;
    }

    /* 字符区间（含目标字符） */
    var a = start, b = target;
    if (a.row > b.row || (a.row === b.row && a.col > b.col)) { var t2 = a; a = b; b = t2; }
    var endCol = (ch === 'e' || ch === '$') ? b.col + 1 : b.col;
    if (ch === 'w') endCol = b.col;

    var text = '';
    if (a.row === b.row) text = this.line(a.row).slice(a.col, endCol);
    else {
      var parts = [this.line(a.row).slice(a.col)];
      for (var i = a.row + 1; i < b.row; i++) parts.push(this.line(i));
      parts.push(this.line(b.row).slice(0, endCol));
      text = parts.join('\n');
    }

    if (op === 'y') {
      this.reg = text; this.regLine = false;
      this.msg = text.split('\n').length + ' 行已复制';
      this.render();
      return;
    }

    this.reg = text; this.regLine = false;
    this.snapshot();
    if (a.row === b.row) {
      var s = this.line(a.row);
      this.lines[a.row] = s.slice(0, a.col) + s.slice(endCol);
      this.row = a.row; this.col = Math.max(0, a.col - (this.mode === 'normal' ? 0 : 0));
    } else {
      var head = this.line(a.row).slice(0, a.col);
      var tail = this.line(b.row).slice(endCol);
      this.lines.splice(a.row, b.row - a.row + 1, head + tail);
      this.row = a.row; this.col = a.col;
    }
    this.clamp();
    this.setDirty();
    if (op === 'c') { this.setMode('insert'); return; }
    this.render();
  };

  Vim.prototype.visualOperate = function (op) {
    var a = this.visual, b = { row: this.row, col: this.col };
    if (!a) { this.setMode('normal'); return; }
    if (a.row > b.row || (a.row === b.row && a.col > b.col)) { var t = a; a = b; b = t; }

    var text = '';
    if (this.mode === 'visualLine') {
      var arr = this.lines.slice(a.row, b.row + 1);
      text = arr.join('\n');
      if (op === 'y') { this.reg = text; this.regLine = true; this.visual = null; this.setMode('normal'); return; }
      this.reg = text; this.regLine = true;
      this.snapshot();
      this.deleteLines(a.row, b.row - a.row + 1, op === 'c');
      this.visual = null;
      if (op === 'c') { this.setMode('insert'); return; }
      this.setMode('normal');
      return;
    }

    if (a.row === b.row) text = this.line(a.row).slice(a.col, b.col + 1);
    else {
      var parts = [this.line(a.row).slice(a.col)];
      for (var i = a.row + 1; i < b.row; i++) parts.push(this.line(i));
      parts.push(this.line(b.row).slice(0, b.col + 1));
      text = parts.join('\n');
    }

    if (op === 'y') {
      this.reg = text; this.regLine = false;
      this.visual = null; this.setMode('normal');
      this.msg = text.split('\n').length + ' 行已复制';
      this.render();
      return;
    }

    this.reg = text;
    this.snapshot();
    if (a.row === b.row) {
      var s = this.line(a.row);
      this.lines[a.row] = s.slice(0, a.col) + s.slice(b.col + 1);
      this.row = a.row; this.col = a.col;
    } else {
      var head = this.line(a.row).slice(0, a.col);
      var tail = this.line(b.row).slice(b.col + 1);
      this.lines.splice(a.row, b.row - a.row + 1, head + tail);
      this.row = a.row; this.col = a.col;
    }
    this.visual = null;
    this.clamp();
    this.setDirty();
    if (op === 'c') { this.setMode('insert'); return; }
    this.setMode('normal');
  };

  /* ------------------------------ 编辑原语 ------------------------------ */
  Vim.prototype.snapshot = function () {
    this.undoStack.push({ lines: this.lines.slice(), row: this.row, col: this.col });
    if (this.undoStack.length > 300) this.undoStack.shift();
    this.redoStack.length = 0;
  };

  Vim.prototype.undo = function () {
    if (!this.undoStack.length) { this.msg = '已经在最早的修改之前'; this.render(); return; }
    this.redoStack.push({ lines: this.lines.slice(), row: this.row, col: this.col });
    var s = this.undoStack.pop();
    this.lines = s.lines; this.row = s.row; this.col = s.col;
    this.dirty = true;
    this.insSnapped = false;
    this.msg = '已撤销';
    this.clamp(); this.render();
  };

  Vim.prototype.redo = function () {
    if (!this.redoStack.length) { this.msg = '没有可重做的修改'; this.render(); return; }
    this.undoStack.push({ lines: this.lines.slice(), row: this.row, col: this.col });
    var s = this.redoStack.pop();
    this.lines = s.lines; this.row = s.row; this.col = s.col;
    this.dirty = true;
    this.msg = '已重做';
    this.clamp(); this.render();
  };

  Vim.prototype.deleteChars = function (n) {
    var s = this.line(this.row);
    if (!s.length || this.col >= s.length) return;
    this.snapshot();
    var end = Math.min(s.length, this.col + n);
    this.reg = s.slice(this.col, end);
    this.regLine = false;
    this.lines[this.row] = s.slice(0, this.col) + s.slice(end);
    this.clamp();
    this.setDirty();
    this.render();
  };

  Vim.prototype.deleteBefore = function (n) {
    if (this.col === 0) return;
    var s = this.line(this.row);
    this.snapshot();
    var start = Math.max(0, this.col - n);
    this.reg = s.slice(start, this.col);
    this.regLine = false;
    this.lines[this.row] = s.slice(0, start) + s.slice(this.col);
    this.col = start;
    this.setDirty();
    this.render();
  };

  Vim.prototype.deleteToEol = function () {
    var s = this.line(this.row);
    if (this.col >= s.length) return;
    this.snapshot();
    this.reg = s.slice(this.col);
    this.lines[this.row] = s.slice(0, this.col);
    this.regLine = false;
    this.clamp();
    this.setDirty();
    this.render();
  };

  Vim.prototype.changeToEol = function () {
    this.deleteToEol();
    this.setMode('insert');
  };

  Vim.prototype.changeLine = function () {
    this.snapshot();
    this.lines[this.row] = '';
    this.col = 0;
    this.setDirty();
    this.setMode('insert');
  };

  Vim.prototype.yankLine = function (n) { this.yankLines(this.row, n); };

  Vim.prototype.yankLines = function (row, n) {
    var end = Math.min(this.lines.length, row + n);
    this.reg = this.lines.slice(row, end).join('\n');
    this.regLine = true;
    this.msg = (end - row) + ' 行已复制';
  };

  Vim.prototype.deleteLines = function (row, n, keepEmpty) {
    this.snapshot();
    var end = Math.min(this.lines.length, row + n);
    this.reg = this.lines.slice(row, end).join('\n');
    this.regLine = true;
    var removed = end - row;
    if (keepEmpty) {
      this.lines.splice(row, removed, '');
      this.row = row; this.col = 0;
    } else {
      this.lines.splice(row, removed);
      if (!this.lines.length) this.lines = [''];
      this.row = Math.min(row, this.lines.length - 1);
      this.col = 0;
    }
    this.clamp();
    this.setDirty();
  };

  Vim.prototype.put = function (before, n) {
    if (!this.reg) { this.msg = '寄存器为空'; this.render(); return; }
    this.snapshot();
    var times = n || 1;
    if (this.regLine) {
      var arr = this.reg.split('\n');
      var at = before ? this.row : this.row + 1;
      var block = [];
      for (var t = 0; t < times; t++) block = block.concat(arr);
      this.lines.splice.apply(this.lines, [at, 0].concat(block));
      this.row = at;
      this.col = 0;
    } else {
      var line = this.line(this.row);
      var at2 = before ? this.col : Math.min(line.length, this.col + 1);
      var txt = '';
      for (var k = 0; k < times; k++) txt += this.reg;
      this.lines[this.row] = line.slice(0, at2) + txt + line.slice(at2);
      this.col = at2 + txt.length - 1;
    }
    this.clamp();
    this.setDirty();
    this.render();
  };

  Vim.prototype.toggleCase = function (n) {
    var s = this.line(this.row);
    if (!s.length) return;
    this.snapshot();
    var out = '', end = Math.min(s.length, this.col + n);
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      if (i >= this.col && i < end) {
        ch = ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase();
      }
      out += ch;
    }
    this.lines[this.row] = out;
    this.col = Math.min(this.col + n, Math.max(0, out.length - 1));
    this.setDirty();
    this.render();
  };

  Vim.prototype.joinLines = function (n) {
    n = Math.max(2, n);
    if (this.row + 1 >= this.lines.length) return;
    this.snapshot();
    var parts = this.lines.slice(this.row, this.row + n);
    var joined = parts.join(' ').replace(/\s+$/, '');
    this.lines.splice(this.row, parts.length, joined);
    this.col = parts[0].length;
    this.setDirty();
    this.render();
  };

  Vim.prototype.shift = function (n, dir) {
    this.snapshot();
    for (var i = 0; i < n && this.row + i < this.lines.length; i++) {
      var s = this.lines[this.row + i];
      if (dir > 0) s = '  ' + s;
      else s = s.replace(/^ {1,2}/, '');
      this.lines[this.row + i] = s;
    }
    this.setDirty();
    this.render();
  };

  Vim.prototype.openLineBelow = function () {
    this.snapshot();
    this.lines.splice(this.row + 1, 0, '');
    this.row++;
    this.col = 0;
    this.setDirty();
    this.setMode('insert');
  };

  Vim.prototype.openLineAbove = function () {
    this.snapshot();
    this.lines.splice(this.row, 0, '');
    this.col = 0;
    this.setDirty();
    this.setMode('insert');
  };

  Vim.prototype.firstNonBlank = function (row) {
    var s = this.line(row), m = s.match(/[^ \t]/);
    return m ? m.index : 0;
  };

  /* ------------------------------ 词移动 ------------------------------ */
  Vim.prototype.wordForward = function (n) {
    for (var k = 0; k < n; k++) {
      var s = this.line(this.row), i = this.col;
      if (i < s.length) {
        var c0 = clsOf(s.charAt(i));
        while (i < s.length && clsOf(s.charAt(i)) === c0) i++;
      }
      while (i < s.length && clsOf(s.charAt(i)) === 0) i++;
      if (i >= s.length) {
        if (this.row < this.lines.length - 1) { this.row++; this.col = 0; }
        else { this.col = Math.max(0, s.length - 1); }
      } else { this.col = i; }
    }
    this.clamp();
  };

  Vim.prototype.wordBackward = function (n) {
    for (var k = 0; k < n; k++) {
      var s = this.line(this.row), i = this.col;
      if (i === 0) {
        if (this.row > 0) { this.row--; this.col = Math.max(0, this.line(this.row).length - 1); }
        continue;
      }
      i--;
      while (i > 0 && clsOf(s.charAt(i)) === 0) i--;
      var c0 = clsOf(s.charAt(i));
      while (i > 0 && clsOf(s.charAt(i - 1)) === c0) i--;
      this.col = i;
    }
    this.clamp();
  };

  Vim.prototype.wordEnd = function (n) {
    for (var k = 0; k < n; k++) {
      var s = this.line(this.row), i = this.col;
      if (i < s.length - 1) i++;
      while (i < s.length && clsOf(s.charAt(i)) === 0) i++;
      var c0 = clsOf(s.charAt(i));
      while (i < s.length - 1 && clsOf(s.charAt(i + 1)) === c0) i++;
      if (i >= s.length) { this.col = Math.max(0, s.length - 1); }
      else this.col = i;
    }
    this.clamp();
  };

  /* ------------------------------ 搜索 ------------------------------ */
  Vim.prototype.searchStart = function (prefix) {
    this.cmdPrefix = prefix;
    this.cmd = '';
    this.setMode('cmdline');
    this.render();
  };

  Vim.prototype.searchNext = function (dir) {
    if (!this.search) { this.msg = '无先前搜索模式'; this.render(); return; }
    var found = this.findFrom(this.row, this.col + (dir > 0 ? 1 : -1), this.search, dir);
    if (found) { this.moveTo(found.row, found.col); }
    else { this.msgErr = true; this.msg = '找不到模式: ' + this.search; }
    this.render();
  };

  Vim.prototype.searchWord = function () {
    var s = this.line(this.row);
    var i = this.col, j = i;
    while (j < s.length && clsOf(s.charAt(j)) === 1) j++;
    while (i > 0 && clsOf(s.charAt(i - 1)) === 1) i--;
    var w = s.slice(i, j);
    if (!w) return;
    this.search = w;
    this.searchNext(1);
  };

  Vim.prototype.findFrom = function (row, col, q, dir) {
    var i, line, at;
    if (dir > 0) {
      for (i = row; i < this.lines.length; i++) {
        line = this.line(i);
        at = line.indexOf(q, i === row ? Math.max(0, col) : 0);
        if (at >= 0) return { row: i, col: at };
      }
    } else {
      for (i = row; i >= 0; i--) {
        line = this.line(i);
        at = line.lastIndexOf(q, i === row ? Math.min(line.length - 1, col) : line.length - 1);
        if (at >= 0) return { row: i, col: at };
      }
    }
    return null;
  };

  /* ------------------------------ 命令行 ------------------------------ */
  Vim.prototype.cmdStart = function (prefix) {
    this.cmdPrefix = prefix;
    this.cmd = '';
    this.setMode('cmdline');
    this.render();
  };

  Vim.prototype.cmdControl = function (k) {
    if (k === 'Enter') { this.runCommand(); return; }
    if (k === 'Backspace') {
      if (!this.cmd.length) { this.setMode('normal'); return; }
      this.cmd = this.cmd.slice(0, -1);
      this.render();
      return;
    }
    if (k === 'Escape') { this.cmd = ''; this.setMode('normal'); return; }
    this.render();
  };

  Vim.prototype.runCommand = function () {
    var raw = this.cmd, prefix = this.cmdPrefix;
    this.cmd = '';

    if (prefix === '/' || prefix === '?') {
      if (!raw) { this.setMode('normal'); return; }
      this.search = raw;
      this.setMode('normal');
      this.searchNext(1);
      return;
    }

    this.setMode('normal');
    var cmd = raw.trim();

    /* :{n} 跳行 */
    if (/^\d+$/.test(cmd)) { this.moveTo(Number(cmd) - 1, 0); this.render(); return; }

    if (cmd === 'w') { this.write(); return; }
    if (cmd === 'q') { this.quit(false); return; }
    if (cmd === 'q!') { this.quit(true); return; }
    if (cmd === 'wq' || cmd === 'x') { this.writeQuit(); return; }
    if (cmd === 'w!') { this.write(); return; }

    var mW = cmd.match(/^w\s+(.+)$/);
    if (mW) { this.path = FS.normalize(mW[1], this.cwd); this.name = FS.basename(this.path); this.isNew = false; this.write(); return; }

    if (cmd === 'e' || cmd === 'e!') { if (this.path) { this.open(this.path); this.msg = '"' + this.name + '" ' + this.lines.length + 'L'; this.render(); } return; }
    var mE = cmd.match(/^e\s+(.+)$/);
    if (mE) { this.open(mE[1]); this.msg = '"' + this.name + '"'; this.render(); return; }

    if (cmd === 'set nu' || cmd === 'set number') { this.showNu = true; this.render(); return; }
    if (cmd === 'set nonu' || cmd === 'set nonumber') { this.showNu = false; this.render(); return; }
    if (cmd === 'noh' || cmd === 'nohl' || cmd === 'nohlsearch') { this.search = ''; this.render(); return; }

    var mS = cmd.match(/^%?s\/([^/]*)\/([^/]*)\/(g?)$/);
    if (mS) { this.substitute(mS[1], mS[2], !!mS[3]); return; }

    this.msgErr = true;
    this.msg = 'E492: 不是编辑器的命令: ' + cmd;
    this.render();
  };

  Vim.prototype.substitute = function (from, to, all) {
    if (!from) return;
    this.snapshot();
    var count = 0;
    for (var i = 0; i < this.lines.length; i++) {
      var line = this.lines[i];
      if (line.indexOf(from) < 0) continue;
      if (all) {
        var parts = line.split(from);
        count += parts.length - 1;
        this.lines[i] = parts.join(to);
      } else {
        var at = line.indexOf(from);
        this.lines[i] = line.slice(0, at) + to + line.slice(at + from.length);
        count++;
      }
    }
    this.setDirty();
    this.msg = count ? count + ' 处替换' : '找不到模式: ' + from;
    this.msgErr = !count;
    this.render();
  };

  /* ------------------------------ 写盘 / 退出 ------------------------------ */
  Vim.prototype.write = function () {
    if (!this.path) {
      this.msgErr = true;
      this.msg = 'E32: 没有文件名（用 :w 文件名 保存）';
      this.render();
      return;
    }
    try {
      var dir = FS.dirname(this.path);
      if (!FS.exists(dir)) FS.mkdir(dir);
      FS.write(this.path, this.text());
      this.dirty = false;
      this.isNew = false;
      if (this.win && this.win.setTitle) this.win.setTitle(this.name);
      this.msg = '"' + FS.shortPath(this.path) + '" ' + this.lines.length + 'L, ' + this.text().length + 'B 已写入';
      this.msgErr = false;
    } catch (e) {
      this.msgErr = true;
      this.msg = 'E212: 无法打开文件写入 — ' + e.message;
    }
    this.render();
  };

  Vim.prototype.writeQuit = function () {
    if (!this.path) {
      this.msgErr = true;
      this.msg = 'E32: 没有文件名';
      this.render();
      return;
    }
    this.write();
    if (this.dirty) return;    /* 写入失败，不退出，避免丢内容 */
    this.quit(true);
  };

  Vim.prototype.quit = function (force) {
    if (this.dirty && !force) {
      this.msgErr = true;
      this.msg = 'E37: 有未保存的修改（加 ! 强制执行 :q!）';
      this.render();
      return;
    }
    var name = this.name, lines = this.lines.length;
    this.unmount();
    this.onExit({ name: name, lines: lines, path: this.path });
  };

  /* ------------------------------ 可视模式按键（覆盖 feed） ------------------------------ */
  var feedNormal = Vim.prototype.feed;

  Vim.prototype.feed = function (ch) {
    if (this.mode === 'visual' || this.mode === 'visualLine') {
      return this.visualFeed(ch);
    }
    if (this.prefix === 'r') { return this.feedReplace(ch); }
    return feedNormal.call(this, ch);
  };

  Vim.prototype.visualFeed = function (ch) {
    if (ch === 'y' || ch === 'd' || ch === 'c' || ch === 'x') {
      return this.visualOperate(ch === 'x' ? 'd' : ch);
    }
    if (ch === 'o') {
      var t = this.visual;
      this.visual = { row: this.row, col: this.col };
      this.moveTo(t.row, t.col);
      this.render();
      return;
    }
    if (this.prefix) {
      var p = this.prefix; this.prefix = '';
      if (p === 'g' && ch === 'g') { this.moveTo(this.count ? this.count - 1 : 0, 0); this.count = 0; return; }
      return;
    }
    if (/^\d$/.test(ch)) {
      if (ch === '0' && !this.count) { this.col = 0; this.render(); return; }
      this.count = this.count * 10 + Number(ch);
      this.render();
      return;
    }
    var n = this.count || 1;
    switch (ch) {
      case 'h': this.moveTo(this.row, this.col - n); break;
      case 'l': this.moveTo(this.row, this.col + n); break;
      case 'j': this.moveTo(this.row + n, this.col); break;
      case 'k': this.moveTo(this.row - n, this.col); break;
      case '0': this.col = 0; this.clamp(); break;
      case '$': this.col = Math.max(0, this.line(this.row).length - 1); break;
      case 'w': this.wordForward(n); break;
      case 'b': this.wordBackward(n); break;
      case 'e': this.wordEnd(n); break;
      case 'G': this.moveTo(this.lines.length - 1, this.col); break;
      case 'g': this.prefix = 'g'; break;
      default: break;
    }
    this.count = 0;
    this.render();
  };

  /* ------------------------------ 对外接口 ------------------------------ */
  L.Vim = {
    open: function (host, opts) {
      var v = new Vim(host, opts);
      v.mount(opts && opts.win);
      return v;
    },
    createApp: function (win, opts) {
      opts = opts || {};
      var host = document.createElement('div');
      host.className = 'vim-host';
      var v = new Vim(host, opts);
      v.mount(win);
      if (win && win.setTitle) win.setTitle(v.name);
      var app = { el: host, title: v.name, destroy: function () { v.unmount(); } };
      return app;
    }
  };

  /* 供终端调用 */
  global.Lumen.Vim.Vim = Vim;
})(window);
