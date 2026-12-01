/* LumenOS · Scratch 编辑器 —— scratch-vm + scratch-blocks + WebGL 舞台
   真的积木编辑区：拖积木、拼脚本、点绿旗就按积木执行 */
(function (global) {
  'use strict';
  var L = global.Lumen || (global.Lumen = {});
  var FS = L.FS;
  var apps = L.apps || (L.apps = {});

  var CDN = 'https://unpkg.com/';
  var DEPS = [
    'jszip@3.10.1/dist/jszip.min.js',
    'scratch-svg-renderer@3.1.19/dist/web/scratch-svg-renderer.js',
    'scratch-render@2.2.84/dist/web/scratch-render.js',
    'scratch-storage@6.2.1/dist/web/scratch-storage.js',
    'scratch-blocks@1.3.0/dist/web/vertical.js',
    'scratch-vm@5.0.300/dist/web/scratch-vm.js'
  ];
  var MEDIA = CDN + 'scratch-blocks@1.3.0/media/';
  var MSGS = CDN + 'scratch-blocks@1.3.0/msg/scratch_msgs.js';

  var depPromise = null;

  function loadScript(url) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = url;
      s.async = false;
      s.onload = function () { res(); };
      s.onerror = function () { rej(new Error('无法加载 ' + url.split('/').pop())); };
      document.head.appendChild(s);
    });
  }

  /* Closure 的 goog shim：scratch_msgs.js 依赖它 */
  function installGoogShim() {
    if (global.goog && global.goog.provide) return;
    global.goog = {
      provide: function (name) {
        var p = String(name).split('.'), o = global;
        for (var i = 0; i < p.length; i++) { if (!o[p[i]]) o[p[i]] = {}; o = o[p[i]]; }
      },
      require: function () { },
      exportSymbol: function () { },
      isDef: function () { return false; }
    };
  }

  function loadDeps(onProgress) {
    if (depPromise) return depPromise;
    depPromise = DEPS.reduce(function (chain, f, i) {
      return chain.then(function () {
        onProgress && onProgress(i / (DEPS.length + 1), f.split('/').pop());
        return loadScript(CDN + f);
      });
    }, Promise.resolve()).then(function () {
      onProgress && onProgress(0.94, '积木语言包');
      installGoogShim();
      return loadScript(MSGS).catch(function () { /* 没有语言包就用英文 */ });
    }).then(function () {
      onProgress && onProgress(1, '完成');
      if (!global.VirtualMachine) throw new Error('Scratch VM 没有正确加载');
      if (!global.Blockly) throw new Error('积木引擎没有正确加载');
      try { if (global.Blockly.ScratchMsgs) global.Blockly.ScratchMsgs.setLocale('zh-cn'); } catch (e) { }
    }).catch(function (e) {
      depPromise = null;
      throw e;
    });
    return depPromise;
  }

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
  function icon(n, s) { return L.icon(n, s || 16); }
  function ctorOf(ns, name) {
    if (typeof ns === 'function') return ns;
    if (ns && typeof ns[name] === 'function') return ns[name];
    if (ns && ns.default) {
      if (typeof ns.default === 'function') return ns.default;
      if (typeof ns.default[name] === 'function') return ns.default[name];
    }
    return null;
  }

  /* ---------------- 内置示例项目 ---------------- */
  var STAGE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360">' +
    '<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#dfeaff"/></linearGradient></defs>' +
    '<rect width="480" height="360" fill="url(#g)"/>' +
    '<circle cx="400" cy="60" r="34" fill="#ffd75e" opacity=".85"/>' +
    '<path d="M0 300 Q120 260 240 300 T480 300 L480 360 L0 360Z" fill="#8fd6a8" opacity=".55"/></svg>';

  var BALL_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80">' +
    '<defs><radialGradient id="b" cx="35%" cy="30%">' +
    '<stop offset="0" stop-color="#8fd4ff"/><stop offset="1" stop-color="#2f7fd8"/></radialGradient></defs>' +
    '<circle cx="40" cy="40" r="36" fill="url(#b)" stroke="#1b5fa8" stroke-width="3"/>' +
    '<circle cx="28" cy="28" r="9" fill="#ffffff" opacity=".55"/></svg>';

  var STAGE_ASSET = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1';
  var BALL_ASSET = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb2';

  function demoProject() {
    function blk(opcode, next, parent, inputs, fields, top, x, y) {
      return {
        opcode: opcode, next: next || null, parent: parent || null,
        inputs: inputs || {}, fields: fields || {}, shadow: false,
        topLevel: !!top, x: x || 0, y: y || 0
      };
    }
    return {
      targets: [
        {
          isStage: true, name: 'Stage', variables: {}, lists: {}, broadcasts: {}, blocks: {}, comments: {},
          currentCostume: 0,
          costumes: [{
            name: '背景', dataFormat: 'svg', assetId: STAGE_ASSET, md5ext: STAGE_ASSET + '.svg',
            rotationCenterX: 240, rotationCenterY: 180
          }],
          sounds: [], volume: 100, layerOrder: 0, tempo: 60, videoTransparency: 50,
          videoState: 'off', textToSpeechLanguage: null
        },
        {
          isStage: false, name: '小球', variables: {}, lists: {}, broadcasts: {},
          blocks: {
            a1: blk('event_whenflagclicked', 'a2', null, {}, {}, true, 44, 40),
            a2: blk('control_forever', null, 'a1', { SUBSTACK: [2, 'a3'] }),
            a3: blk('motion_turnright', 'a4', 'a2', { DEGREES: [1, [4, '12']] }),
            a4: blk('motion_movesteps', 'a5', 'a3', { STEPS: [1, [4, '6']] }),
            a5: blk('motion_ifonedgebounce', null, 'a4')
          },
          comments: {},
          currentCostume: 0,
          costumes: [{
            name: 'ball', dataFormat: 'svg', assetId: BALL_ASSET, md5ext: BALL_ASSET + '.svg',
            rotationCenterX: 40, rotationCenterY: 40
          }],
          sounds: [], volume: 100, layerOrder: 1, visible: true,
          x: -110, y: 0, size: 100, direction: 90, draggable: false, rotationStyle: 'all around'
        }
      ],
      monitors: [], extensions: [],
      meta: { semver: '3.0.0', vm: '5.0.300', agent: 'LumenOS' }
    };
  }

  function buildDemoSb3() {
    var zip = new global.JSZip();
    zip.file('project.json', JSON.stringify(demoProject()));
    zip.file(STAGE_ASSET + '.svg', STAGE_SVG);
    zip.file(BALL_ASSET + '.svg', BALL_SVG);
    return zip.generateAsync({ type: 'arraybuffer' });
  }

  /* ---------------- 工具箱 ---------------- */
  function num(name, v) {
    return '<value name="' + name + '"><shadow type="math_number"><field name="NUM">' + v + '</field></shadow></value>';
  }
  function txt(name, v) {
    return '<value name="' + name + '"><shadow type="text"><field name="TEXT">' + v + '</field></shadow></value>';
  }

  var TOOLBOX =
    '<xml>' +
    '<category name="运动" colour="#4C97FF" secondaryColour="#3373CC">' +
      '<block type="motion_movesteps">' + num('STEPS', 10) + '</block>' +
      '<block type="motion_turnright">' + num('DEGREES', 15) + '</block>' +
      '<block type="motion_turnleft">' + num('DEGREES', 15) + '</block>' +
      '<block type="motion_gotoxy">' + num('X', 0) + num('Y', 0) + '</block>' +
      '<block type="motion_pointindirection">' + num('DIRECTION', 90) + '</block>' +
      '<block type="motion_changexby">' + num('DX', 10) + '</block>' +
      '<block type="motion_setx">' + num('X', 0) + '</block>' +
      '<block type="motion_changeyby">' + num('DY', 10) + '</block>' +
      '<block type="motion_sety">' + num('Y', 0) + '</block>' +
      '<block type="motion_ifonedgebounce"></block>' +
      '<block type="motion_xposition"></block>' +
      '<block type="motion_yposition"></block>' +
      '<block type="motion_direction"></block>' +
    '</category>' +
    '<category name="外观" colour="#9966FF" secondaryColour="#774DCB">' +
      '<block type="looks_sayforsecs">' + txt('MESSAGE', '你好！') + num('SECS', 2) + '</block>' +
      '<block type="looks_say">' + txt('MESSAGE', '你好！') + '</block>' +
      '<block type="looks_thinkforsecs">' + txt('MESSAGE', '嗯…') + num('SECS', 2) + '</block>' +
      '<block type="looks_show"></block>' +
      '<block type="looks_hide"></block>' +
      '<block type="looks_changesizeby">' + num('CHANGE', 10) + '</block>' +
      '<block type="looks_setsizeto">' + num('SIZE', 100) + '</block>' +
      '<block type="looks_nextcostume"></block>' +
    '</category>' +
    '<category name="声音" colour="#CF63CF" secondaryColour="#A63FA6">' +
      '<block type="sound_playuntildone"></block>' +
      '<block type="sound_play"></block>' +
      '<block type="sound_stopallsounds"></block>' +
      '<block type="sound_changevolumeby">' + num('VOLUME', -10) + '</block>' +
      '<block type="sound_setvolumeto">' + num('VOLUME', 100) + '</block>' +
    '</category>' +
    '<category name="事件" colour="#FFBF00" secondaryColour="#CC9900">' +
      '<block type="event_whenflagclicked"></block>' +
      '<block type="event_whenkeypressed"></block>' +
      '<block type="event_whenthisspriteclicked"></block>' +
      '<block type="event_whenbroadcastreceived"></block>' +
      '<block type="event_broadcast"></block>' +
      '<block type="event_broadcastandwait"></block>' +
    '</category>' +
    '<category name="控制" colour="#FFAB19" secondaryColour="#CF8B17">' +
      '<block type="control_wait">' + num('DURATION', 1) + '</block>' +
      '<block type="control_repeat">' + num('TIMES', 10) + '</block>' +
      '<block type="control_forever"></block>' +
      '<block type="control_if"></block>' +
      '<block type="control_if_else"></block>' +
      '<block type="control_wait_until"></block>' +
      '<block type="control_repeat_until"></block>' +
      '<block type="control_stop"></block>' +
      '<block type="control_create_clone_of"></block>' +
      '<block type="control_start_as_clone"></block>' +
      '<block type="control_delete_this_clone"></block>' +
    '</category>' +
    '<category name="侦测" colour="#5CB1D6" secondaryColour="#4089AC">' +
      '<block type="sensing_touchingobject"></block>' +
      '<block type="sensing_distanceto"></block>' +
      '<block type="sensing_askandwait">' + txt('QUESTION', '你叫什么名字？') + '</block>' +
      '<block type="sensing_answer"></block>' +
      '<block type="sensing_keypressed"></block>' +
      '<block type="sensing_mousedown"></block>' +
      '<block type="sensing_mousex"></block>' +
      '<block type="sensing_mousey"></block>' +
      '<block type="sensing_timer"></block>' +
      '<block type="sensing_resettimer"></block>' +
    '</category>' +
    '<category name="运算" colour="#59C059" secondaryColour="#389438">' +
      '<block type="operator_add">' + num('NUM1', 1) + num('NUM2', 1) + '</block>' +
      '<block type="operator_subtract">' + num('NUM1', 1) + num('NUM2', 1) + '</block>' +
      '<block type="operator_multiply">' + num('NUM1', 1) + num('NUM2', 1) + '</block>' +
      '<block type="operator_divide">' + num('NUM1', 1) + num('NUM2', 1) + '</block>' +
      '<block type="operator_random">' + num('FROM', 1) + num('TO', 10) + '</block>' +
      '<block type="operator_gt">' + num('OPERAND1', 50) + num('OPERAND2', 50) + '</block>' +
      '<block type="operator_lt">' + num('OPERAND1', 50) + num('OPERAND2', 50) + '</block>' +
      '<block type="operator_equals">' + num('OPERAND1', 50) + num('OPERAND2', 50) + '</block>' +
      '<block type="operator_and"></block>' +
      '<block type="operator_or"></block>' +
      '<block type="operator_not"></block>' +
      '<block type="operator_join">' + txt('STRING1', '苹果') + txt('STRING2', '香蕉') + '</block>' +
      '<block type="operator_length">' + txt('STRING', 'hello') + '</block>' +
      '<block type="operator_mod">' + num('NUM1', 10) + num('NUM2', 3) + '</block>' +
      '<block type="operator_round">' + num('NUM', 1) + '</block>' +
    '</category>' +
    '<category name="变量" colour="#FF8C1A" secondaryColour="#DB6E00" custom="VARIABLE"></category>' +
    '</xml>';

  /* ============================================================
     应用
     ============================================================ */
  function createScratch(win) {
    var vm = null, renderer = null, workspace = null, Blockly = null;
    var projectName = '未命名项目';
    var editingTargetId = null;
    var destroyFns = [];

    var root = h(
      '<div class="sc">' +
        '<header class="sc-bar">' +
          '<div class="sc-left">' +
            '<button class="sc-btn sc-flag" title="绿旗"><span class="sc-flag-ic"></span></button>' +
            '<button class="sc-btn sc-stop" title="停止"><span class="sc-stop-ic"></span></button>' +
          '</div>' +
          '<div class="sc-title"><b class="sc-name">Scratch</b><span class="sc-sub">scratch-vm 3.0 · 积木编辑器</span></div>' +
          '<div class="sc-right">' +
            '<button class="sc-btn sc-turbo" title="加速模式">加速</button>' +
            '<button class="sc-btn sc-demo" title="重新加载示例">示例</button>' +
            '<button class="sc-btn sc-open" title="打开 .sb3">' + icon('folder', 13) + ' 打开</button>' +
            '<button class="sc-btn sc-save" title="保存为 .sb3">' + icon('save', 13) + ' 保存</button>' +
            '<button class="sc-btn sc-zoom" title="放大舞台">' + icon('maximize', 14) + '</button>' +
          '</div>' +
        '</header>' +
        '<div class="sc-body">' +
          '<div class="sc-editor"><div class="sc-ws"></div></div>' +
          '<aside class="sc-right-pane">' +
            '<div class="sc-stage-wrap">' +
              '<div class="sc-stage-inner"><canvas class="sc-canvas"></canvas></div>' +
              '<div class="sc-boot"><div class="sc-boot-in">' +
                '<div class="sc-boot-ic">' + icon('scratch', 30) + '</div>' +
                '<b class="sc-boot-title">正在装 Scratch 编辑器</b>' +
                '<span class="sc-boot-file">准备中…</span>' +
                '<div class="sc-boot-bar"><i></i></div>' +
              '</div></div>' +
            '</div>' +
            '<div class="sc-sprites-bar">' +
              '<div class="sc-sprites-head">角色 <span class="sc-count">0</span></div>' +
              '<div class="sc-sprites"></div>' +
            '</div>' +
          '</aside>' +
        '</div>' +
        '<footer class="sc-foot"><span class="sc-fps">—</span><span class="sc-stat"></span>' +
          '<span class="sc-tip">拖积木到左边空白处拼脚本 · 点角色切换编辑对象</span></footer>' +
      '</div>');

    var canvas = root.querySelector('.sc-canvas');
    var wsEl = root.querySelector('.sc-ws');
    var boot = root.querySelector('.sc-boot');
    var bootTitle = root.querySelector('.sc-boot-title');
    var bootFile = root.querySelector('.sc-boot-file');
    var bootBar = root.querySelector('.sc-boot-bar i');
    var spritesEl = root.querySelector('.sc-sprites');
    var countEl = root.querySelector('.sc-count');
    var nameEl = root.querySelector('.sc-name');
    var statEl = root.querySelector('.sc-stat');
    var fpsEl = root.querySelector('.sc-fps');

    function bootProgress(pct, label) {
      bootBar.style.width = Math.round(pct * 100) + '%';
      if (label) bootFile.textContent = label;
    }
    function bootFail(msg) {
      bootTitle.textContent = '启动失败';
      bootFile.textContent = msg;
      boot.classList.add('err');
    }
    function bootDone() { boot.classList.add('gone'); }

    /* ---------------- VM ---------------- */
    function initVM() {
      canvas.width = 480;
      canvas.height = 360;
      var VM = ctorOf(global.VirtualMachine, 'VirtualMachine');
      var Storage = ctorOf(global.ScratchStorage, 'ScratchStorage');
      var Renderer = ctorOf(global.ScratchRender, 'Renderer');
      var BitmapAdapter = ctorOf(global.ScratchSVGRenderer, 'BitmapAdapter');
      if (!VM) throw new Error('VirtualMachine 不可用');
      if (!Storage) throw new Error('ScratchStorage 不可用');
      if (!Renderer) throw new Error('Renderer 不可用');

      vm = new VM();
      vm.attachStorage(new Storage());
      renderer = new Renderer(canvas);
      vm.attachRenderer(renderer);
      if (BitmapAdapter) { try { vm.attachV2BitmapAdapter(new BitmapAdapter()); } catch (e) { } }

      vm.setCompatibilityMode(true);
      vm.on('targetsUpdate', refreshSprites);
      vm.on('PROJECT_RUN_START', function () { root.classList.add('running'); });
      vm.on('PROJECT_RUN_STOP', function () { root.classList.remove('running'); });
      vm.on('workspaceUpdate', onWorkspaceUpdate);
      vm.start();
      /* 方便调试与高级操作：window 上挂一份 */
      root.__vm = vm;
      root.__ws = function () { return workspace; };

      setInterval(function () {
        if (!vm || !vm.runtime) return;
        var f = vm.runtime.currentStepTime ? Math.round(1000 / vm.runtime.currentStepTime) : 0;
        fpsEl.textContent = f ? f + ' FPS' : '';
      }, 700);
    }

    /* ---------------- 积木工作区 ---------------- */
    function initBlocks() {
      Blockly = global.Blockly;
      if (!Blockly) throw new Error('Blockly 不可用');
      workspace = Blockly.inject(wsEl, {
        toolbox: TOOLBOX,
        media: MEDIA,
        trashcan: true,
        sounds: false,
        scrollbars: true,
        grid: { spacing: 32, length: 3, colour: '#d6d9e0', snap: true },
        zoom: { controls: true, wheel: true, startScale: 0.72, maxScale: 1.6, minScale: 0.4 },
        move: { scrollbars: true, drag: true, wheel: true }
      });

      workspace.addChangeListener(function (e) {
        if (!vm) return;
        try { if (e.type === Blockly.Events.UI) return; } catch (er) { }
        vm.blockListener(e);
      });
      var flyout = workspace.getFlyout && workspace.getFlyout();
      if (flyout && flyout.getWorkspace) {
        flyout.getWorkspace().addChangeListener(function (e) {
          if (!vm) return;
          vm.flyoutBlockListener(e);
        });
      }
      try { Blockly.svgResize(workspace); } catch (e) { }

      if (global.ResizeObserver) {
        var ro = new ResizeObserver(function () {
          if (!workspace) return;
          try { Blockly.svgResize(workspace); } catch (e) { }
        });
        ro.observe(wsEl);
        destroyFns.push(function () { ro.disconnect(); });
      }
    }

    /* ---------------- 工作区同步 ---------------- */
    function onWorkspaceUpdate(data) {
      if (!workspace || !Blockly || !data || !data.xml) return;
      try {
        Blockly.Events.disable();
        workspace.clear();
        var dom = Blockly.Xml.textToDom(data.xml);
        Blockly.Xml.domToWorkspace(workspace, dom);
      } catch (e) {
        if (global.console) console.warn('workspaceUpdate', e);
      } finally {
        try { Blockly.Events.enable(); } catch (e) { }
      }
    }

    /* ---------------- 角色 ---------------- */
    function refreshSprites() {
      if (!vm) return;
      var targets = (vm.runtime.targets || []).filter(function (t) {
        return !t.isStage && t.isOriginal;
      });
      countEl.textContent = targets.length;
      spritesEl.innerHTML = targets.length ? targets.map(function (t) {
        return '<button class="sc-sprite' + (t.id === editingTargetId ? ' active' : '') + '" data-t="' + esc(t.id) + '">' +
          '<span class="sc-sprite-ic">' + icon('scratch', 15) + '</span>' +
          '<span class="sc-sprite-name">' + esc(t.getName()) + '</span>' +
          '<span class="sc-sprite-xy">' + Math.round(t.x) + ',' + Math.round(t.y) + '</span>' +
        '</button>';
      }).join('') : '<div class="sc-side-empty">还没有角色</div>';
      statEl.textContent = (vm.runtime.threads ? vm.runtime.threads.length : 0) + ' 线程 · ' +
        (vm.runtime.targets ? vm.runtime.targets.length : 0) + ' 对象';
    }

    function selectTarget(id) {
      if (!vm || !id) return;
      editingTargetId = id;
      try { vm.setEditingTarget(id); } catch (e) { }
      refreshSprites();
    }

    /* ---------------- 项目 ---------------- */
    function loadBuffer(buf, name) {
      return vm.loadProject(buf).then(function () {
        projectName = name || '未命名项目';
        nameEl.textContent = projectName;
        win.setTitle(projectName + ' — Scratch');
        var first = (vm.runtime.targets || []).filter(function (t) { return !t.isStage && t.isOriginal; })[0];
        if (first) selectTarget(first.id);
        else refreshSprites();
        return vm.greenFlag();
      });
    }

    function loadDemo() {
      bootTitle.textContent = '正在构建示例项目';
      boot.classList.remove('gone');
      bootBar.style.width = '92%';
      buildDemoSb3().then(function (buf) {
        return loadBuffer(buf, '示例 · 转圈的小球');
      }).then(bootDone).catch(function (e) {
        bootFail((e && e.message) || String(e));
      });
    }

    /* ---------------- 打开 / 保存 ---------------- */
    var picker = document.createElement('input');
    picker.type = 'file';
    picker.accept = '.sb3,.sb2,.json';
    picker.style.display = 'none';
    document.body.appendChild(picker);
    picker.addEventListener('change', function () {
      var f = picker.files && picker.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        loadBuffer(reader.result, f.name.replace(/\.(sb3|sb2|json)$/i, '')).then(function () {
          L.OS.notify('已打开', f.name, 'check');
        }).catch(function (e) {
          L.OS.notify('打开失败', (e && e.message) || String(e), 'alert');
        });
      };
      reader.readAsArrayBuffer(f);
      picker.value = '';
    });
    destroyFns.push(function () { if (picker.parentNode) picker.parentNode.removeChild(picker); });

    function saveProject() {
      if (!vm) return;
      var btn = root.querySelector('.sc-save');
      btn.textContent = '保存中…';
      vm.saveProjectSb3().then(function (blob) {
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = (projectName || 'project').replace(/[\\/:*?"<>|]/g, '_') + '.sb3';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        btn.textContent = '已保存';
        setTimeout(function () { btn.innerHTML = icon('save', 13) + ' 保存'; }, 1400);
        L.OS.notify('已导出 .sb3', a.download, 'check');
      }).catch(function (e) {
        btn.innerHTML = icon('save', 13) + ' 保存';
        L.OS.notify('保存失败', (e && e.message) || String(e), 'alert');
      });
    }

    /* ---------------- 交互 ---------------- */
    root.addEventListener('click', function (e) {
      if (e.target.closest('.sc-flag')) { if (vm) vm.greenFlag(); return; }
      if (e.target.closest('.sc-stop')) { if (vm) vm.stopAll(); return; }
      if (e.target.closest('.sc-demo')) { loadDemo(); return; }
      if (e.target.closest('.sc-open')) { picker.click(); return; }
      if (e.target.closest('.sc-save')) { saveProject(); return; }
      if (e.target.closest('.sc-turbo')) {
        if (!vm) return;
        var on = !root.classList.contains('turbo');
        root.classList.toggle('turbo', on);
        root.querySelector('.sc-turbo').classList.toggle('on', on);
        vm.setTurboMode(on);
        L.OS.notify(on ? '加速模式已开' : '加速模式已关',
          on ? '积木会尽可能快地执行' : '回到 30 FPS', 'activity');
        return;
      }
      if (e.target.closest('.sc-zoom')) {
        root.classList.toggle('big');
        setTimeout(function () {
          if (workspace) { try { Blockly.svgResize(workspace); } catch (er) { } }
        }, 320);
        return;
      }
      var sp = e.target.closest('.sc-sprite');
      if (sp) { selectTarget(sp.dataset.t); }
    });

    /* ---------------- 启动 ---------------- */
    bootProgress(0.02, '正在下载 Scratch 运行时…');
    loadDeps(function (pct, label) { bootProgress(0.05 + pct * 0.82, '正在加载 ' + label); })
      .then(function () {
        bootTitle.textContent = '正在初始化编辑器';
        bootProgress(0.9, 'WebGL 舞台');
        initVM();
        bootProgress(0.96, '积木工作区');
        initBlocks();
        loadDemo();
      })
      .catch(function (e) {
        bootFail((e && e.message) || String(e));
        L.OS.notify('Scratch 启动失败', (e && e.message) || String(e), 'alert');
      });

    return {
      el: root,
      title: 'Scratch',
      destroy: function () {
        destroyFns.forEach(function (f) { try { f(); } catch (e) { } });
        try { if (vm) { vm.stopAll(); vm.quit(); } } catch (e) { }
        try { if (workspace) workspace.dispose(); } catch (e) { }
      }
    };
  }

  apps.scratch = {
    id: 'scratch', name: 'Scratch', en: 'Scratch', icon: 'scratch',
    desc: '积木编辑器 · 真 scratch-vm', category: '开发',
    width: 1200, height: 740, minW: 940, minH: 600,
    dock: true, order: 6, tone: 'amber', create: createScratch
  };
})(window);
