/* ==========================================================================
   LumenOS · VS Code
   高保真复刻 VS Code 的界面与操作：活动栏、资源管理器、多标签编辑、
   语法高亮、minimap、命令面板、集成终端、状态栏。编辑的是 L.FS 里的真文件。
   ========================================================================== */
(function (global) {
  'use strict';

  var L = global.Lumen;
  var FS = L.FS;
  var apps = L.apps;
  var esc = L.ui.esc, h = L.ui.h, ic = L.ui.ic;

  /* VS Code 的官方图标字体 codicon（MIT），本地托管，离线也能显示 */
  function ci(name, style) {
    return '<i class="codicon codicon-' + name + '"' + (style ? ' style="' + style + '"' : '') + '></i>';
  }
  var FILE_ICONS = {
    js: 'file-code', ts: 'file-code', json: 'file-code', html: 'file-code', htm: 'file-code',
    css: 'file-code', scss: 'file-code', md: 'markdown', markdown: 'markdown',
    txt: 'file-text', log: 'file-text', conf: 'settings-gear', ini: 'settings-gear',
    svg: 'file-media', png: 'file-media', jpg: 'file-media', zip: 'file-zip',
    py: 'file-code', sh: 'terminal', yml: 'file-code', yaml: 'file-code', c: 'file-code', cpp: 'file-code'
  };
  var FILE_COLORS = {
    js: '#e5c07b', ts: '#519aba', json: '#cbcb41', html: '#e37933', css: '#519aba',
    md: '#519aba', py: '#3572a5', sh: '#89e051', svg: '#a074c4', png: '#a074c4',
    yml: '#cbcb41', yaml: '#cbcb41', c: '#519aba', cpp: '#519aba'
  };
  function fi(name) {
    var e = (name.split('.').pop() || '').toLowerCase();
    var col = FILE_COLORS[e];
    return ci(FILE_ICONS[e] || (name.charAt(0) === '.' ? 'file' : 'file'), col ? 'color:' + col : '');
  }
  function folderIcon(open) { return ci(open ? 'folder-opened' : 'folder', 'color:#dcb67a'); }
  /* VS Code 官方标志轮廓（simple-icons，CC0）。
     之前手写的 path 是拼凑的，渲染出来像一个歪三角箭头，这里换成准确图形。 */
  var VSC_PATH = 'M23.15 2.587L18.21.21a1.494 1.494 0 0 0-1.705.29l-9.46 8.63-4.12-3.128a.999.999 0 0 0-1.276.057L.327 7.261A1 1 0 0 0 .326 8.74L3.899 12 .326 15.26a1 1 0 0 0 .001 1.479L1.65 17.94a.999.999 0 0 0 1.276.057l4.12-3.128 9.46 8.63a1.492 1.492 0 0 0 1.704.29l4.942-2.377A1.5 1.5 0 0 0 24 20.06V3.939a1.5 1.5 0 0 0-.85-1.352zm-5.146 14.861L10.826 12l7.178-5.448v10.896z';
  var logoSeq = 0;
  function vscLogo(size, mono) {
    var id = 'vsc-grad-' + (++logoSeq);
    var defs = mono ? '' :
      '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="#1F9CF0"/><stop offset=".5" stop-color="#007ACC"/>' +
      '<stop offset="1" stop-color="#0065A8"/></linearGradient></defs>';
    var fill = mono ? '#ffffff' : 'url(#' + id + ')';
    return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" aria-hidden="true">' +
      defs + '<path fill="' + fill + '" d="' + VSC_PATH + '"/></svg>';
  }
  var VSCODE_LOGO = vscLogo(17, false);

  /* ------------------------------ 语法高亮 ------------------------------ */
  var KEYWORDS = /^(function|const|let|var|return|if|else|for|while|do|class|extends|new|import|export|from|default|async|await|try|catch|finally|throw|typeof|instanceof|this|super|null|true|false|undefined|void|delete|in|of|switch|case|break|continue|yield|static|get|set|public|private|def|print|lambda|pass|and|or|not|None|True|False|self|elif|with|as|raise|except|global|nonlocal|echo|fi|then|elif|local|declare)$/;
  var TYPES = /^(string|number|boolean|any|Promise|Array|Object|Map|Set|Date|RegExp|Error|int|float|str|bool|list|dict|void|char|double)$/;

  function tokenizeJS(src) {
    var re = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\b(0x[\da-fA-F]+|\d+(?:\.\d+)?(?:e[+-]?\d+)?)\b|([A-Za-z_$][\w$]*)/g;
    var out = '', last = 0, m;
    while ((m = re.exec(src)) !== null) {
      out += esc(src.slice(last, m.index));
      var t = m[0];
      if (m[1]) out += '<span class="tk-cm">' + esc(t) + '</span>';
      else if (m[2]) out += '<span class="tk-st">' + esc(t) + '</span>';
      else if (m[3]) out += '<span class="tk-nm">' + esc(t) + '</span>';
      else {
        var after = src.slice(re.lastIndex);
        if (KEYWORDS.test(t)) out += '<span class="tk-kw">' + esc(t) + '</span>';
        else if (TYPES.test(t)) out += '<span class="tk-ty">' + esc(t) + '</span>';
        else if (/^\s*\(/.test(after)) out += '<span class="tk-fn">' + esc(t) + '</span>';
        else out += esc(t);
      }
      last = re.lastIndex;
    }
    return out + esc(src.slice(last));
  }

  function tokenizeHTML(src) {
    var re = /(<!--[\s\S]*?-->)|(<\/?[A-Za-z][\w:-]*|\/?>)|([A-Za-z_:][\w:.-]*)(?==)|("(?:[^"]*)"|'(?:[^']*)')/g;
    var out = '', last = 0, m;
    while ((m = re.exec(src)) !== null) {
      out += esc(src.slice(last, m.index));
      if (m[1]) out += '<span class="tk-cm">' + esc(m[0]) + '</span>';
      else if (m[2]) out += '<span class="tk-kw">' + esc(m[0]) + '</span>';
      else if (m[3]) out += '<span class="tk-at">' + esc(m[0]) + '</span>';
      else out += '<span class="tk-st">' + esc(m[0]) + '</span>';
      last = re.lastIndex;
    }
    return out + esc(src.slice(last));
  }

  function tokenizeCSS(src) {
    var re = /(\/\*[\s\S]*?\*\/)|("(?:[^"]*)"|'(?:[^']*)')|(#[0-9a-fA-F]{3,8}\b|\b\d+(?:\.\d+)?(?:px|em|rem|%|vh|vw|s|ms)?\b)|([A-Za-z-]+)(?=\s*:)|([.#][A-Za-z_][\w-]*)/g;
    var out = '', last = 0, m;
    while ((m = re.exec(src)) !== null) {
      out += esc(src.slice(last, m.index));
      if (m[1]) out += '<span class="tk-cm">' + esc(m[0]) + '</span>';
      else if (m[2]) out += '<span class="tk-st">' + esc(m[0]) + '</span>';
      else if (m[3]) out += '<span class="tk-nm">' + esc(m[0]) + '</span>';
      else if (m[4]) out += '<span class="tk-at">' + esc(m[0]) + '</span>';
      else out += '<span class="tk-kw">' + esc(m[0]) + '</span>';
      last = re.lastIndex;
    }
    return out + esc(src.slice(last));
  }

  function tokenizeMD(src) {
    var out = '', lines = src.split('\n');
    for (var i = 0; i < lines.length; i++) {
      var s = lines[i], t;
      if (/^#{1,6}\s/.test(s)) t = '<span class="tk-kw">' + esc(s) + '</span>';
      else if (/^\s*[-*+]\s|^\s*\d+\.\s/.test(s)) t = '<span class="tk-at">' + esc(s) + '</span>';
      else if (/^\s*>/.test(s)) t = '<span class="tk-cm">' + esc(s) + '</span>';
      else if (/^\s*```/.test(s)) t = '<span class="tk-st">' + esc(s) + '</span>';
      else t = esc(s).replace(/(\*\*[^*]+\*\*|`[^`]+`)/g, '<span class="tk-st">$1</span>');
      out += t + (i === lines.length - 1 ? '' : '\n');
    }
    return out;
  }

  function tokenizeJSON(src) {
    var re = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?)/g;
    var out = '', last = 0, m;
    while ((m = re.exec(src)) !== null) {
      out += esc(src.slice(last, m.index));
      if (m[1]) out += '<span class="tk-' + (m[2] ? 'at' : 'st') + '">' + esc(m[1]) + '</span>' + (m[2] ? esc(m[2]) : '');
      else if (m[3]) out += '<span class="tk-kw">' + esc(m[0]) + '</span>';
      else out += '<span class="tk-nm">' + esc(m[0]) + '</span>';
      last = re.lastIndex;
    }
    return out + esc(src.slice(last));
  }

  var LANG = {
    js: { name: 'JavaScript', fn: tokenizeJS },
    javascript: { name: 'JavaScript', fn: tokenizeJS },
    ts: { name: 'TypeScript', fn: tokenizeJS },
    json: { name: 'JSON', fn: tokenizeJSON },
    html: { name: 'HTML', fn: tokenizeHTML },
    htm: { name: 'HTML', fn: tokenizeHTML },
    svg: { name: 'XML', fn: tokenizeHTML },
    xml: { name: 'XML', fn: tokenizeHTML },
    css: { name: 'CSS', fn: tokenizeCSS },
    scss: { name: 'SCSS', fn: tokenizeCSS },
    md: { name: 'Markdown', fn: tokenizeMD },
    markdown: { name: 'Markdown', fn: tokenizeMD },
    py: { name: 'Python', fn: tokenizeJS },
    c: { name: 'C', fn: tokenizeJS },
    h: { name: 'C', fn: tokenizeJS },
    cpp: { name: 'C++', fn: tokenizeJS },
    hpp: { name: 'C++', fn: tokenizeJS },
    cc: { name: 'C++', fn: tokenizeJS },
    rs: { name: 'Rust', fn: tokenizeJS },
    go: { name: 'Go', fn: tokenizeJS },
    java: { name: 'Java', fn: tokenizeJS },
    php: { name: 'PHP', fn: tokenizeJS },
    lua: { name: 'Lua', fn: tokenizeJS },
    rb: { name: 'Ruby', fn: tokenizeJS },
    sh: { name: 'Shell Script', fn: tokenizeJS },
    bashrc: { name: 'Shell Script', fn: tokenizeJS },
    profile: { name: 'Shell Script', fn: tokenizeJS },
    conf: { name: 'Properties', fn: tokenizeJS },
    txt: { name: 'Plain Text', fn: esc },
    log: { name: 'Plain Text', fn: esc }
  };

  function langOf(name) {
    var ext = (name.split('.').pop() || '').toLowerCase();
    return LANG[ext] || { name: 'Plain Text', fn: esc };
  }

  /* ------------------------------ 菜单定义 ------------------------------ */
  var MENUS = {
    '文件': ['新建文本文件', '打开文件…', '保存', '全部保存', '关闭编辑器', '---', '退出'],
    '编辑': ['撤销', '重做', '---', '剪切', '复制', '粘贴', '---', '查找', '替换'],
    '选择': ['全选', '展开选定内容', '---', '复制行', '删除行'],
    '查看': ['命令面板…', '---', '切换终端', '切换侧边栏', '切换资源管理器', '---', '切换主题'],
    '转到': ['转到文件…', '转到行…', '---', '下一个编辑器', '上一个编辑器'],
    '运行': ['运行当前文件', '---', '启动调试', '在不调试的情况下运行'],
    '终端': ['新建终端', '---', '切换终端'],
    '帮助': ['关于', '文档']
  };

  var COMMANDS = [
    { label: '文件: 新建文本文件', key: '', act: 'new' },
    { label: '文件: 保存', key: 'Ctrl+S', act: 'save' },
    { label: '文件: 全部保存', key: '', act: 'saveAll' },
    { label: '文件: 打开文件…', key: 'Ctrl+O', act: 'open' },
    { label: '转到文件…', key: 'Ctrl+P', act: 'quick' },
    { label: '查看: 切换终端', key: 'Ctrl+`', act: 'terminal' },
    { label: '查看: 切换侧边栏', key: 'Ctrl+B', act: 'sidebar' },
    { label: '查看: 切换主题', key: '', act: 'theme' },
    { label: '编辑器: 关闭当前标签', key: 'Ctrl+W', act: 'close' },
    { label: '终端: 新建终端', key: '', act: 'terminal' },
    { label: '首选项: 切换光标平滑动画', key: '', act: 'caret' },
    { label: '运行: 运行当前文件', key: 'Ctrl+F5', act: 'run' },
    { label: '扩展: 浏览扩展市场', key: 'Ctrl+Shift+X', act: 'ext' },
    { label: '扩展: 已安装扩展', key: '', act: 'extInstalled' },
    { label: '帮助: 关于 Visual Studio Code', key: '', act: 'about' }
  ];

  /* ------------------------------ 应用 ------------------------------ */
  function createVSCode(win, opts) {
    opts = opts || {};
    var tabs = [];            /* { path, name, text, saved, lang } */
    var active = -1;
    var view = 'explorer';
    var expanded = {};
    var panelOpen = false;
    var sidebarOpen = true;
    var paletteMode = null;
    var termLines = [];
    var termCwd = FS.HOME;
    var monacoApi = null;      /* 真的 Monaco Editor 实例（MIT） */
    var editor = null;
    var monacoReady = false;
    var themeObserver = null;

    var MLANG = { js: 'javascript', javascript: 'javascript', ts: 'typescript', json: 'json',
      html: 'html', htm: 'html', svg: 'xml', xml: 'xml', css: 'css', scss: 'scss',
      md: 'markdown', markdown: 'markdown', py: 'python', sh: 'shell',
      bashrc: 'shell', profile: 'shell', conf: 'ini', ini: 'ini', yaml: 'yaml', yml: 'yaml',
      c: 'c', h: 'c', cpp: 'cpp', hpp: 'cpp', cc: 'cpp', rs: 'rust', go: 'go', java: 'java',
      php: 'php', lua: 'lua', rb: 'ruby', txt: 'plaintext', log: 'plaintext' };
    function monacoLang(name) {
      return MLANG[(name.split('.').pop() || '').toLowerCase()] || 'plaintext';
    }

    var menuHtml = Object.keys(MENUS).map(function (m) {
      return '<button class="vsc-menu-item" data-menu="' + m + '">' + m + '</button>';
    }).join('');

    var root = h(
      '<div class="vsc">' +
        '<div class="vsc-title">' +
          '<div class="vsc-title-left"><span class="vsc-logo">' + VSCODE_LOGO + '</span>' +
            '<div class="vsc-menu">' + menuHtml + '</div></div>' +
          '<button class="vsc-cmdcenter" data-act="palette">' + ci('search') + '<span>LumenOS</span><kbd>Ctrl+Shift+P</kbd></button>' +
          '<div class="vsc-title-right"><span class="vsc-layout">' + ci('layout') + '</span></div>' +
        '</div>' +
        '<div class="vsc-body">' +
          '<div class="vsc-activity">' +
            '<button class="vsc-act active" data-view="explorer" title="资源管理器">' + ci('files') + '</button>' +
            '<button class="vsc-act" data-view="search" title="搜索">' + ci('search') + '</button>' +
            '<button class="vsc-act" data-view="scm" title="源代码管理">' + ci('source-control') + '</button>' +
            '<button class="vsc-act" data-view="run" title="运行和调试">' + ci('debug-alt') + '</button>' +
            '<button class="vsc-act" data-view="ext" title="扩展">' + ci('extensions') + '</button>' +
            '<span class="vsc-act-sp"></span>' +
            '<button class="vsc-act" data-view="account" title="帐户">' + ci('account') + '</button>' +
            '<button class="vsc-act" data-act="theme" title="管理">' + ci('settings-gear') + '</button>' +
          '</div>' +
          '<div class="vsc-sidebar">' +
            '<div class="vsc-side-head"><b class="vsc-side-title">资源管理器</b><span class="vsc-side-more">' + ci('ellipsis') + '</span></div>' +
            '<div class="vsc-side-body"></div>' +
            '<div class="vsc-sash"></div>' +
          '</div>' +
          '<div class="vsc-main">' +
            '<div class="vsc-tabs"><div class="vsc-tabs-list"></div><span class="vsc-tabs-sp"></span>' +
              '<button class="vsc-tab-btn vsc-run-btn" data-act="run" title="运行当前文件 (Ctrl+F5)">' + ci('play') + '</button>' +
              '<button class="vsc-tab-btn" data-act="split" title="拆分编辑器">' + ci('split-horizontal') + '</button>' +
              '<button class="vsc-tab-btn" data-act="palette" title="更多操作">' + ci('ellipsis') + '</button></div>' +
            '<div class="vsc-breadcrumbs"></div>' +
            '<div class="vsc-editor-wrap">' +
              '<div class="vsc-gutter"><div class="vsc-gutter-inner"></div></div>' +
              '<div class="vsc-code">' +
                '<pre class="vsc-highlight"></pre>' +
                '<textarea class="vsc-input" spellcheck="false" wrap="off" autocomplete="off" autocapitalize="off"></textarea>' +
                '<div class="vsc-soft-caret hidden"></div>' +
                '<div class="vsc-monaco hidden"></div>' +
                '<div class="vsc-welcome hidden"></div>' +
              '</div>' +
              '<div class="vsc-minimap"><div class="vsc-minimap-inner"></div></div>' +
              '<div class="vsc-ext hidden"></div>' +
            '</div>' +
            '<div class="vsc-panel hidden">' +
              '<div class="vsc-sash-h"></div>' +
              '<div class="vsc-panel-tabs">' +
                '<button class="vsc-pt" data-pt="problems">问题 <i>0</i></button>' +
                '<button class="vsc-pt" data-pt="output">输出</button>' +
                '<button class="vsc-pt" data-pt="debug">调试控制台</button>' +
                '<button class="vsc-pt active" data-pt="terminal">终端</button>' +
                '<span class="vsc-pt-sp"></span>' +
                '<button class="vsc-pt-x" data-act="terminal">' + ci('close') + '</button>' +
              '</div>' +
              '<div class="vsc-panel-body"><div class="vsc-term-out"></div>' +
                '<div class="vsc-term-line"><b class="vsc-term-prompt"></b><input class="vsc-term-in" spellcheck="false"></div></div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="vsc-statusbar">' +
          '<div class="vsc-sb-left">' +
            '<span class="vsc-sb-item vsc-sb-branch">' + ci('source-control') + ' main*</span>' +
            '<span class="vsc-sb-item">' + ci('error') + ' 0  ' + ci('warning') + ' 0</span>' +
            '<span class="vsc-sb-item" data-act="terminal">' + ci('terminal') + ' 终端</span>' +
          '</div>' +
          '<div class="vsc-sb-right">' +
            '<span class="vsc-sb-item vsc-sb-pos">Ln 1, Col 1</span>' +
            '<span class="vsc-sb-item vsc-sb-indent">空格: 4</span>' +
            '<span class="vsc-sb-item">UTF-8</span>' +
            '<span class="vsc-sb-item">LF</span>' +
            '<span class="vsc-sb-item vsc-sb-caret" data-act="caret" title="点击切换光标平滑动画">' + ci('edit') + ' 平滑光标</span>' +
            '<span class="vsc-sb-item vsc-sb-lang">{ } Plain Text</span>' +
            '<span class="vsc-sb-item">' + ci('bell') + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="vsc-menu-pop hidden"></div>' +
        '<div class="vsc-palette hidden"><div class="vsc-palette-in">' +
          '<span class="vsc-pal-prefix">&gt;</span>' +
          '<input class="vsc-palette-in-input" spellcheck="false" placeholder="键入命令或文件名">' +
          '<div class="vsc-palette-list"></div></div></div>' +
      '</div>');

    var sideBody = root.querySelector('.vsc-side-body');
    var sideTitle = root.querySelector('.vsc-side-title');
    var tabsEl = root.querySelector('.vsc-tabs-list');
    var crumbs = root.querySelector('.vsc-breadcrumbs');
    var gutter = root.querySelector('.vsc-gutter-inner');
    var hl = root.querySelector('.vsc-highlight');
    var input = root.querySelector('.vsc-input');
    var softCaret = root.querySelector('.vsc-soft-caret');
    var welcome = root.querySelector('.vsc-welcome');
    var monacoEl = root.querySelector('.vsc-monaco');
    var extLayer = root.querySelector('.vsc-ext');
    var minimap = root.querySelector('.vsc-minimap-inner');
    var panel = root.querySelector('.vsc-panel');
    var termOut = root.querySelector('.vsc-term-out');
    var termIn = root.querySelector('.vsc-term-in');
    var termPrompt = root.querySelector('.vsc-term-prompt');
    var menuPop = root.querySelector('.vsc-menu-pop');
    var palette = root.querySelector('.vsc-palette');
    var paletteInput = root.querySelector('.vsc-palette-in-input');
    var paletteList = root.querySelector('.vsc-palette-list');
    var sbPos = root.querySelector('.vsc-sb-pos');
    var sbLang = root.querySelector('.vsc-sb-lang');
    var sbCaret = root.querySelector('.vsc-sb-caret');
    var sbIndent = root.querySelector('.vsc-sb-indent');
    /* 光标平滑动画：VS Code 现版本默认开启；偏好记在 localStorage */
    var caretSmooth = (function () {
      try { return localStorage.getItem('lumenos.vscode.caret') !== 'off'; }
      catch (e) { return true; }
    })();
    var composing = false;        /* 中文输入法组字期间不要打扰编辑器 */

    /* ------------------------------ 文件树 ------------------------------ */
    function treeHTML(dir, depth) {
      var items;
      try { items = FS.list(dir); } catch (e) { return ''; }
      var out = '';
      items.forEach(function (it) {
        var p = (dir === '/' ? '' : dir) + '/' + it.name;
        var isDir = it.type === 'dir';
        var open = !!expanded[p];
        var indent = 8 + depth * 12;
        out += '<button class="vsc-tree-row" data-path="' + esc(p) + '" data-dir="' + (isDir ? 1 : 0) + '" style="padding-left:' + indent + 'px">' +
          '<span class="vsc-twisty">' + (isDir ? (open ? ci('chevron-down') : ci('chevron-right')) : '') + '</span>' +
          '<span class="vsc-tree-ic">' + (isDir ? folderIcon(open) : fi(it.name)) + '</span>' +
          '<span class="vsc-tree-name">' + esc(it.name) + '</span></button>';
        if (isDir && open) out += treeHTML(p, depth + 1);
      });
      return out;
    }

    function renderExplorer() {
      var home = FS.HOME;
      sideTitle.textContent = '资源管理器';
      var out = '<div class="vsc-section"><button class="vsc-section-head" data-section="open">' +
        ci('chevron-down') + '<b>LUMENOS</b><span class="vsc-section-actions">' + ci('new-file') + '</span></button>';
      out += treeHTML(home, 0);
      out += '</div>';
      out += '<div class="vsc-section collapsed"><button class="vsc-section-head">' + ci('chevron-right') + '<b>大纲</b></button></div>';
      out += '<div class="vsc-section collapsed"><button class="vsc-section-head">' + ci('chevron-right') + '<b>时间线</b></button></div>';
      sideBody.innerHTML = out;
    }

    function renderSearch() {
      sideTitle.textContent = '搜索';
      sideBody.innerHTML = '<div class="vsc-search-box"><input class="vsc-search-in" placeholder="搜索文件内容" spellcheck="false">' +
        '<div class="vsc-search-hint">在 ' + esc(FS.shortPath(FS.HOME)) + ' 中搜索</div>' +
        '<div class="vsc-search-results"></div></div>';
      var si = sideBody.querySelector('.vsc-search-in');
      si.addEventListener('input', function () { runSearch(si.value); });
    }

    function runSearch(q) {
      var box = sideBody.querySelector('.vsc-search-results');
      if (!box) return;
      q = q.trim();
      if (!q) { box.innerHTML = ''; return; }
      var hits = [];
      try {
        FS.walk('/', [], 0, 6).forEach(function (it) {
          if (it.type !== 'file' || hits.length >= 40) return;
          var path = it.path;
          if (path.indexOf('/dev/') === 0 || path.indexOf('/proc/') === 0) return;
          var txt;
          try { txt = FS.read(path); } catch (e) { return; }
          var idx = txt.toLowerCase().indexOf(q.toLowerCase());
          if (idx >= 0) {
            var ln = txt.slice(0, idx).split('\n').length;
            hits.push({ p: path, ln: ln, line: txt.split('\n')[ln - 1] || '' });
          }
        });
      } catch (e) { /* noop */ }
      box.innerHTML = hits.length
        ? '<div class="vsc-search-count">' + hits.length + ' 个结果</div>' + hits.map(function (r) {
            return '<button class="vsc-search-hit" data-path="' + esc(r.p) + '" data-line="' + r.ln + '">' +
              '<b>' + esc(FS.basename(r.p)) + '</b><span>' + esc(FS.shortPath(FS.dirname(r.p))) + '</span>' +
              '<small>' + r.ln + ': ' + esc(r.line.trim().slice(0, 60)) + '</small></button>';
          }).join('')
        : '<div class="vsc-search-none">未找到结果</div>';
    }

    function renderSimple(title, html) {
      sideTitle.textContent = title;
      sideBody.innerHTML = html;
    }

    /* ============================ 扩展市场 ============================
       复刻原版 Marketplace 的浏览 / 搜索 / 安装流程；安装扩展后编辑器
       才具备对应语言的编译能力，运行的是真实编译器（云端工具链）。 */
    var X = L.VSCodeExt;
    var extFilter = 'all';
    var extQuery = '';

    function fmtCount(n) {
      if (n >= 100000000) return (n / 100000000).toFixed(1).replace(/\.0$/, '') + '亿';
      if (n >= 10000) return Math.round(n / 10000) + '万';
      return String(n);
    }
    function starBar(rate) {
      var full = Math.round(rate), s = '';
      for (var i = 0; i < 5; i++) s += i < full ? '★' : '☆';
      return s;
    }
    function extIconHTML(ext, size) {
      return '<span class="vsc-ext-ic" style="--e:' + ext.color + ';width:' + size + 'px;height:' + size +
        'px;font-size:' + Math.round(size * 0.33) + 'px">' + esc(ext.glyph) + '</span>';
    }
    function extInstalledLabel(id) { return X.isInstalled(id); }

    function extCard(ext) {
      var on = extInstalledLabel(ext.id);
      return '<div class="vsc-ext-card" data-ext="' + ext.id + '">' +
        extIconHTML(ext, 40) +
        '<div class="vsc-ext-meta">' +
          '<div class="vsc-ext-name">' + esc(ext.name) + (on ? '<i class="vsc-ext-on" title="已安装">' + ci('check') + '</i>' : '') + '</div>' +
          '<div class="vsc-ext-desc">' + esc(ext.desc) + '</div>' +
          '<div class="vsc-ext-sub">' + esc(ext.pubName) + ' · ' + fmtCount(ext.dl) + ' 次安装' +
            '<span class="vsc-ext-star">★ ' + ext.rate.toFixed(1) + '</span></div>' +
        '</div>' +
        '<button class="vsc-ext-btn' + (on ? ' on' : '') + '" data-ext-act="' + (on ? 'uninstall' : 'install') + '">' +
          (on ? '已安装' : '安装') + '</button>' +
      '</div>';
    }

    function extFilterBtn(key, label) {
      return '<button class="vsc-ext-f' + (extFilter === key ? ' active' : '') + '" data-ext-filter="' + key + '">' + label + '</button>';
    }

    function renderExtensions() {
      sideTitle.textContent = '扩展';
      var list = X.CATALOG.slice();
      if (extFilter === 'installed') list = list.filter(function (e) { return X.isInstalled(e.id); });
      else if (extFilter === 'lang') list = list.filter(function (e) { return e.cats.indexOf('编程语言') >= 0; });
      else if (extFilter === 'theme') list = list.filter(function (e) { return e.cats.indexOf('主题') >= 0; });
      if (extQuery) {
        var q = extQuery.toLowerCase();
        list = list.filter(function (e) {
          return (e.name + ' ' + e.desc + ' ' + e.pubName + ' ' + e.id + ' ' + e.cats.join(' ')).toLowerCase().indexOf(q) >= 0;
        });
      }
      var n = X.installed().length;
      sideBody.innerHTML = '<div class="vsc-ext-wrap">' +
        '<div class="vsc-ext-search">' + ci('search') +
          '<input class="vsc-ext-q" placeholder="在市场中搜索扩展" value="' + esc(extQuery) + '" spellcheck="false"></div>' +
        '<div class="vsc-ext-filters">' + extFilterBtn('all', '全部') + extFilterBtn('installed', '已安装 ' + n) +
          extFilterBtn('lang', '语言') + extFilterBtn('theme', '主题') + '</div>' +
        '<div class="vsc-ext-list">' +
          (list.length ? list.map(extCard).join('') : '<div class="vsc-ext-none">没有找到匹配的扩展</div>') +
        '</div></div>';
      var q2 = root.querySelector('.vsc-ext-q');
      if (q2 && extQuery) { q2.focus(); q2.setSelectionRange(q2.value.length, q2.value.length); }
    }

    /* ---------- 扩展详情：作为虚拟标签放在编辑区，跟原版一致 ---------- */
    function openExtension(id) {
      var key = 'extension:' + id;
      for (var i = 0; i < tabs.length; i++) {
        if (tabs[i].path === key) { active = i; renderTabs(); renderEditor(); return; }
      }
      var ext = X.get(id); if (!ext) return;
      tabs.push({ path: key, name: ext.name, text: '', saved: true, virtual: true, extId: id, model: null,
        lang: { name: '扩展', fn: esc } });
      active = tabs.length - 1;
      renderTabs(); renderEditor();
    }

    function hideExtDetail() {
      if (extLayer) extLayer.classList.add('hidden');
      var codeEl = root.querySelector('.vsc-code');
      if (codeEl) codeEl.classList.remove('hidden');
      root.querySelector('.vsc-gutter').classList.remove('hidden');
      root.querySelector('.vsc-minimap').classList.remove('hidden');
    }

    function showExtDetail(id) {
      var ext = X.get(id); if (!ext || !extLayer) return;
      var on = X.isInstalled(id);
      var t = tabs[active];
      var codeEl = root.querySelector('.vsc-code');
      if (codeEl) codeEl.classList.add('hidden');
      root.querySelector('.vsc-gutter').classList.add('hidden');
      root.querySelector('.vsc-minimap').classList.add('hidden');
      if (editor) { try { editor.setModel(null); } catch (e) { } }
      extLayer.classList.remove('hidden');
      var ver = ext.compilers ? X.toolchainVersion(Object.keys(ext.compilers).map(function (k) { return ext.compilers[k].bin; })[0]) : null;
      var rtLang = null;
      if (ext.compilers) Object.keys(ext.compilers).forEach(function (k) { if (X.modeOf(k) === 'local') rtLang = k; });
      var rtDef = rtLang && L.VSRuntime ? L.VSRuntime.def(rtLang) : null;
      var rtReady = rtDef ? L.VSRuntime.isInstalled(rtLang) : false;
      extLayer.innerHTML = '<div class="vsc-extd">' +
        '<div class="vsc-extd-top">' +
          extIconHTML(ext, 96) +
          '<div class="vsc-extd-info">' +
            '<h1>' + esc(ext.name) + '</h1>' +
            '<div class="vsc-extd-pub">' + ci('verified') + ' ' + esc(ext.pubName) + ' <span>· ' + esc(ext.pub) + '</span></div>' +
            '<div class="vsc-extd-desc">' + esc(ext.desc) + '</div>' +
            '<div class="vsc-extd-stats">' +
              '<span>↓ ' + fmtCount(ext.dl) + ' 次安装</span>' +
              '<span class="vsc-extd-stars">' + starBar(ext.rate) + ' ' + ext.rate.toFixed(1) + '</span>' +
              '<span>' + esc(ext.size) + '</span><span>更新于 ' + esc(ext.updated) + '</span>' +
            '</div>' +
            (ext.compilers ? '<div class="vsc-extd-rt ' + (rtDef ? (rtReady ? 'local on' : 'local') : 'cloud') + '">' +
              (rtDef
                ? (rtReady ? '● 本地运行时已下载 · ' + mbText(L.VSRuntime.approxBytes(rtLang)) + ' · 离线可用'
                           : '○ 本地运行时 · 安装时需下载 ' + mbText(L.VSRuntime.approxBytes(rtLang)))
                : '☁ 云端编译 · 需要联网') + '</div>' : '') +
            '<div class="vsc-extd-acts">' +
              '<button class="vsc-extd-main' + (on ? ' on' : '') + '" data-ext-act="' + (on ? 'uninstall' : 'install') + '">' +
                (on ? '卸载' : '安装') + '</button>' +
              (on && ext.compilers ? '<button class="vsc-extd-run" data-ext-act="run">▶ 运行当前文件</button>' : '') +
              '<span class="vsc-extd-ver">v' + esc(ext.ver) + '</span>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="vsc-extd-tabs"><button class="active">详细信息</button><button data-ext-tab="feat">功能贡献</button>' +
          '<button data-ext-tab="changelog">变更日志</button></div>' +
        '<div class="vsc-extd-body" data-ext-body>' +
          '<h2>' + esc(ext.name) + '</h2>' +
          ext.readme.map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('') +
          (ext.compilers ? '<div class="vsc-extd-tip">' + ci('cloud-download') +
            (rtDef ? ' 安装后会把真实运行时下载到本机：' : ' 安装后会注册这套编译配置：') + '<b>' + esc(Object.keys(ext.compilers).map(function (k) {
              return ext.compilers[k].cc + ' ' + ext.compilers[k].ver;
            }).join(' / ')) + '</b>' +
            (rtDef
              ? (rtReady ? '（已缓存到本机，' + mbText(L.VSRuntime.approxBytes(rtLang)) + '）'
                         : '（安装时下载 ' + mbText(L.VSRuntime.approxBytes(rtLang)) + '）') +
                '，装好后 ▶ 运行完全在本机执行，断网也能用。</div>'
              : (ver ? '（版本 ' + esc(ver) + '）' : '') +
                '，编译请求发到 wandbox.org 的构建集群，需要联网。</div>') : '') +
          '<h3>功能</h3><ul class="vsc-extd-feat">' +
            ext.feat.map(function (f) { return '<li>' + ci('check') + ' ' + esc(f) + '</li>'; }).join('') +
          '</ul>' +
          '<h3>分类</h3><div class="vsc-extd-cats">' +
            ext.cats.map(function (c) { return '<span>' + esc(c) + '</span>'; }).join('') +
          '</div>' +
        '</div>' +
      '</div>';
      if (t) { t.name = ext.name; }
      crumbs.innerHTML = '<span>扩展</span><i>' + ci('chevron-right') + '</i><span>' + esc(ext.name) + '</span>';
      sbLang.textContent = '扩展';
      sbPos.textContent = 'v' + ext.ver;
      renderTabs();
    }

    /* ---------- 安装 / 卸载 ---------- */
    function setExtProgress(id, text, on) {
      var card = root.querySelector('.vsc-ext-card[data-ext="' + id + '"]');
      if (card) card.classList.toggle('installing', !!on);
      var btn = root.querySelector('.vsc-ext-card[data-ext="' + id + '"] .vsc-ext-btn');
      if (btn && text) { btn.textContent = text; btn.disabled = !!on; }
      var main = root.querySelector('.vsc-extd-main');
      if (main && text) { main.textContent = text; main.disabled = !!on; }
    }

    function finishInstall(id, ext, note) {
      var list = X.installed();
      if (list.indexOf(id) < 0) list.push(id);
      X.setInstalled(list);
      X.writeExtFiles(ext);
      flash('已安装扩展「' + ext.name + '」' + (note ? ' · ' + note : ''));
      renderExtensions();
      updateRunBtn();
      if (tabs[active] && tabs[active].extId === id) showExtDetail(id);
    }

    function installExt(id, fromDetail) {
      var ext = X.get(id); if (!ext) return;
      if (X.isInstalled(id)) return;

      /* 有本地运行时的扩展：真的把解释器下载到浏览器缓存 */
      var langs = ext.compilers ? Object.keys(ext.compilers) : [];
      var localLang = null, cloudBins = [];
      langs.forEach(function (k) {
        var sp = X.LANG[k];
        if (!sp) return;
        if (sp.mode === 'local') localLang = k; else cloudBins.push(sp);
      });

      if (localLang && L.VSRuntime) {
        var rd = L.VSRuntime.def(localLang);
        var lastTick = 0;
        setExtProgress(id, '正在下载 ' + rd.name + ' ' + rd.ver + '…', true);
        if (fromDetail) showExtDetailProgress(id, '正在下载 ' + rd.name + '（约 ' +
          mbText(L.VSRuntime.approxBytes(localLang)) + '）…');
        L.VSRuntime.install(localLang, function (p) {
          var now = Date.now();
          if (now - lastTick < 140) return;
          lastTick = now;
          var pct = p.totalBytes ? Math.min(100, Math.round(p.doneBytes / p.totalBytes * 100)) : 0;
          var btn = root.querySelector('.vsc-extd-main[data-ext-act="install"]');
          if (btn) btn.textContent = '安装中 ' + pct + '%';
          setExtProgress(id, '正在下载 ' + pct + '%', true);
          if (fromDetail) showExtDetailProgress(id, '正在下载 ' + rd.name + ' · ' + pct + '% · ' +
            mbText(p.doneBytes) + ' / ' + mbText(p.totalBytes));
        }).then(function () {
          finishInstall(id, ext, rd.name + ' ' + rd.ver + ' 已缓存到本机');
        }).catch(function (e) {
          finishInstall(id, ext, '运行时下载失败，可稍后重试');
          L.OS.notify('运行时下载失败', (e && e.message) || String(e), 'alert');
        });
        return;
      }

      var bins = cloudBins;
      var label = bins.length ? bins[0].cc + ' ' + bins[0].ver : '扩展包';
      setExtProgress(id, '正在下载 ' + label + '…', true);
      if (fromDetail) showExtDetailProgress(id, '正在连接编译器镜像…');
      /* 真实网络请求：拉一次云端工具链清单，确认这个编译器真的存在、版本号是多少 */
      var prep = (bins.length ? X.fetchToolchains() : Promise.resolve(null)).catch(function () { return null; });
      prep.then(function (tc) {
        var ver = null;
        if (tc && tc.map) { for (var i = 0; i < bins.length; i++) if (tc.map[bins[i].bin]) { ver = tc.map[bins[i].bin]; break; } }
        setTimeout(function () {
          finishInstall(id, ext, ver ? '工具链 ' + ver : '');
        }, 700);
      });
    }

    function showExtDetailProgress(id, text) {
      var body = root.querySelector('[data-ext-body]');
      if (!body) return;
      var box = root.querySelector('.vsc-extd-progress');
      if (!box) {
        box = document.createElement('div');
        box.className = 'vsc-extd-progress';
        body.insertBefore(box, body.firstChild);
      }
      box.innerHTML = ci('sync') + '<span>' + esc(text) + '</span><i></i>';
    }

    function uninstallExt(id) {
      var ext = X.get(id); if (!ext) return;
      L.OS.confirm('卸载扩展', '确定要卸载「' + ext.name + '」吗？').then(function (ok) {
        if (!ok) return;
        X.setInstalled(X.installed().filter(function (x) { return x !== id; }));
        X.removeExtFiles(ext);
        flash('已卸载「' + ext.name + '」');
        renderExtensions();
        updateRunBtn();
        if (tabs[active] && tabs[active].extId === id) showExtDetail(id);
      });
    }

    /* ============================ 运行 / 编译 ============================ */
    function updateRunBtn() {
      var btn = root.querySelector('.vsc-run-btn');
      if (!btn) return;
      var t = tabs[active];
      var lang = t && !t.virtual ? (t.name.split('.').pop() || '').toLowerCase() : '';
      var has = !!(X.LANG && X.LANG[lang]);
      btn.classList.toggle('off', !has);
      btn.title = has ? '运行 ' + t.name + '（Ctrl+F5）' : '当前文件没有可用的编译器';
      btn.classList.toggle('ready', has && !!X.canRun(lang));
    }

    function termPush(lines, err) {
      (Array.isArray(lines) ? lines : [lines]).forEach(function (l) {
        termLines.push({ text: String(l), err: !!err });
      });
      if (termLines.length > 600) termLines = termLines.slice(-500);
      renderTerm();
    }

    function mbText(n) { return (n / 1048576).toFixed(1) + ' MB'; }

    /* 下载本地运行时到浏览器缓存，进度直接打在终端里 */
    function installRuntime(lang) {
      var d = L.VSRuntime.def(lang);
      if (!d) return;
      togglePanel(true);
      termPush('[工具链] 正在从镜像下载 ' + d.name + ' ' + d.ver + ' …');
      var lineIdx = termLines.length;
      termLines.push({ text: '  准备中…' });
      renderTerm();
      L.VSRuntime.install(lang, function (p) {
        var pct = p.totalBytes ? Math.min(100, Math.round(p.doneBytes / p.totalBytes * 100)) : 0;
        termLines[lineIdx].text = '  ' + pct + '%   ' + mbText(p.doneBytes) +
          (p.totalBytes ? ' / ' + mbText(p.totalBytes) : '') + (p.file ? '   ' + p.file : '');
        renderTerm();
      }).then(function () {
        termLines[lineIdx].text = '  100%   ' + mbText(L.VSRuntime.approxBytes(lang)) + '   已缓存到本机';
        termPush('[工具链] ' + d.name + ' ' + d.ver + ' 已安装，之后离线也能运行');
        renderTerm();
        flash('本地运行时已就绪');
      }).catch(function (e) {
        termLines[lineIdx].text = '  下载中断';
        termPush('[工具链] 下载失败：' + ((e && e.message) || e), true);
        renderTerm();
      });
    }

    function askRuntime(lang) {
      var d = L.VSRuntime.def(lang);
      var size = L.VSRuntime.approxBytes(lang);
      L.OS.confirm('下载本地运行时',
        '「' + d.name + ' ' + d.ver + '」还没有下载到这台机器。\n\n' +
        '需要下载约 ' + mbText(size) + ' 的文件，装进浏览器缓存，之后完全离线也能运行。\n\n现在下载吗？'
      ).then(function (ok) { if (ok) installRuntime(lang); });
    }

    function runFile() {
      var t = tabs[active];
      if (!t || t.virtual) { flash('先打开一个源文件再运行'); return; }
      var langExt = (t.name.split('.').pop() || '').toLowerCase();
      var spec = X.LANG[langExt];
      if (!spec) {
        L.OS.alert('没有可用的编译器', '「' + t.name + '」没有对应的编译器。\n\n已支持：C / C++ / Python / Node.js / TypeScript / Rust / Go / Java / PHP / Lua / Ruby。');
        return;
      }
      if (!X.canRun(langExt)) {
        var need = X.get(spec.ext);
        L.OS.confirm('需要扩展', '运行 ' + t.name + ' 需要「' + need.name + '」扩展（提供 ' + spec.cc + ' ' + spec.ver + '）。\n是否打开扩展市场安装？').then(function (ok) {
          if (!ok) return;
          view = 'ext'; sidebarOpen = true; extQuery = '';
          root.querySelector('.vsc-sidebar').classList.remove('hidden');
          $$('.vsc-act', root).forEach(function (b) { b.classList.toggle('active', b.dataset.view === 'ext'); });
          renderExtensions();
          openExtension(need.id);
        });
        return;
      }
      if (monacoReady && t.model) t.text = t.model.getValue();
      var code = t.text;
      if (!code.trim()) { flash('文件是空的'); return; }
      if (!t.saved) save(true);

      var local = X.modeOf(langExt) === 'local';
      if (local && L.VSRuntime && !L.VSRuntime.isInstalled(langExt)) { askRuntime(langExt); return; }
      doRun(langExt, spec, t, code, local);
    }

    function doRun(langExt, spec, t, code, local) {
      togglePanel(true);
      var dir = FS.shortPath(FS.dirname(t.path));
      var prompt = 'user@lumen:' + dir + '$ ';
      var flags = (spec.flags || '').replace(/\brun\b/, '').trim();
      var compileLine = spec.out
        ? spec.cc + (flags ? ' ' + flags : '') + ' -o ' + spec.out + ' ' + t.name
        : spec.cc + (flags ? ' ' + flags : '') + ' ' + t.name;
      var interp = !spec.out;                     /* 解释型语言不叫"编译" */
      var where = local ? ' · 本地' : ' · 云端';
      termPush(prompt + compileLine);
      termPush(interp ? '[运行] ' + spec.cc + ' ' + spec.ver + where + ' · 正在执行…'
                      : '[编译] ' + spec.cc + ' ' + spec.ver + where + ' · 正在调用编译器…');

      X.run({ lang: langExt, bin: spec.bin, code: code, name: t.name, options: flags }).then(function (r) {
        if (r.compilerError) {
          termPush((interp ? '[运行失败] ' : '[编译失败] ') + '用时 ' + r.ms + ' ms', true);
          /* 云端编译器把源码写成 prog.c / prog.cpp，显示时换回用户的文件名 */
          var msg = r.compilerError.replace(/\/tmp\/prog\.|prog\.(c|cpp|cc|rs|go|py|js|ts|java|php|lua|rb)\b/g, t.name);
          msg.split('\n').forEach(function (l) { termLines.push({ text: l, err: true }); });
          renderTerm();
          flash(interp ? '运行失败，详见终端' : '编译失败，详见终端');
          return;
        }
        termPush((interp ? '[运行完成] ' : '[编译成功] ') + '用时 ' + r.ms + ' ms' + (r.local ? '（本机执行）' : ''));
        if (spec.out) termPush(prompt + './' + spec.out);
        if (r.programOutput) r.programOutput.split('\n').forEach(function (l) { termLines.push({ text: l }); });
        if (r.programError) r.programError.split('\n').forEach(function (l) { termLines.push({ text: l, err: true }); });
        termPush('[进程已退出，代码 ' + (r.status === '' || r.status == null ? 0 : r.status) + ']');
        renderTerm();
      }).catch(function (e) {
        termPush('[错误] ' + ((e && e.message) || e), true);
        if (!local) termPush('这门语言目前走云端编译集群（wandbox.org），请检查网络后重试。', true);
        renderTerm();
      });
    }



    function renderSidebar() {
      $$('.vsc-act', root).forEach(function (b) { b.classList.toggle('active', b.dataset.view === view); });
      if (view === 'explorer') renderExplorer();
      else if (view === 'search') renderSearch();
      else if (view === 'scm') renderSimple('源代码管理', '<div class="vsc-empty-side">' + ci('source-control') +
        '<p>当前工作区不在 Git 仓库中。</p><button class="vsc-side-btn" data-act="terminal">初始化仓库（终端）</button></div>');
      else if (view === 'run') renderSimple('运行和调试', '<div class="vsc-empty-side">' + ci('debug-alt') +
        '<p>要自定义运行和调试，请创建 launch.json 文件。</p><button class="vsc-side-btn" data-act="palette">打开命令面板</button></div>');
      else if (view === 'ext') renderExtensions();
      else renderSimple('帐户', '<div class="vsc-empty-side">' + ci('account') +
        '<p>user@lumen</p><p>已登录本地工作区</p></div>');
    }

    /* ------------------------------ Monaco（VS Code 内核） ------------------------------ */
    function applyCaretMode() {
      if (editor) {
        try {
          editor.updateOptions({
            cursorSmoothCaretAnimation: caretSmooth ? 'on' : 'off',
            cursorBlinking: caretSmooth ? 'smooth' : 'blink'
          });
        } catch (e) { /* noop */ }
      }
      if (sbCaret) sbCaret.innerHTML = ci('edit') + (caretSmooth ? ' 平滑光标' : ' 硬光标');
      /* 降级模式用自绘光标模拟同样的滑动 */
      var codeEl = root.querySelector('.vsc-code');
      var useSoft = caretSmooth && !monacoReady && !!tabs[active];
      if (codeEl) codeEl.classList.toggle('soft-caret-on', useSoft);
      if (softCaret) softCaret.classList.toggle('hidden', !useSoft);
      if (useSoft) placeCaret();
    }

    /* 用 canvas.measureText 算光标坐标：零 DOM 重排，逐字输入也无额外开销 */
    var caretCtx = null;
    function textWidth(str) {
      if (!caretCtx) {
        var cv = document.createElement('canvas');
        caretCtx = cv.getContext('2d');
      }
      caretCtx.font = '13px Consolas, "Courier New", monospace';
      return caretCtx.measureText(str.replace(/\t/g, '    ')).width;
    }
    function placeCaret() {
      if (monacoReady || !caretSmooth || !softCaret) return;
      var t = tabs[active];
      if (!t) { softCaret.classList.add('hidden'); return; }
      var before = input.value.slice(0, input.selectionStart).split('\n');
      var x = textWidth(before[before.length - 1]) - input.scrollLeft;
      var y = (before.length - 1) * 20 - input.scrollTop;
      softCaret.classList.remove('hidden');
      softCaret.style.transform = 'translate(' + Math.max(0, x).toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
    }

    function applyEditorTheme() {
      if (!monacoApi) return;
      monacoApi.editor.setTheme(document.body.classList.contains('theme-light') ? 'vs' : 'vs-dark');
    }

    function crumbsHTML(path) {
      return path.split('/').filter(Boolean).map(function (seg, i, arr) {
        return '<span>' + esc(seg) + '</span>' + (i < arr.length - 1 ? '<i>' + ci('chevron-right') + '</i>' : '');
      }).join('');
    }

    function initMonaco() {
      if (!L.Monaco) return;
      sbLang.textContent = '{ } 正在载入 VS Code 编辑器内核…';
      L.Monaco.load().then(function (m) {
        monacoApi = m;
        editor = m.editor.create(monacoEl, {
          theme: document.body.classList.contains('theme-light') ? 'vs' : 'vs-dark',
          fontSize: 13, lineHeight: 20,
          fontFamily: 'Consolas, "Courier New", monospace',
          automaticLayout: true,
          tabSize: 4, insertSpaces: true, detectIndentation: true,
          lineNumbers: 'on', lineNumbersMinChars: 3,
          minimap: { enabled: true, renderCharacters: false, maxColumn: 70, showSlider: 'always' },
          scrollBeyondLastLine: false, renderLineHighlight: 'line',
          smoothScrolling: true, glyphMargin: false, folding: true,
          showFoldingControls: 'mouseover',
          scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10, useShadows: true },
          padding: { top: 3 },

          /* ---------- 打字手感：逐项对齐 VS Code 默认编辑行为 ---------- */
          /* 光标不是瞬移，而是滑到下一个字符位置；这是「顺滑感」的主要来源 */
          cursorSmoothCaretAnimation: caretSmooth ? 'on' : 'off',
          cursorBlinking: caretSmooth ? 'smooth' : 'blink',
          cursorStyle: 'line', cursorWidth: 2, cursorSurroundingLines: 0,
          /* 括号/引号自动闭合；在 ) 前再打 ) 是滑过去，退格一次删掉整对 */
          autoClosingBrackets: 'languageDefined',
          autoClosingQuotes: 'languageDefined',
          autoClosingOvertype: 'auto',
          autoClosingDelete: 'auto',
          autoSurround: 'languageDefined',
          autoIndent: 'full',
          formatOnType: true, formatOnPaste: true,
          /* 补全几乎零延迟地跟上来，但不抢走 Enter */
          quickSuggestions: { other: 'on', comments: 'off', strings: 'off' },
          quickSuggestionsDelay: 10,
          suggestOnTriggerCharacters: true,
          acceptSuggestionOnEnter: 'on',
          acceptSuggestionOnCommitCharacter: true,
          tabCompletion: 'off', suggestSelection: 'first',
          snippetSuggestions: 'inline',
          wordBasedSuggestions: 'matchingDocuments',
          suggest: { insertMode: 'insert', snippetsPreventQuickSuggestions: true, preview: true },
          inlineSuggest: { enabled: true },
          linkedEditing: true,
          /* 视觉辅助 */
          bracketPairColorization: { enabled: true },
          guides: { indentation: true, highlightActiveIndentation: true, bracketPairs: false },
          matchBrackets: 'always',
          renderWhitespace: 'selection',
          selectionHighlight: true,
          occurrencesHighlight: 'singleFile',
          stickyScroll: { enabled: true, maxLineCount: 5 },
          emptySelectionClipboard: true,
          copyWithSyntaxHighlighting: true,
          multiCursorModifier: 'alt',
          wordWrap: 'off',
          stopRenderingLineAfter: 10000,
          dragAndDrop: true
        });

        /* 安全构造组合键：不同 Monaco 版本的 KeyCode 名字略有差异 */
        function key(name, mods) {
          var code = m.KeyCode[name];
          if (code === undefined) return null;
          var v = code;
          (mods || []).forEach(function (md) {
            if (m.KeyMod[md] !== undefined) v = v | m.KeyMod[md];
          });
          return v;
        }
        function bind(keys, action) {
          if (keys === null) return;
          editor.addCommand(keys, function () {
            try { editor.trigger('keyboard', action, null); } catch (e) { /* noop */ }
          });
        }

        editor.addCommand(m.KeyMod.CtrlCmd | m.KeyCode.KeyS, function () { save(); });
        editor.addCommand(m.KeyMod.CtrlCmd | m.KeyMod.Shift | m.KeyCode.KeyP, function () { openPalette('commands'); });
        editor.addCommand(m.KeyMod.CtrlCmd | m.KeyCode.KeyP, function () { openPalette('quick'); });
        editor.addCommand(m.KeyMod.CtrlCmd | m.KeyCode.KeyW, function () { if (active >= 0) closeTab(active); });
        editor.addCommand(m.KeyMod.CtrlCmd | m.KeyCode.KeyB, function () { runAction('sidebar'); });

        bind(key('KeyD', ['CtrlCmd']), 'editor.action.addSelectionToNextFindMatch');
        bind(key('KeyL', ['CtrlCmd', 'Shift']), 'editor.action.selectHighlights');
        bind(key('UpArrow', ['Alt']), 'editor.action.moveLinesUpAction');
        bind(key('DownArrow', ['Alt']), 'editor.action.moveLinesDownAction');
        bind(key('UpArrow', ['Shift', 'Alt']), 'editor.action.copyLinesUpAction');
        bind(key('DownArrow', ['Shift', 'Alt']), 'editor.action.copyLinesDownAction');
        bind(key('KeyK', ['CtrlCmd', 'Shift']), 'editor.action.deleteLines');
        bind(key('Slash', ['CtrlCmd']), 'editor.action.commentLine');
        bind(key('KeyA', ['Shift', 'Alt']), 'editor.action.blockComment');
        bind(key('Enter', ['CtrlCmd']), 'editor.action.insertLineAfter');
        bind(key('Enter', ['CtrlCmd', 'Shift']), 'editor.action.insertLineBefore');
        bind(key('BracketRight', ['CtrlCmd']), 'editor.action.indentLines');
        bind(key('BracketLeft', ['CtrlCmd']), 'editor.action.outdentLines');
        bind(key('F2'), 'editor.action.rename');
        bind(key('Space', ['CtrlCmd', 'Shift']), 'editor.action.triggerParameterHints');
        bind(key('Backslash', ['CtrlCmd', 'Shift']), 'editor.action.jumpToBracket');

        editor.onDidCompositionStart(function () { composing = true; });
        editor.onDidCompositionEnd(function () { composing = false; });

        /* 逐字输入时只翻一次 dirty 标记，不做全量 getValue / 重建标签 DOM，
           也不在组字期间写盘 —— 保持按键与画面之间零额外工作。 */
        var dirtyFrame = 0;
        editor.onDidChangeModelContent(function () {
          var t = tabs[active];
          if (!t || editor.getModel() !== t.model) return;
          if (!t.saved) return;
          t.saved = false;
          if (!dirtyFrame) dirtyFrame = requestAnimationFrame(function () {
            dirtyFrame = 0;
            if (!composing) renderTabs();
          });
        });
        var posFrame = 0;
        editor.onDidChangeCursorPosition(function () {
          if (posFrame) return;
          posFrame = requestAnimationFrame(function () {
            posFrame = 0;
            var p = editor.getPosition();
            if (p) sbPos.textContent = 'Ln ' + p.lineNumber + ', Col ' + p.column;
          });
        });
        applyCaretMode();

        monacoReady = true;
        flash('已载入 VS Code 编辑器内核（Monaco ' + L.Monaco.version + '）');
        renderEditor();
      }).catch(function () {
        /* 离线或 CDN 不可达：继续用手写编辑器，不打断使用 */
        flash('Monaco 未载入，使用内置编辑器');
      });
    }

    function renderMonaco(t, empty) {
      var codeEl = root.querySelector('.vsc-code');
      if (codeEl) codeEl.classList.remove('soft-caret-on');
      if (softCaret) softCaret.classList.add('hidden');
      input.classList.add('hidden');
      hl.classList.add('hidden');
      root.querySelector('.vsc-gutter').classList.add('hidden');
      root.querySelector('.vsc-minimap').classList.add('hidden');
      monacoEl.classList.toggle('hidden', empty);
      welcome.classList.toggle('hidden', !empty);
      applyEditorTheme();

      if (empty) {
        if (editor.getModel()) editor.setModel(null);
        welcome.innerHTML = welcomeHTML();
        crumbs.innerHTML = '';
        sbLang.textContent = '{ } Plain Text';
        sbPos.textContent = 'Ln 1, Col 1';
        return;
      }
      if (!t.model) {
        t.model = monacoApi.editor.createModel(t.text, monacoLang(t.name), monacoApi.Uri.file(t.path));
        /* detectIndentation 会按文件已有缩进推断，状态栏要跟着变 */
        (function (model) {
          function syncIndent() {
            if (editor.getModel() !== model || !sbIndent) return;
            var o = model.getOptions();
            sbIndent.textContent = (o.insertSpaces ? '空格' : '制表符') + ': ' + o.tabSize;
          }
          model.onDidChangeOptions(syncIndent);
          setTimeout(syncIndent, 60);
        })(t.model);
      }
      if (editor.getModel() !== t.model) editor.setModel(t.model);
      monacoApi.editor.setModelLanguage(t.model, monacoLang(t.name));
      crumbs.innerHTML = crumbsHTML(t.path);
      sbLang.textContent = '{ } ' + t.lang.name;
      var pos = editor.getPosition();
      sbPos.textContent = 'Ln ' + (pos ? pos.lineNumber : 1) + ', Col ' + (pos ? pos.column : 1);
    }

    /* ------------------------------ 标签与编辑 ------------------------------ */
    function renderTabs() {
      tabsEl.innerHTML = tabs.map(function (t, i) {
        return '<button class="vsc-tab' + (i === active ? ' active' : '') + '" data-i="' + i + '">' +
          '<span class="vsc-tab-ic">' + (t.virtual ? ci('extensions') : fi(t.name)) + '</span>' +
          '<span class="vsc-tab-name">' + esc(t.name) + '</span>' +
          (t.saved ? '' : '<i class="vsc-dirty"></i>') +
          '<span class="vsc-tab-x" data-close="' + i + '">' + ci('close') + '</span></button>';
      }).join('');
      if (win && win.setTitle) win.setTitle(tabs[active] ? tabs[active].name + ' - LumenOS - Visual Studio Code' : '欢迎 - Visual Studio Code');
      updateRunBtn();
    }

    function welcomeHTML() {
      return '<div class="vsc-welcome-in"><div class="vsc-welcome-logo">' + vscLogo(88, false) + '</div>' +
        '<h1>Visual Studio Code</h1><p>在 LumenOS 里编辑真实文件</p>' +
        '<div class="vsc-welcome-start">' +
          '<div><kbd>Ctrl</kbd>+<kbd>P</kbd> 转到文件</div>' +
          '<div><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>P</kbd> 命令面板</div>' +
          '<div><kbd>Ctrl</kbd>+<kbd>`</kbd> 切换终端</div>' +
          '<div><kbd>Ctrl</kbd>+<kbd>S</kbd> 保存</div></div>' +
        '<button class="vsc-welcome-btn" data-act="quick">打开文件…</button></div>';
    }

    function renderEditor() {
      var t = tabs[active];
      /* 扩展详情是虚拟标签（不落在文件系统里），单独走一条渲染路径 */
      if (t && t.virtual) { showExtDetail(t.extId); return; }
      hideExtDetail();
      var empty = !t;
      if (monacoReady && t && t.model) t.text = t.model.getValue();
      if (monacoReady) { renderMonaco(t, empty); return; }
      input.classList.toggle('hidden', empty);
      hl.classList.toggle('hidden', empty);
      welcome.classList.toggle('hidden', !empty);
      gutter.innerHTML = empty ? '' : gutterHTML(t.text);
      if (empty) {
        welcome.innerHTML = welcomeHTML();
        crumbs.innerHTML = '';
        sbLang.textContent = '{ } Plain Text';
        sbPos.textContent = 'Ln 1, Col 1';
        minimap.innerHTML = '';
        applyCaretMode();
        return;
      }
      input.value = t.text;
      input.setSelectionRange(0, 0);
      input.scrollTop = 0; input.scrollLeft = 0;
      hl.innerHTML = t.lang.fn(t.text) + '\n';
      minimap.innerHTML = '<div class="vsc-mm-code">' + esc(t.text).replace(/ /g, '&nbsp;') + '</div>';
      crumbs.innerHTML = t.path.split('/').filter(Boolean).map(function (s, i, a) {
        return '<span>' + esc(s) + '</span>' + (i < a.length - 1 ? '<i>' + ci('chevron-right') + '</i>' : '');
      }).join('');
      sbLang.textContent = '{ } ' + t.lang.name;
      syncScroll();
      updatePos();
      applyCaretMode();
    }

    function gutterHTML(text) {
      var n = text.split('\n').length;
      var out = '';
      for (var i = 1; i <= n; i++) out += '<div>' + i + '</div>';
      return out;
    }

    function refreshHighlight() {
      if (monacoReady) return;
      var t = tabs[active];
      if (!t) return;
      hl.innerHTML = t.lang.fn(t.text) + '\n';
      gutter.innerHTML = gutterHTML(t.text);
      minimap.innerHTML = '<div class="vsc-mm-code">' + esc(t.text).replace(/ /g, '&nbsp;') + '</div>';
    }

    function syncScroll() {
      if (monacoReady) return;
      var x = -input.scrollLeft, y = -input.scrollTop;
      hl.style.transform = 'translate(' + x + 'px,' + y + 'px)';
      gutter.style.transform = 'translateY(' + y + 'px)';
      minimap.style.transform = 'translateY(' + (y * 0.16) + 'px)';
    }

    function updatePos() {
      if (monacoReady) return;
      var t = tabs[active];
      if (!t) return;
      var s = input.value.slice(0, input.selectionStart);
      var parts = s.split('\n');
      sbPos.textContent = 'Ln ' + parts.length + ', Col ' + (parts[parts.length - 1].length + 1);
    }

    function openFile(p) {
      p = FS.normalize(p);
      if (!FS.exists(p) || FS.isDir(p)) { L.OS.notify('无法打开', p, 'alert'); return; }
      var exist = -1;
      for (var i = 0; i < tabs.length; i++) if (tabs[i].path === p) { exist = i; break; }
      if (exist >= 0) { active = exist; renderTabs(); renderEditor(); return; }
      var txt;
      try { txt = FS.read(p); } catch (e) { txt = ''; }
      tabs.push({ path: p, name: FS.basename(p), text: txt, saved: true,
        lang: langOf(FS.basename(p)), model: null });
      active = tabs.length - 1;
      renderTabs(); renderEditor();
      input.focus();
    }

    function newFile() {
      L.OS.prompt('新建文件', '未命名.js').then(function (v) {
        if (!v) return;
        var p = FS.normalize(v, FS.HOME);
        try { FS.write(p, ''); } catch (e) { /* 可能已存在 */ }
        openFile(p);
      });
    }

    function save(quiet) {
      var t = tabs[active];
      if (!t || t.virtual) return;
      if (monacoReady && t.model) t.text = t.model.getValue();
      try {
        FS.write(t.path, t.text);
        t.saved = true;
        renderTabs();
        if (!quiet) flash('已保存 ' + t.name);
      } catch (e) { L.OS.notify('保存失败', e.message, 'alert'); }
    }

    function saveAll() {
      tabs.forEach(function (t) {
        if (monacoReady && t.model) t.text = t.model.getValue();
        if (!t.saved) { try { FS.write(t.path, t.text); t.saved = true; } catch (e) { } }
      });
      renderTabs(); flash('已保存全部文件');
    }

    function closeTab(i) {
      var t = tabs[i];
      if (!t) return;
      if (t.virtual) return removeTab(i);
      if (monacoReady && t.model) t.text = t.model.getValue();
      if (!t.saved) {
        L.OS.confirm('是否保存更改？', '「' + t.name + '」的更改未保存。').then(function (ok) {
          if (ok) { FS.write(t.path, t.text); }
          removeTab(i);
        });
      } else removeTab(i);
    }

    function removeTab(i) {
      if (tabs[i] && tabs[i].model) { try { tabs[i].model.dispose(); } catch (e) { } }
      tabs.splice(i, 1);
      if (active >= tabs.length) active = tabs.length - 1;
      if (active < 0) active = -1;
      renderTabs(); renderEditor();
    }

    function flash(msg) {
      var el = document.createElement('div');
      el.className = 'vsc-toast'; el.textContent = msg;
      root.appendChild(el);
      setTimeout(function () { if (el.parentElement) el.parentElement.removeChild(el); }, 1800);
    }

    /* ------------------------------ 面板 / 终端 ------------------------------ */
    function togglePanel(force) {
      panelOpen = force === undefined ? !panelOpen : !!force;
      panel.classList.toggle('hidden', !panelOpen);
      if (panelOpen) { renderTerm(); setTimeout(function () { termIn.focus(); }, 30); }
    }

    function renderTerm() {
      termOut.innerHTML = termLines.map(function (l) {
        return '<div class="vsc-term-row' + (l.err ? ' err' : '') + '">' + esc(l.text) + '</div>';
      }).join('');
      termPrompt.textContent = 'user@lumen:' + FS.shortPath(termCwd) + '$ ';
      termOut.scrollTop = termOut.scrollHeight;
    }

    function execTerm(raw) {
      raw = raw.trim();
      termLines.push({ text: 'user@lumen:' + FS.shortPath(termCwd) + '$ ' + raw });
      if (!raw) { renderTerm(); return; }
      if (raw === 'clear' || raw === 'cls') { termLines = []; renderTerm(); return; }
      try {
        var out = L.Terminal.exec(raw, termCwd);
        if (out) String(out).split('\n').forEach(function (l) { termLines.push({ text: l }); });
      } catch (e) { termLines.push({ text: String(e.message || e), err: true }); }
      var m = raw.match(/^cd\s+(.+)$/);
      if (m) {
        var p = FS.normalize(m[1], termCwd);
        if (FS.exists(p) && FS.isDir(p)) termCwd = p;
      }
      renderTerm();
    }

    /* ------------------------------ 菜单 / 命令面板 ------------------------------ */
    function showMenu(name, x, y) {
      var items = MENUS[name] || [];
      menuPop.innerHTML = items.map(function (it) {
        return it === '---' ? '<div class="vsc-menu-div"></div>' :
          '<button class="vsc-menu-cmd" data-cmd="' + esc(it) + '"><span>' + esc(it) + '</span></button>';
      }).join('');
      menuPop.style.left = x + 'px';
      menuPop.style.top = y + 'px';
      menuPop.classList.remove('hidden');
    }

    function hideMenu() { menuPop.classList.add('hidden'); }

    function openPalette(mode) {
      paletteMode = mode || 'commands';
      palette.classList.toggle('quick', paletteMode === 'quick');
      paletteInput.value = '';
      paletteInput.placeholder = paletteMode === 'quick' ? '按名称搜索文件（追加 :行号 可跳转）' : '键入命令名称或搜索';
      palette.classList.remove('hidden');
      renderPalette();
      setTimeout(function () { paletteInput.focus(); }, 20);
    }

    function closePalette() { palette.classList.add('hidden'); paletteMode = null; }

    function allFiles() {
      try {
        return FS.walk('/', [], 0, 6).filter(function (it) { return it.type === 'file'; })
          .map(function (it) { return it.path; }).slice(0, 300);
      } catch (e) { return []; }
    }

    function renderPalette() {
      var q = paletteInput.value.trim().toLowerCase();
      var html = '';
      if (paletteMode === 'quick') {
        var files = allFiles().filter(function (p) { return !q || p.toLowerCase().indexOf(q) >= 0; }).slice(0, 40);
        html = files.map(function (p, i) {
          return '<button class="vsc-pal-row' + (i === 0 ? ' sel' : '') + '" data-file="' + esc(p) + '">' +
            fi(FS.basename(p)) + '<b>' + esc(FS.basename(p)) + '</b>' +
            '<span>' + esc(FS.shortPath(FS.dirname(p))) + '</span></button>';
        }).join('') || '<div class="vsc-pal-none">没有匹配的文件</div>';
      } else {
        var cmds = COMMANDS.filter(function (c) { return !q || c.label.toLowerCase().indexOf(q) >= 0; });
        html = cmds.map(function (c, i) {
          return '<button class="vsc-pal-row' + (i === 0 ? ' sel' : '') + '" data-act="' + c.act + '">' +
            '<b>' + esc(c.label) + '</b><span>' + esc(c.key) + '</span></button>';
        }).join('') || '<div class="vsc-pal-none">没有匹配的命令</div>';
      }
      paletteList.innerHTML = html;
    }

    function paletteCommit() {
      var first = paletteList.querySelector('.vsc-pal-row');
      if (!first) return;
      if (first.dataset.file) { var p = first.dataset.file; closePalette(); openFile(p); return; }
      var act = first.dataset.act;
      closePalette();
      runAction(act);
    }

    var MONACO_ACTION = {
      undo: 'undo', redo: 'redo',
      selectAll: 'editor.action.selectAll',
      copy: 'editor.action.clipboardCopyAction',
      cut: 'editor.action.clipboardCutAction',
      paste: 'editor.action.clipboardPasteAction',
      dupLine: 'editor.action.copyLinesDownAction',
      delLine: 'editor.action.deleteLines',
      find: 'actions.find',
      gotoLine: 'editor.action.gotoLine'
    };

    function runAction(act) {
      if (act === 'caret') {
        caretSmooth = !caretSmooth;
        try { localStorage.setItem('lumenos.vscode.caret', caretSmooth ? 'on' : 'off'); } catch (e) { }
        applyCaretMode();
        flash(caretSmooth ? '光标平滑动画：开' : '光标平滑动画：关');
        return;
      }
      if (act === 'run' || act === 'runDebug') { runFile(); return; }
      if (act === 'ext' || act === 'extInstalled') {
        view = 'ext'; sidebarOpen = true;
        extFilter = act === 'extInstalled' ? 'installed' : 'all';
        root.querySelector('.vsc-sidebar').classList.remove('hidden');
        renderSidebar();
        return;
      }
      if (monacoReady && editor && MONACO_ACTION[act]) {
        editor.focus();
        try { editor.trigger('menu', MONACO_ACTION[act], null); }
        catch (e) { flash('该操作需要编辑器焦点'); }
        return;
      }
      if (act === 'new') newFile();
      else if (act === 'save') save();
      else if (act === 'saveAll') saveAll();
      else if (act === 'open' || act === 'quick') openPalette('quick');
      else if (act === 'palette') openPalette('commands');
      else if (act === 'close') { if (active >= 0) closeTab(active); }
      else if (act === 'terminal') togglePanel();
      else if (act === 'sidebar') {
        sidebarOpen = !sidebarOpen;
        root.querySelector('.vsc-sidebar').classList.toggle('hidden', !sidebarOpen);
      }
      else if (act === 'theme') L.OS.setTheme(document.body.classList.contains('theme-light') ? 'dark' : 'light');
      else if (act === 'about') L.OS.alert('关于', 'Visual Studio Code · LumenOS Edition\n\n编辑器内核就是 VS Code 的 Monaco Editor（MIT，v' + (L.Monaco ? L.Monaco.version : '—') + '），不是仿写：语法高亮、IntelliSense 补全、多光标、查找替换、代码折叠都是真的。\n外壳（活动栏、文件树、多标签、命令面板、终端、状态栏）按 VS Code 布局复刻，文件直接读写 LumenOS 的虚拟文件系统。');
      else if (act === 'undo' || act === 'redo') {
        input.focus();
        try { document.execCommand(act); input.dispatchEvent(new Event('input', { bubbles: true })); }
        catch (e) { flash('没有更多操作'); }
      }
      else if (act === 'copy' || act === 'cut' || act === 'paste') {
        input.focus();
        if (act === 'paste') { L.OS.copyText && flash('请使用 Ctrl+V 粘贴'); }
        else { try { document.execCommand(act); flash(act === 'copy' ? '已复制' : '已剪切'); } catch (e) { } }
      }
      else if (act === 'dupLine' || act === 'delLine') {
        var pos = input.selectionStart;
        var ls = input.value.lastIndexOf('\n', pos - 1) + 1;
        var le = input.value.indexOf('\n', pos); if (le < 0) le = input.value.length;
        var line = input.value.slice(ls, le);
        if (act === 'dupLine') {
          input.value = input.value.slice(0, le) + '\n' + line + input.value.slice(le);
        } else {
          input.value = input.value.slice(0, ls) + input.value.slice(Math.min(le + 1, input.value.length));
        }
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      else if (act === 'gotoLine') {
        L.OS.prompt('转到行', '1').then(function (v) {
          var n = Number(v); if (!n || n < 1) return;
          var lines = input.value.split('\n');
          var idx = 0;
          for (var i = 0; i < Math.min(n - 1, lines.length); i++) idx += lines[i].length + 1;
          input.focus(); input.setSelectionRange(idx, idx);
          var lh = 20, st = (n - 4) * lh;
          input.scrollTop = Math.max(0, st); syncScroll(); updatePos();
        });
      }
      else if (act === 'find') {
        view = 'search'; sidebarOpen = true;
        root.querySelector('.vsc-sidebar').classList.remove('hidden');
        renderSidebar();
        var si = sideBody.querySelector('.vsc-search-in');
        if (si) setTimeout(function () { si.focus(); }, 30);
      }
      else if (act === 'runDebug') {
        togglePanel(true);
        flash('LumenOS 里由集成终端承担运行与调试');
      }
      else if (act === 'split') flash('已聚焦当前编辑器组');
    }

    /* ------------------------------ 事件 ------------------------------ */
    root.addEventListener('click', function (e) {
      var menuItem = e.target.closest('[data-menu]');
      if (menuItem) {
        e.stopPropagation();
        var r = menuItem.getBoundingClientRect();
        var rr = root.getBoundingClientRect();
        showMenu(menuItem.dataset.menu, r.left - rr.left, r.bottom - rr.top + 2);
        return;
      }
      var mcmd = e.target.closest('.vsc-menu-cmd');
      if (mcmd) {
        var label = mcmd.dataset.cmd;
        hideMenu();
        var map = {
          '新建文本文件': 'new', '打开文件…': 'quick', '保存': 'save', '全部保存': 'saveAll',
          '关闭编辑器': 'close', '退出': 'close', '命令面板…': 'palette', '切换终端': 'terminal',
          '切换侧边栏': 'sidebar', '切换资源管理器': 'explorerView', '切换主题': 'theme',
          '转到文件…': 'quick', '下一个编辑器': 'next', '上一个编辑器': 'prev',
          '新建终端': 'terminal', '关于': 'about', '文档': 'about', '查找': 'find', '替换': 'find',
          '全选': 'selectAll', '撤销': 'undo', '重做': 'redo', '剪切': 'cut', '复制': 'copy',
          '粘贴': 'paste', '复制行': 'dupLine', '删除行': 'delLine', '转到行…': 'gotoLine',
          '展开选定内容': 'selectAll', '启动调试': 'runDebug', '在不调试的情况下运行': 'run',
          '运行当前文件': 'run', '运行当前文件（不调试）': 'run',
          '扩展: 浏览扩展市场': 'ext', '扩展: 已安装扩展': 'extInstalled'
        };
        var a = map[label];
        if (a === 'explorerView') { view = 'explorer'; renderSidebar(); }
        else if (a === 'next' && tabs.length) { active = (active + 1) % tabs.length; renderTabs(); renderEditor(); }
        else if (a === 'prev' && tabs.length) { active = (active - 1 + tabs.length) % tabs.length; renderTabs(); renderEditor(); }
        else if (a === 'selectAll') { input.focus(); input.select(); }
        else if (a) runAction(a);
        else flash(label + '：暂未实现');
        return;
      }
      hideMenu();

      var act = e.target.closest('[data-act]');
      if (act) { runAction(act.dataset.act); return; }

      var actBtn = e.target.closest('[data-view]');
      if (actBtn) {
        view = actBtn.dataset.view;
        sidebarOpen = true;
        root.querySelector('.vsc-sidebar').classList.remove('hidden');
        renderSidebar();
        return;
      }

      var closeX = e.target.closest('[data-close]');
      if (closeX) { e.stopPropagation(); closeTab(Number(closeX.dataset.close)); return; }

      var tab = e.target.closest('.vsc-tab');
      if (tab) { active = Number(tab.dataset.i); renderTabs(); renderEditor(); return; }

      var tree = e.target.closest('.vsc-tree-row');
      if (tree) {
        var p = tree.dataset.path;
        if (tree.dataset.dir === '1') { expanded[p] = !expanded[p]; renderExplorer(); }
        else openFile(p);
        return;
      }

      var hit = e.target.closest('.vsc-search-hit');
      if (hit) { openFile(hit.dataset.path); return; }

      /* 扩展市场：筛选 / 卡片 / 安装按钮 */
      var ef = e.target.closest('[data-ext-filter]');
      if (ef) { extFilter = ef.dataset.extFilter; renderExtensions(); return; }

      var ebtn = e.target.closest('[data-ext-act]');
      if (ebtn) {
        var holder = ebtn.closest('[data-ext]');
        var eid = holder ? holder.dataset.ext : (tabs[active] && tabs[active].extId);
        var what = ebtn.dataset.extAct;
        if (what === 'install') installExt(eid, !!ebtn.closest('.vsc-extd'));
        else if (what === 'uninstall') uninstallExt(eid);
        else if (what === 'run') runFile();
        return;
      }
      var ecard = e.target.closest('[data-ext]');
      if (ecard) { openExtension(ecard.dataset.ext); return; }
      var etab = e.target.closest('[data-ext-tab]');
      if (etab) {
        $$('.vsc-extd-tabs button', root).forEach(function (b) { b.classList.toggle('active', b === etab); });
        var bodyEl = root.querySelector('[data-ext-body]');
        if (bodyEl && etab.dataset.extTab === 'feat') {
          bodyEl.innerHTML = '<h3>功能贡献</h3><ul class="vsc-extd-feat">' +
            (X.get(tabs[active].extId) || { feat: [] }).feat.map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('') + '</ul>';
        } else if (bodyEl) {
          showExtDetail(tabs[active].extId);
        }
        return;
      }

      var pal = e.target.closest('.vsc-pal-row');
      if (pal) {
        if (pal.dataset.file) { var fp = pal.dataset.file; closePalette(); openFile(fp); }
        else { var pa = pal.dataset.act; closePalette(); runAction(pa); }
        return;
      }

      var pt = e.target.closest('.vsc-pt');
      if (pt) {
        $$('.vsc-pt', root).forEach(function (b) { b.classList.toggle('active', b === pt); });
        var body = root.querySelector('.vsc-panel-body');
        body.classList.toggle('hidden', pt.dataset.pt !== 'terminal');
        if (pt.dataset.pt !== 'terminal') flash(pt.textContent.trim() + '：没有内容');
        return;
      }
    });

    /* 点击面板其他地方关闭菜单 / 面板 */
    function docDown(e) {
      if (!root.contains(e.target)) hideMenu();
    }
    document.addEventListener('mousedown', docDown);
    root.addEventListener('mousedown', function (e) {
      if (!e.target.closest('.vsc-menu-pop') && !e.target.closest('[data-menu]')) hideMenu();
    });

    input.addEventListener('input', function () {
      if (monacoReady) return;
      var t = tabs[active]; if (!t) return;
      t.text = input.value;
      t.saved = false;
      refreshHighlight(); renderTabs(); updatePos(); placeCaret();
    });
    input.addEventListener('scroll', function () { syncScroll(); placeCaret(); });
    input.addEventListener('click', function () { updatePos(); placeCaret(); });
    input.addEventListener('keyup', function () { updatePos(); placeCaret(); });
    input.addEventListener('select', placeCaret);
    input.addEventListener('focus', placeCaret);
    var AUTO_PAIR = { '(': ')', '[': ']', '{': '}', "'": "'", '"': '"', '`': '`' };
    var AUTO_CLOSE = { ')': 1, ']': 1, '}': 1, "'": 1, '"': 1, '`': 1 };
    var autoClosedAt = -1;   /* 最近一次自动配对生成的闭合符位置 */

    input.addEventListener('keydown', function (e) {
      e.stopPropagation();
      var t = tabs[active];
      var v = input.value, s = input.selectionStart, en = input.selectionEnd;
      var fire = function () { input.dispatchEvent(new Event('input', { bubbles: true })); };

      /* 光标夹在一对括号/引号中间时，退格一次删掉整对 */
      if (e.key === 'Backspace' && s === en && s > 0) {
        var l = v.charAt(s - 1), r = v.charAt(s);
        if ((AUTO_PAIR[l] === r && l !== r) || (l === r && AUTO_CLOSE[l])) {
          e.preventDefault();
          input.value = v.slice(0, s - 1) + v.slice(s + 1);
          input.setSelectionRange(s - 1, s - 1);
          autoClosedAt = -1;
          fire(); return;
        }
      }

      /* 单个可打印字符：自动配对 / 在自动生成的闭合符上「滑过去」 */
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && !e.isComposing) {
        var ch = e.key;
        if (AUTO_CLOSE[ch] && s === en && s === autoClosedAt && v.charAt(s) === ch) {
          e.preventDefault();
          input.setSelectionRange(s + 1, s + 1);
          autoClosedAt = -1;
          updatePos(); placeCaret(); return;
        }
        if (AUTO_PAIR[ch]) {
          e.preventDefault();
          var close = AUTO_PAIR[ch];
          input.value = v.slice(0, s) + ch + v.slice(s, en) + close + v.slice(en);
          input.setSelectionRange(s + 1, en + 1);
          autoClosedAt = en + 1;
          fire(); return;
        }
        autoClosedAt = -1;
      } else autoClosedAt = -1;

      if (e.key === 'Tab') {
        e.preventDefault();
        input.value = v.slice(0, s) + '    ' + v.slice(en);
        input.setSelectionRange(s + 4, s + 4);
        fire(); return;
      }
      if (e.key === 'Enter') {
        var lineStart = v.lastIndexOf('\n', s - 1) + 1;
        var cur = v.slice(lineStart, s);
        var indent = (cur.match(/^[\t ]*/) || [''])[0];
        if (/[{([]\s*$/.test(cur)) indent += '    ';
        if (indent) {
          e.preventDefault();
          input.value = v.slice(0, s) + '\n' + indent + v.slice(en);
          input.setSelectionRange(s + 1 + indent.length, s + 1 + indent.length);
          fire();
        }
        return;
      }
      if (e.ctrlKey || e.metaKey) {
        var k = e.key.toLowerCase();
        if (e.shiftKey && k === 'p') { e.preventDefault(); openPalette('commands'); return; }
        if (k === 'p') { e.preventDefault(); openPalette('quick'); return; }
        if (k === 's') { e.preventDefault(); save(); return; }
        if (k === 'w') { e.preventDefault(); if (active >= 0) closeTab(active); return; }
        if (k === '`') { e.preventDefault(); togglePanel(); return; }
        if (k === 'b') { e.preventDefault(); runAction('sidebar'); return; }
      }
    });

    paletteInput.addEventListener('input', renderPalette);
    paletteInput.addEventListener('keydown', function (e) {
      e.stopPropagation();
      if (e.key === 'Escape') { closePalette(); return; }
      if (e.key === 'Enter') { e.preventDefault(); paletteCommit(); return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        var rows = [].slice.call(paletteList.querySelectorAll('.vsc-pal-row'));
        if (!rows.length) return;
        var idx = rows.findIndex(function (r) { return r.classList.contains('sel'); });
        rows[idx >= 0 ? idx : 0].classList.remove('sel');
        var next = e.key === 'ArrowDown' ? Math.min(rows.length - 1, idx + 1) : Math.max(0, idx - 1);
        rows[next].classList.add('sel');
        rows[next].scrollIntoView({ block: 'nearest' });
      }
    });

    termIn.addEventListener('keydown', function (e) {
      e.stopPropagation();
      if (e.key === 'Enter') {
        var v = termIn.value; termIn.value = '';
        execTerm(v);
      }
    });

    root.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key === '`') {
        e.preventDefault(); e.stopPropagation(); togglePanel(); return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault(); e.stopPropagation(); openPalette('commands'); return;
      }
    }, true);

    root.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { hideMenu(); closePalette(); }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'p') { e.preventDefault(); openPalette('commands'); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p' && !e.shiftKey) { e.preventDefault(); openPalette('quick'); }
      if ((e.ctrlKey || e.metaKey) && e.key === '`') { e.preventDefault(); togglePanel(); }
      if (e.key === 'F5') { e.preventDefault(); runFile(); }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'x') {
        e.preventDefault(); runAction('ext');
      }
    });

    root.addEventListener('input', function (e) {
      var q = e.target.closest('.vsc-ext-q');
      if (!q) return;
      extQuery = q.value;
      renderExtensions();
    });

    /* ------------------------------ 手感：拖拽 / 右键 / 中键 ------------------------------ */
    function bindSash(sash, vertical) {
      sash.addEventListener('mousedown', function (e) {
        if (e.button !== 0) return;
        e.preventDefault();
        var sidebar = root.querySelector('.vsc-sidebar');
        var panel = root.querySelector('.vsc-panel');
        var start = vertical ? e.clientY : e.clientX;
        var startW = sidebar.getBoundingClientRect().width;
        var startH = panel.getBoundingClientRect().height;
        sidebar.classList.add('dragging');
        sash.classList.add('on');
        root.classList.add(vertical ? 'dragging-v' : 'dragging');
        function move(ev) {
          if (vertical) {
            var hh = Math.max(90, Math.min(520, startH - (ev.clientY - start)));
            panel.style.height = hh + 'px';
          } else {
            var ww = Math.max(140, Math.min(520, startW + (ev.clientX - start)));
            sidebar.style.width = ww + 'px';
          }
        }
        function up() {
          document.removeEventListener('mousemove', move);
          document.removeEventListener('mouseup', up);
          sidebar.classList.remove('dragging');
          sash.classList.remove('on');
          root.classList.remove('dragging');
          root.classList.remove('dragging-v');
        }
        document.addEventListener('mousemove', move);
        document.addEventListener('mouseup', up);
      });
    }
    bindSash(root.querySelector('.vsc-sash'), false);
    bindSash(root.querySelector('.vsc-sash-h'), true);

    /* 中键关标签（VS Code 同款） */
    root.addEventListener('auxclick', function (e) {
      if (e.button !== 1) return;
      var tab = e.target.closest('.vsc-tab');
      if (tab) { e.preventDefault(); closeTab(Number(tab.dataset.i)); }
    });

    /* 文件树右键菜单 */
    root.addEventListener('contextmenu', function (e) {
      var row = e.target.closest('.vsc-tree-row');
      if (!row) return;
      e.preventDefault(); e.stopPropagation();
      var path = row.dataset.path, isDir = row.dataset.dir === '1';
      $$('.vsc-tree-row', root).forEach(function (r) { r.classList.remove('ctx-active'); });
      row.classList.add('ctx-active');
      var dir = isDir ? path : FS.dirname(path);
      var items = [
        { label: isDir ? '在资源管理器中展开' : '打开', action: function () {
          if (isDir) { expanded[path] = !expanded[path]; renderExplorer(); } else openFile(path);
        } },
        { label: '新建文件…', action: function () {
          L.OS.prompt('新建文件', '未命名.js').then(function (v) {
            if (!v) return;
            var p2 = dir + '/' + v;
            try { FS.write(p2, ''); renderExplorer(); openFile(p2); }
            catch (err) { L.OS.notify('创建失败', err.message, 'alert'); }
          });
        } },
        { label: '新建文件夹…', action: function () {
          L.OS.prompt('新建文件夹', '新建文件夹').then(function (v) {
            if (!v) return;
            try { FS.mkdir(dir + '/' + v); expanded[dir + '/' + v] = true; renderExplorer(); }
            catch (err) { L.OS.notify('创建失败', err.message, 'alert'); }
          });
        } },
        { divider: true },
        { label: '用 VS Code 打开', action: function () { if (!isDir) openFile(path); } },
        { label: '在集成终端中打开', action: function () {
          termCwd = isDir ? path : dir;
          togglePanel(true); renderTerm();
        } },
        { label: '复制路径', action: function () { L.OS.copyText(path); flash('已复制路径'); } },
        { divider: true },
        { label: '重命名', action: function () {
          L.OS.prompt('重命名', FS.basename(path)).then(function (v) {
            if (!v || v === FS.basename(path)) return;
            try {
              var np = FS.dirname(path) + '/' + v;
              FS.move(path, np);
              tabs.forEach(function (t) { if (t.path === path) { t.path = np; t.name = v; t.lang = langOf(v); } });
              renderExplorer(); renderTabs();
            } catch (err) { L.OS.notify('重命名失败', err.message, 'alert'); }
          });
        } },
        { label: '删除', danger: true, action: function () {
          L.OS.confirm('删除', '确定把「' + FS.basename(path) + '」移到回收站？').then(function (ok) {
            if (!ok) return;
            try { FS.trash(path); renderExplorer(); }
            catch (err) { L.OS.notify('删除失败', err.message, 'alert'); }
          });
        } }
      ];
      L.OS.contextMenu(e.clientX, e.clientY, items);
    });

    /* ------------------------------ 初始化 ------------------------------ */
    renderSidebar();
    renderTabs();
    renderEditor();
    if (global.MutationObserver) {
      themeObserver = new MutationObserver(function () { applyEditorTheme(); });
      themeObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }
    initMonaco();
    if (opts.path) openFile(opts.path);
    else {
      /* 默认打开主目录下的说明文件，像真的刚打开工作区 */
      var p = FS.HOME + '/Desktop/读我.md';
      if (FS.exists(p)) openFile(p);
    }

    return {
      el: root,
      title: 'Visual Studio Code',
      focus: function () { if (active >= 0) input.focus(); },
      destroy: function () {
        document.removeEventListener('mousedown', docDown);
        if (themeObserver) themeObserver.disconnect();
        tabs.forEach(function (t) { if (t.model) { try { t.model.dispose(); } catch (e) { } } });
        if (editor) { try { editor.dispose(); } catch (e) { } }
        editor = null; monacoReady = false;
      }
    };
  }

  function $$(sel, root) { return [].slice.call((root || document).querySelectorAll(sel)); }

  Object.assign(apps, {
    vscode: {
      id: 'vscode', name: 'VS Code', en: 'Visual Studio Code', icon: 'code',
      iconSvg: function (size) { return vscLogo(size, true); },
      iconColor: function (size) { return vscLogo(size, false); },
      tone: 'vsc',
      desc: 'Monaco 内核 · 文件树 / 补全 / 集成终端', category: '开发',
      width: 1080, height: 720, minW: 680, minH: 460, dock: true, order: 7,
      create: createVSCode
    }
  });

  L.VSCode = { create: createVSCode };
})(window);
