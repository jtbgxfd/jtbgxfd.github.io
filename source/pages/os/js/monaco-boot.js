/* ==========================================================================
   Monaco Editor 加载器
   Monaco 是 VS Code 的编辑器内核（MIT），这里按需从 CDN 载入 AMD 构建。
   Worker 用 blob 代理，避开跨域 Worker 限制，也让 file:// 下能跑。
   ========================================================================== */
(function (global) {
  'use strict';

  var L = global.Lumen = global.Lumen || {};
  var VERSION = '0.52.2';
  var ROOT = 'https://cdn.jsdelivr.net/npm/monaco-editor@' + VERSION + '/min';
  var BASE = ROOT + '/vs';
  var loading = null;

  function load() {
    if (global.monaco && global.monaco.editor) return Promise.resolve(global.monaco);
    if (loading) return loading;

    loading = new Promise(function (resolve, reject) {
      var workerUrl = null;
      try {
        /* Worker 里的 baseUrl 必须是 min/ —— workerMain.js 自己会再拼上 vs/，
           若这里写成 min/vs 就会变成 .../vs/vs/language/... 而 404。 */
        var src = "self.MonacoEnvironment={baseUrl:'" + ROOT + "/'};" +
                  "importScripts('" + BASE + "/base/worker/workerMain.js');";
        workerUrl = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      } catch (e) { workerUrl = null; }

      global.MonacoEnvironment = {
        baseUrl: ROOT + '/',
        getWorkerUrl: function () { return workerUrl; }
      };

      var s = document.createElement('script');
      s.src = BASE + '/loader.js';
      s.async = true;
      s.onload = function () {
        var req = global.require;
        if (!req || !req.config) { reject(new Error('AMD loader 没有就绪')); return; }
        req.config({ paths: { vs: BASE } });
        req(['vs/editor/editor.main'], function () {
          if (!global.monaco || !global.monaco.editor) { reject(new Error('Monaco 初始化失败')); return; }
          resolve(global.monaco);
        }, function (err) {
          reject(new Error('Monaco 模块加载失败：' + (err && err.message ? err.message : err)));
        });
      };
      s.onerror = function () { reject(new Error('无法下载 Monaco（需要联网，约 4 MB）')); };
      document.head.appendChild(s);
    });

    loading.catch(function () { loading = null; });
    return loading;
  }

  L.Monaco = { load: load, base: BASE, version: VERSION };
})(window);
