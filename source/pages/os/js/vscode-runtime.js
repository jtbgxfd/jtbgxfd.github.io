/* LumenOS · 本地工具链运行时
   ——— 真的把解释器下载到浏览器，装进 Cache Storage，之后本地执行 ——— */
(function (global) {
  'use strict';
  var L = global.Lumen || (global.Lumen = {});

  var CACHE = 'lumen-toolchain-v1';
  var META_KEY = 'lumenos.runtime.installed.v1';

  var DEFS = {
    py: {
      id: 'py', name: 'CPython', ver: '3.12.1', mode: 'local', approx: 17.4,
      base: 'https://cdn.jsdelivr.net/pyodide/v0.26.2/full/',
      files: ['pyodide.js', 'pyodide.asm.js', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json'],
      desc: '真正的 CPython 解释器，编译成 WebAssembly'
    },
    js: {
      id: 'js', name: 'JavaScript', ver: 'V8 (内置)', mode: 'local', approx: 0,
      files: [], desc: '浏览器内置引擎，离线可用'
    }
  };

  var pyInstance = null, pyLoading = null, pyFetchPatched = false;

  /* ---------------- 元数据 ---------------- */
  function meta() {
    try { return JSON.parse(localStorage.getItem(META_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function mark(id, on) {
    var m = meta();
    if (on) m[id] = { at: Date.now() }; else delete m[id];
    try { localStorage.setItem(META_KEY, JSON.stringify(m)); } catch (e) { }
  }
  function isInstalled(id) {
    if (id === 'js') return true;
    return !!meta()[id];
  }
  function def(id) { return DEFS[id] || null; }
  function isLocal(id) { return !!(DEFS[id] && DEFS[id].mode === 'local'); }

  /* ---------------- 带进度下载 ---------------- */
  function fetchBuf(url, onChunk) {
    return fetch(url, { mode: 'cors' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status + ' · ' + url);
      var len = Number(r.headers.get('content-length') || 0);
      if (!r.body || !r.body.getReader) {
        return r.arrayBuffer().then(function (b) { onChunk && onChunk(b.byteLength); return b; });
      }
      var reader = r.body.getReader(), chunks = [], got = 0;
      function pump() {
        return reader.read().then(function (step) {
          if (step.done) {
            var out = new Uint8Array(got), off = 0;
            for (var i = 0; i < chunks.length; i++) { out.set(chunks[i], off); off += chunks[i].length; }
            return out.buffer;
          }
          chunks.push(step.value);
          got += step.value.length;
          onChunk && onChunk(step.value.length);
          return pump();
        });
      }
      return pump();
    });
  }

  function mime(name) {
    if (/\.wasm$/.test(name)) return 'application/wasm';
    if (/\.zip$/.test(name)) return 'application/zip';
    if (/\.json$/.test(name)) return 'application/json';
    return 'text/javascript';
  }

  function putCache(url, buf, name) {
    if (!global.caches) return Promise.resolve(false);
    return caches.open(CACHE).then(function (c) {
      return c.put(url, new Response(buf, {
        headers: { 'Content-Type': mime(name), 'Content-Length': String(buf.byteLength) }
      })).then(function () { return true; });
    }).catch(function () { return false; });
  }

  /* ---------------- 安装 ---------------- */
  function install(id, onProgress) {
    var d = DEFS[id];
    if (!d) return Promise.reject(new Error('未知运行时: ' + id));
    if (!d.files.length) { mark(id, true); return Promise.resolve({ files: 0, bytes: 0 }); }

    var urls = d.files.map(function (f) { return d.base + f; });
    /* CDN 的 content-length 是压缩后体积，写进内存的是解压后，
       所以分母用预估值，进度条不会早早跑满 */
    var totalBytes = Math.round((d.approx || 0) * 1048576);
    var doneBytes = 0;
    var i = 0;
    onProgress && onProgress({ phase: 'size', totalBytes: totalBytes, doneBytes: 0, file: '' });

    return Promise.resolve().then(function () {
      function next() {
        if (i >= urls.length) {
          mark(id, true);
          return { files: urls.length, bytes: doneBytes };
        }
        var idx = i++;
        var url = urls[idx], name = d.files[idx];
        onProgress && onProgress({ phase: 'file', file: name, index: idx + 1, count: urls.length, doneBytes: doneBytes, totalBytes: totalBytes });
        return fetchBuf(url, function (n) {
          doneBytes += n;
          onProgress && onProgress({
            phase: 'download', file: name, index: idx + 1, count: urls.length,
            doneBytes: doneBytes, totalBytes: Math.max(totalBytes, doneBytes)
          });
        }).then(function (buf) {
          return putCache(url, buf, name);
        }).then(next);
      }
      return next();
    });
  }

  function remove(id) {
    var d = DEFS[id];
    mark(id, false);
    if (!d || !d.files.length || !global.caches) return Promise.resolve();
    return caches.open(CACHE).then(function (c) {
      return Promise.all(d.files.map(function (f) { return c.delete(d.base + f).catch(function () { }); }));
    }).catch(function () { });
  }

  /* ---------------- 离线：加载期间优先走 Cache ---------------- */
  function withCache(fn) {
    if (!global.caches || pyFetchPatched) return Promise.resolve().then(fn);
    var orig = global.fetch;
    pyFetchPatched = true;
    global.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : (input && input.url) || String(input);
      return caches.match(url).then(function (hit) {
        if (hit) return hit;
        return orig.call(global, input, init);
      }).catch(function () { return orig.call(global, input, init); });
    };
    function restore() { global.fetch = orig; pyFetchPatched = false; }
    return Promise.resolve().then(fn).then(function (v) { restore(); return v; },
      function (e) { restore(); throw e; });
  }

  /* ---------------- CPython ---------------- */
  function loadPython() {
    if (pyInstance) return Promise.resolve(pyInstance);
    if (pyLoading) return pyLoading;
    var d = DEFS.py;
    pyLoading = new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = d.base + 'pyodide.js';
      s.onload = function () {
        withCache(function () {
          return loadPyodide({ indexURL: d.base, stdout: function () { }, stderr: function () { } });
        }).then(function (py) {
          pyInstance = py;
          pyLoading = null;
          res(py);
        }, function (e) {
          pyLoading = null;
          rej(new Error('CPython 启动失败：' + (e && e.message ? e.message : e) +
            '（若是首次使用，请保持网络畅通以下载解释器）'));
        });
      };
      s.onerror = function () {
        pyLoading = null;
        rej(new Error('无法加载 CPython 脚本，请检查网络'));
      };
      document.head.appendChild(s);
    });
    return pyLoading;
  }

  function cleanTrace(e) {
    var m = String((e && e.message) || e);
    m = m.replace(/^PythonError:\s*/, '');
    var lines = m.split('\n'), out = [], skipNext = false;
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i];
      if (/File "\/lib\/python312\.zip|_pyodide\/_base\.py|File "<exec>"/.test(l)) { skipNext = true; continue; }
      if (skipNext && /^\s{3,}\S/.test(l)) { skipNext = false; continue; }
      skipNext = false;
      out.push(l);
    }
    return out.join('\n').trim();
  }

  function runPython(code, filename) {
    return loadPython().then(function (py) {
      var out = '', err = '';
      py.setStdout({ batched: function (s) { out += s + '\n'; } });
      py.setStderr({ batched: function (s) { err += s + '\n'; } });
      if (py.setStdin) py.setStdin({ stdin: function () { return ''; } });
      var t0 = Date.now();
      var tb = '';
      var fn = filename || 'main.py';
      var wrapper =
        'import sys as __sys, traceback as __tb\n' +
        '__sys.argv = [' + JSON.stringify(fn) + ']\n' +
        'try:\n' +
        '    exec(compile(' + JSON.stringify(code) + ', ' + JSON.stringify(fn) + ', "exec"), globals())\n' +
        'except SystemExit:\n' +
        '    pass\n' +
        'except BaseException:\n' +
        '    __tb.print_exc()\n';
      try {
        py.runPython(wrapper);
      } catch (e) {
        tb = cleanTrace(e);
      }
      if (err.indexOf('Traceback') >= 0) { tb = cleanTrace(err); err = ''; }
      return {
        compilerError: tb,
        programOutput: out,
        programError: err,
        ms: Date.now() - t0,
        local: true
      };
    });
  }

  /* ---------------- JavaScript（Worker 沙箱） ---------------- */
  function runJS(code, filename) {
    var pre = 'var __buf=[];' +
      'function __f(x){try{if(x===null)return "null";if(x===undefined)return "undefined";' +
      'if(typeof x==="object"){if(Array.isArray(x))return "["+x.map(__f).join(", ")+"]";' +
      'return JSON.stringify(x)}return String(x)}catch(e){return String(x)}}' +
      'function __l(a){var s=[];for(var i=0;i<a.length;i++)s.push(__f(a[i]));__buf.push(s.join(" "))}' +
      'self.console={log:function(){__l(arguments)},info:function(){__l(arguments)},' +
      'warn:function(){__l(arguments)},error:function(){__l(arguments)},debug:function(){__l(arguments)}};' +
      'self.print=function(){__l(arguments)};';
    var src = pre + '\ntry{\n' + code + '\n}catch(e){__buf.push("Uncaught " + (e && e.stack ? e.stack : e));}\n' +
      'self.postMessage(__buf.join("\\n"));';
    var t0 = Date.now();
    return new Promise(function (res) {
      var url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      var w;
      try { w = new Worker(url); } catch (e) {
        res({ compilerError: '无法创建执行沙箱: ' + e.message, programOutput: '', ms: 0, local: true });
        return;
      }
      var done = false;
      var timer = setTimeout(function () {
        if (done) return; done = true;
        try { w.terminate(); } catch (e) { }
        res({ compilerError: '执行超时（超过 5 秒，已强制终止）', programOutput: '', ms: Date.now() - t0, local: true });
      }, 5000);
      w.onmessage = function (e) {
        if (done) return; done = true;
        clearTimeout(timer);
        try { w.terminate(); } catch (er) { }
        res({ programOutput: String(e.data || ''), compilerError: '', ms: Date.now() - t0, local: true });
      };
      w.onerror = function (e) {
        if (done) return; done = true;
        clearTimeout(timer);
        try { w.terminate(); } catch (er) { }
        res({ compilerError: 'Uncaught ' + (e.message || '脚本错误'), programOutput: '', ms: Date.now() - t0, local: true });
      };
    });
  }

  /* ---------------- 对外 ---------------- */
  L.VSRuntime = {
    DEFS: DEFS,
    def: def,
    isLocal: isLocal,
    isInstalled: isInstalled,
    installedIds: function () {
      return Object.keys(DEFS).filter(function (k) { return isInstalled(k) && DEFS[k].files.length; });
    },
    approxBytes: function (id) {
      var d = DEFS[id];
      return d ? Math.round((d.approx || 0) * 1048576) : 0;
    },
    install: install,
    remove: remove,
    preload: loadPython,
    warmed: function () { return !!pyInstance; },
    run: function (lang, code, filename) {
      if (lang === 'py') return runPython(code, filename);
      if (lang === 'js') return runJS(code, filename);
      return Promise.reject(new Error('没有为 ' + lang + ' 提供本地运行时'));
    },
    async: true
  };
})(window);
