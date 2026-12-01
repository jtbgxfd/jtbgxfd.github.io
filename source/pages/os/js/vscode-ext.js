/* LumenOS · VS Code 扩展市场（复刻原版 Marketplace）
   ——— 扩展目录 / 安装状态 / 语言→真实编译器映射 / 云端编译网关 ——— */
(function (global) {
  'use strict';
  var L = global.Lumen || (global.Lumen = {});

  var STORE = 'lumenos.vscode.exts';
  var TC_CACHE = 'lumenos.vscode.toolchain';
  var WB_LIST = 'https://wandbox.org/api/list.json';
  var WB_RUN = 'https://wandbox.org/api/compile.json';

  /* ============================================================
     扩展目录：ID / 发布者 / 版本 / 下载量都照抄原版市场
     ============================================================ */
  var CATALOG = [
    {
      id: 'ms-vscode.cpptools', name: 'C/C++', pub: 'ms-vscode', pubName: 'Microsoft',
      ver: '1.22.6', dl: 154000000, rate: 4.5, reviews: 1431, size: '92.4 MB', updated: '2026-10-28',
      desc: 'C/C++ 智能感知、调试和代码浏览', cats: ['编程语言', '调试器', '代码格式化'],
      color: '#0a63c9', glyph: 'C++',
      readme: [
        'C/C++ 扩展为 Visual Studio Code 添加了对 C 与 C++ 的语言支持：IntelliSense、调试、代码浏览、重构与格式化。',
        '安装后可直接编译并运行 .c / .cpp 文件：编译请求会发到真实的 GCC 13.2 工具链，执行结果输出到集成终端。'
      ],
      feat: ['智能代码补全与参数提示', 'GCC / Clang 编译与运行', '断点调试（gdb / lldb）', '代码格式化与重命名'],
      compilers: {
        c: { bin: 'gcc-13.2.0-c', cc: 'gcc', ver: '13.2.0', flags: '-std=c11 -Wall -O0', src: 'main.c', out: 'main' },
        cpp: { bin: 'gcc-13.2.0', cc: 'g++', ver: '13.2.0', flags: '-std=c++17 -Wall -O0', src: 'main.cpp', out: 'main' }
      }
    },
    {
      id: 'ms-python.python', name: 'Python', pub: 'ms-python', pubName: 'Microsoft',
      ver: '2024.20.0', dl: 128000000, rate: 4.4, reviews: 2190, size: '48.7 MB', updated: '2026-11-04',
      desc: 'Python 语言支持（IntelliSense、调试、Jupyter）', cats: ['编程语言', '调试器', '笔记本'],
      color: '#3572a5', glyph: 'Py',
      readme: [
        'Python 扩展为 VS Code 提供 Python 语言支持：Pylance 智能提示、调试、测试、环境管理。',
        '在 LumenOS 里安装后，会把 CPython 3.12.1 的 WebAssembly 运行时下载到本机缓存，运行 .py 文件完全不联网。'
      ],
      feat: ['Pylance 类型推断', 'CPython 运行与调试', '虚拟环境切换', 'Jupyter 笔记本内核'],
      compilers: { py: { bin: 'cpython-3.12.1', cc: 'python3', ver: '3.12.1', flags: '', src: 'main.py', out: '' } }
    },
    {
      id: 'formulahendry.code-runner', name: 'Code Runner', pub: 'formulahendry', pubName: 'Jun Han',
      ver: '0.12.2', dl: 32000000, rate: 4.6, reviews: 1180, size: '1.2 MB', updated: '2026-09-19',
      desc: '一键运行 C、C++、Java、JS、Python 等 40 多种语言的代码片段', cats: ['其他', '编程语言'],
      color: '#2f9e44', glyph: '▶',
      readme: [
        'Code Runner 在编辑器右上角加一个 ▶ 按钮，点一下就能编译并运行当前文件。',
        '它本身不带编译器，但会自动选用已安装语言扩展提供的工具链 —— 所以装上它，任何语言都能一键跑。'
      ],
      feat: ['编辑器右上角 ▶ 运行按钮', '支持 40+ 种语言', '自定义运行命令', '输出到集成终端'],
      compilers: null, runner: true
    },
    {
      id: 'esbenp.prettier-vscode', name: 'Prettier - Code formatter', pub: 'esbenp', pubName: 'Prettier',
      ver: '11.0.0', dl: 48000000, rate: 4.3, reviews: 903, size: '8.6 MB', updated: '2026-08-30',
      desc: '支持 JS/TS/CSS/HTML/JSON/Markdown 的代码格式化器', cats: ['代码格式化'],
      color: '#c59660', glyph: 'P',
      readme: ['Prettier 是一个有主见的代码格式化器，保存时自动整理缩进、引号与换行。'],
      feat: ['保存时自动格式化', '支持 JS/TS/CSS/HTML/JSON/MD', '可读取 .prettierrc'],
      compilers: null
    },
    {
      id: 'dbaeumer.vscode-eslint', name: 'ESLint', pub: 'dbaeumer', pubName: 'Microsoft',
      ver: '3.0.10', dl: 40000000, rate: 4.2, reviews: 512, size: '6.1 MB', updated: '2026-09-12',
      desc: '把 ESLint 集成进 VS Code', cats: ['代码检查', '编程语言'],
      color: '#4b32c3', glyph: 'ES',
      readme: ['在编辑时实时标出 JavaScript / TypeScript 的语法与风格问题，支持自动修复。'],
      feat: ['实时诊断', '保存时自动修复', '支持 flat config'],
      compilers: null
    },
    {
      id: 'eamodio.gitlens', name: 'GitLens — Git supercharged', pub: 'eamodio', pubName: 'GitKraken',
      ver: '15.6.2', dl: 38000000, rate: 4.5, reviews: 1330, size: '36.9 MB', updated: '2026-10-15',
      desc: '增强 VS Code 内置的 Git 能力', cats: ['源代码管理'],
      color: '#9b4dca', glyph: 'GL',
      readme: ['在行内显示提交作者、变更历史，支持文件历史、分支对比与仓库可视化。'],
      feat: ['行内 blame 注解', '文件与行历史', '提交图谱', '工作树切换'],
      compilers: null
    },
    {
      id: 'ritwickdey.liveserver', name: 'Live Server', pub: 'ritwickdey', pubName: 'Ritwick Dey',
      ver: '5.7.9', dl: 30000000, rate: 4.4, reviews: 780, size: '3.4 MB', updated: '2026-07-22',
      desc: '为静态页面启动一个带热重载的本地服务器', cats: ['其他'],
      color: '#e8590c', glyph: 'LS',
      readme: ['右键 HTML 文件即可启动本地服务器，保存时浏览器自动刷新。'],
      feat: ['一键启动本地服务器', '保存热重载', '自定义端口'],
      compilers: null
    },
    {
      id: 'rust-lang.rust-analyzer', name: 'rust-analyzer', pub: 'rust-lang', pubName: 'The Rust Programming Language',
      ver: '0.3.2159', dl: 9000000, rate: 4.7, reviews: 421, size: '24.3 MB', updated: '2026-10-31',
      desc: 'Rust 语言服务器，提供智能提示、跳转与诊断', cats: ['编程语言', '代码检查'],
      color: '#b7410e', glyph: 'Rs',
      readme: ['rust-analyzer 是官方 Rust 语言服务器，提供类型推断、宏展开与重构。'],
      feat: ['类型推断与补全', 'cargo 集成', '宏展开', '重构与跳转'],
      compilers: { rs: { bin: 'rust-1.82.0', cc: 'rustc', ver: '1.82.0', flags: '-O', src: 'main.rs', out: 'main' } }
    },
    {
      id: 'golang.go', name: 'Go', pub: 'golang', pubName: 'Go Team at Google',
      ver: '0.44.0', dl: 40000000, rate: 4.4, reviews: 640, size: '18.2 MB', updated: '2026-09-27',
      desc: 'Go 语言支持：智能补全、调试、测试', cats: ['编程语言', '调试器'],
      color: '#00add8', glyph: 'Go',
      readme: ['官方 Go 扩展，基于 gopls 提供语言功能，支持 delve 调试。'],
      feat: ['gopls 智能提示', 'go test 集成', 'delve 调试', '模块管理'],
      compilers: { go: { bin: 'go-1.23.2', cc: 'go', ver: '1.23.2', flags: 'run', src: 'main.go', out: '' } }
    },
    {
      id: 'redhat.java', name: 'Language Support for Java(TM) by Red Hat', pub: 'redhat', pubName: 'Red Hat',
      ver: '1.38.0', dl: 38000000, rate: 4.3, reviews: 470, size: '62.1 MB', updated: '2026-10-08',
      desc: 'Java 语言支持（基于 Eclipse JDT）', cats: ['编程语言', '调试器'],
      color: '#e76f00', glyph: 'J',
      readme: ['基于 Eclipse JDT LS 的 Java 支持，提供补全、重构、Maven/Gradle 集成与调试。'],
      feat: ['JDT 语言服务器', 'Maven / Gradle 项目识别', '调试器', '代码检查'],
      compilers: { java: { bin: 'openjdk-jdk-22+36', cc: 'javac', ver: '22+36', flags: '-d .', src: 'Main.java', out: '' } }
    },
    {
      id: 'ms-ceintl.vscode-language-pack-zh-hans', name: '中文（简体）语言包', pub: 'ms-ceintl', pubName: 'Microsoft',
      ver: '1.94.20261101', dl: 50000000, rate: 4.6, reviews: 610, size: '4.9 MB', updated: '2026-11-01',
      desc: 'VS Code 的简体中文界面语言包', cats: ['语言包'],
      color: '#c92a2a', glyph: '中',
      readme: ['把 VS Code 界面文字切换为简体中文。'],
      feat: ['界面汉化', '命令面板汉化', '随 VS Code 版本更新'],
      compilers: null
    },
    {
      id: 'pkief.material-icon-theme', name: 'Material Icon Theme', pub: 'pkief', pubName: 'Philipp Kief',
      ver: '5.13.0', dl: 30000000, rate: 4.8, reviews: 1420, size: '9.2 MB', updated: '2026-09-05',
      desc: 'Material Design 风格的文件图标', cats: ['主题'],
      color: '#1971c2', glyph: 'M',
      readme: ['给资源管理器里的文件按类型换上 Material 图标。'],
      feat: ['按文件类型着色', '文件夹图标', '深色 / 浅色两套'],
      compilers: null
    },
    {
      id: 'dracula-theme.theme-dracula', name: 'Dracula Official', pub: 'dracula-theme', pubName: 'Dracula Theme',
      ver: '2.25.1', dl: 8000000, rate: 4.7, reviews: 380, size: '1.1 MB', updated: '2026-06-14',
      desc: '经典的吸血鬼配色主题', cats: ['主题'],
      color: '#6f42c1', glyph: 'D',
      readme: ['深紫底色的知名配色方案，覆盖编辑器、终端与 UI。'],
      feat: ['深色配色', '终端配色', '语义高亮'],
      compilers: null
    },
    {
      id: 'bradlc.vscode-tailwindcss', name: 'Tailwind CSS IntelliSense', pub: 'bradlc', pubName: 'Tailwind Labs',
      ver: '0.12.11', dl: 18000000, rate: 4.6, reviews: 290, size: '11.4 MB', updated: '2026-10-02',
      desc: 'Tailwind CSS 类名补全、悬停预览与语法检查', cats: ['编程语言', '其他'],
      color: '#0ea5e9', glyph: 'TW',
      readme: ['在 HTML / JSX / Vue 里补全 Tailwind 类名，并悬停查看生成的 CSS。'],
      feat: ['类名补全', '悬停预览 CSS', '冲突提示'],
      compilers: null
    },
    {
      id: 'vue.volar', name: 'Vue - Official', pub: 'vue', pubName: 'Vue',
      ver: '2.1.10', dl: 8000000, rate: 4.5, reviews: 210, size: '21.7 MB', updated: '2026-09-21',
      desc: 'Vue 3 语言支持（原 Volar）', cats: ['编程语言'],
      color: '#42b883', glyph: 'V',
      readme: ['Vue 单文件组件的类型推断、模板补全与格式化。'],
      feat: ['SFC 模板补全', 'TypeScript 推断', '内联模板高亮'],
      compilers: null
    },
    {
      id: 'bmewburn.vscode-intelephense-client', name: 'PHP Intelephense', pub: 'bmewburn', pubName: 'Ben Mewburn',
      ver: '1.12.6', dl: 9000000, rate: 4.5, reviews: 330, size: '7.8 MB', updated: '2026-08-11',
      desc: 'PHP 代码智能提示与补全', cats: ['编程语言'],
      color: '#777bb4', glyph: 'php',
      readme: ['高性能 PHP 语言服务器，支持补全、跳转与诊断。'],
      feat: ['符号索引', '类型提示', '代码诊断'],
      compilers: { php: { bin: 'php-8.3.12', cc: 'php', ver: '8.3.12', flags: '', src: 'main.php', out: '' } }
    },
    {
      id: 'sumneko.lua', name: 'Lua', pub: 'sumneko', pubName: 'sumneko',
      ver: '3.15.0', dl: 5000000, rate: 4.6, reviews: 180, size: '12.3 MB', updated: '2026-07-30',
      desc: 'Lua 语言服务器', cats: ['编程语言'],
      color: '#1b3b8b', glyph: 'Lua',
      readme: ['Lua 补全、诊断与格式化，兼容 LuaJIT。'],
      feat: ['补全与跳转', '诊断', '格式化'],
      compilers: { lua: { bin: 'lua-5.4.7', cc: 'lua', ver: '5.4.7', flags: '', src: 'main.lua', out: '' } }
    },
    {
      id: 'shopify.ruby-lsp', name: 'Ruby LSP', pub: 'shopify', pubName: 'Shopify',
      ver: '0.8.6', dl: 1000000, rate: 4.4, reviews: 90, size: '5.2 MB', updated: '2026-08-19',
      desc: 'Ruby 语言服务器', cats: ['编程语言'],
      color: '#cc342d', glyph: 'Rb',
      readme: ['基于 Ruby LSP 的补全、跳转与格式化。'],
      feat: ['补全与跳转', 'RuboCop 集成', '调试'],
      compilers: { rb: { bin: 'ruby-3.4.9', cc: 'ruby', ver: '3.4.9', flags: '', src: 'main.rb', out: '' } }
    },
    {
      id: 'ms-vscode-remote.remote-ssh', name: 'Remote - SSH', pub: 'ms-vscode-remote', pubName: 'Microsoft',
      ver: '0.116.0', dl: 30000000, rate: 4.2, reviews: 520, size: '14.8 MB', updated: '2026-10-20',
      desc: '通过 SSH 打开远程机器上的文件夹', cats: ['其他'],
      color: '#2b8a3e', glyph: 'SSH',
      readme: ['把远程主机当作开发环境，编辑器与终端都跑在远端。'],
      feat: ['SSH 连接管理', '远端终端', '端口转发'],
      compilers: null
    },
    {
      id: 'ms-azuretools.vscode-docker', name: 'Docker', pub: 'ms-azuretools', pubName: 'Microsoft',
      ver: '1.29.4', dl: 30000000, rate: 4.1, reviews: 410, size: '18.6 MB', updated: '2026-09-16',
      desc: '编写、管理与调试容器化应用', cats: ['其他'],
      color: '#1d63ed', glyph: 'Dk',
      readme: ['Dockerfile 高亮补全、镜像浏览、容器日志与 Compose 支持。'],
      feat: ['镜像 / 容器面板', 'Dockerfile 补全', 'Compose 支持'],
      compilers: null
    },
    {
      id: 'streetsidesoftware.code-spell-checker', name: 'Code Spell Checker', pub: 'streetsidesoftware', pubName: 'Street Side Software',
      ver: '4.0.11', dl: 20000000, rate: 4.5, reviews: 380, size: '22.1 MB', updated: '2026-09-08',
      desc: '检查代码与注释里的英文拼写', cats: ['代码检查'],
      color: '#2f6f4f', glyph: 'Sp',
      readme: ['在标识符与注释里标出拼写错误，支持自定义词库。'],
      feat: ['多语言词典', '自定义词库', '驼峰拆分'],
      compilers: null
    }
  ];

  var BY_ID = {};
  CATALOG.forEach(function (e) { BY_ID[e.id] = e; });

  /* ============================================================
     语言 → 工具链（真实在云端跑的是这些编译器）
     ============================================================ */
  var LANG = {
    c: { ext: 'ms-vscode.cpptools', bin: 'gcc-13.2.0-c', cc: 'gcc', ver: '13.2.0', flags: '-std=c11 -Wall -O0', src: 'main.c', out: 'main', mode: 'cloud',
         why: '浏览器里没有可用的本地 C 编译器发行版，gcc 运行在云端编译集群' },
    cpp: { ext: 'ms-vscode.cpptools', bin: 'gcc-13.2.0', cc: 'g++', ver: '13.2.0', flags: '-std=c++17 -Wall -O0', src: 'main.cpp', out: 'main', mode: 'cloud',
         why: '同上，C++ 目前也只能云端编译' },
    py: { ext: 'ms-python.python', bin: 'cpython-3.12.1', cc: 'python3', ver: '3.12.1', flags: '', src: 'main.py', out: '', mode: 'local' },
    js: { ext: 'formulahendry.code-runner', bin: 'builtin-js', cc: 'node', ver: 'V8', flags: '', src: 'main.js', out: '', mode: 'local' },
    ts: { ext: 'formulahendry.code-runner', bin: 'typescript-5.6.2', cc: 'tsc', ver: '5.6.2', flags: '', src: 'main.ts', out: '', mode: 'cloud' },
    rs: { ext: 'rust-lang.rust-analyzer', bin: 'rust-1.82.0', cc: 'rustc', ver: '1.82.0', flags: '-O', src: 'main.rs', out: 'main', mode: 'cloud' },
    go: { ext: 'golang.go', bin: 'go-1.23.2', cc: 'go', ver: '1.23.2', flags: 'run', src: 'main.go', out: '', mode: 'cloud' },
    java: { ext: 'redhat.java', bin: 'openjdk-jdk-22+36', cc: 'java', ver: '22', flags: '', src: 'Main.java', out: '', mode: 'cloud' },
    php: { ext: 'bmewburn.vscode-intelephense-client', bin: 'php-8.3.12', cc: 'php', ver: '8.3.12', flags: '', src: 'main.php', out: '', mode: 'cloud' },
    lua: { ext: 'sumneko.lua', bin: 'lua-5.4.7', cc: 'lua', ver: '5.4.7', flags: '', src: 'main.lua', out: '', mode: 'cloud' },
    rb: { ext: 'shopify.ruby-lsp', bin: 'ruby-3.4.9', cc: 'ruby', ver: '3.4.9', flags: '', src: 'main.rb', out: '', mode: 'cloud' }
  };
  var EXT_LANG = { c: 'C', cpp: 'C++', py: 'Python 3', js: 'Node.js', ts: 'TypeScript', rs: 'Rust', go: 'Go', java: 'Java', php: 'PHP', lua: 'Lua', rb: 'Ruby' };

  /* ============================================================
     安装状态（localStorage + 虚拟文件系统）
     ============================================================ */
  function installed() {
    try {
      var v = JSON.parse(localStorage.getItem(STORE) || '[]');
      return Array.isArray(v) ? v : [];
    } catch (e) { return []; }
  }
  function setInstalled(list) {
    try { localStorage.setItem(STORE, JSON.stringify(list)); } catch (e) { /* 隐私模式 */ }
  }
  function isInstalled(id) { return installed().indexOf(id) >= 0; }

  /* 装上之后在 ~/.vscode/extensions 里真的落一份 package.json，
     资源管理器里能看到，跟原版一个位置 */
  function writeExtFiles(ext) {
    var FS = L.FS; if (!FS) return;
    try {
      if (!FS.exists(FS.HOME + '/.vscode')) FS.mkdir(FS.HOME + '/.vscode', null, true);
      if (!FS.exists(FS.HOME + '/.vscode/extensions')) FS.mkdir(FS.HOME + '/.vscode/extensions', null, true);
      var dir = FS.HOME + '/.vscode/extensions/' + ext.pub + '.' + ext.name.replace(/[^\w.-]+/g, '-');
      if (!FS.exists(dir)) FS.mkdir(dir, null, true);
      FS.write(dir + '/package.json', JSON.stringify({
        name: ext.name, publisher: ext.pub, version: ext.ver,
        displayName: ext.name, description: ext.desc,
        engines: { vscode: '^1.94.0' },
        categories: ext.cats, license: 'SEE LICENSE IN LICENSE.txt'
      }, null, 2) + '\n');
    } catch (e) { /* 目录冲突不打断安装 */ }
  }
  function removeExtFiles(ext) {
    var FS = L.FS; if (!FS) return;
    try {
      var dir = FS.HOME + '/.vscode/extensions/' + ext.pub + '.' + ext.name.replace(/[^\w.-]+/g, '-');
      if (FS.exists(dir)) FS.remove(dir, null, true);
    } catch (e) { /* noop */ }
  }

  /* ============================================================
     云端编译网关（Wandbox：真 gcc / cpython / rustc / go ...）
     ============================================================ */
  function cachedToolchain() {
    try {
      var c = JSON.parse(localStorage.getItem(TC_CACHE) || 'null');
      if (c && Date.now() - c.at < 86400000) return c;
    } catch (e) { /* noop */ }
    return null;
  }

  /* 拉一次编译器清单，把每个二进制的真实版本号记下来 */
  function fetchToolchains() {
    return fetch(WB_LIST, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (list) {
      var map = {};
      (list || []).forEach(function (c) { if (c && c.name) map[c.name] = c.version || ''; });
      var out = { at: Date.now(), map: map };
      try { localStorage.setItem(TC_CACHE, JSON.stringify(out)); } catch (e) { /* noop */ }
      return out;
    });
  }

  function toolchainVersion(bin) {
    var c = cachedToolchain();
    return (c && c.map && c.map[bin]) || null;
  }

  /* 编译并运行；返回 { status, compilerError, programOutput, programError, ms }
     本地运行时就地执行，其余语言走云端编译集群 */
  function run(opts) {
    var lang = opts.lang;
    if (lang && L.VSRuntime && L.VSRuntime.isLocal(lang) && L.VSRuntime.isInstalled(lang)) {
      return L.VSRuntime.run(lang, opts.code, opts.name).then(function (r) {
        return {
          status: r.compilerError ? 1 : 0,
          compilerError: r.compilerError || '',
          compilerOutput: '',
          programOutput: r.programOutput || '',
          programError: r.programError || '',
          ms: r.ms || 0,
          local: true
        };
      });
    }
    return runCloud(opts);
  }

  function runCloud(opts) {
    var started = Date.now();
    var ctrl = global.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 45000);
    var body = {
      compiler: opts.bin,
      code: opts.code,
      stdin: opts.stdin || '',
      options: opts.options || '',
      save: false
    };
    return fetch(WB_RUN, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      if (!r.ok) throw new Error('编译器服务返回 HTTP ' + r.status);
      return r.json();
    }).then(function (d) {
      clearTimeout(timer);
      return {
        status: d.status,
        signal: d.signal || '',
        compilerError: (d.compiler_error || d.compiler_message || '').trim(),
        compilerOutput: (d.compiler_output || '').trim(),
        programOutput: (d.program_message || d.program_output || '').trim(),
        programError: (d.program_error || '').trim(),
        ms: Date.now() - started
      };
    }).catch(function (e) {
      clearTimeout(timer);
      throw e;
    });
  }

  /* ============================================================
     对外接口
     ============================================================ */
  L.VSCodeExt = {
    CATALOG: CATALOG,
    BY_ID: BY_ID,
    LANG: LANG,
    EXT_LANG: EXT_LANG,
    installed: installed,
    setInstalled: setInstalled,
    isInstalled: isInstalled,
    get: function (id) { return BY_ID[id]; },
    /* 某语言是否已具备编译能力：装了对应扩展，或装了万能钥匙 Code Runner */
    canRun: function (lang) {
      var spec = LANG[lang];
      if (!spec) return null;
      var list = installed();
      if (list.indexOf(spec.ext) >= 0) return { spec: spec, via: spec.ext };
      if (list.indexOf('formulahendry.code-runner') >= 0) return { spec: spec, via: 'formulahendry.code-runner' };
      return null;
    },
    /* 已安装的扩展里，哪些提供编译器 */
    toolchains: function () {
      var out = [];
      installed().forEach(function (id) {
        var e = BY_ID[id];
        if (!e || !e.compilers) return;
        Object.keys(e.compilers).forEach(function (k) {
          out.push({ lang: k, ext: e, spec: e.compilers[k] });
        });
      });
      return out;
    },
    writeExtFiles: writeExtFiles,
    removeExtFiles: removeExtFiles,
    fetchToolchains: fetchToolchains,
    toolchainVersion: toolchainVersion,
    run: run,
    runCloud: runCloud,
    modeOf: function (lang) { var sp = LANG[lang]; return sp ? (sp.mode || 'cloud') : 'cloud'; }
  };
})(window);
