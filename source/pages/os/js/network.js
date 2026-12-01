/* LumenOS · 网络状态（真实数据）+ 网络面板应用
   数据来自浏览器真实暴露的 navigator.onLine 与 Network Information API，
   不伪造 SSID / 密码 / 网络列表。 */
(function (global) {
  'use strict';
  var L = global.Lumen;
  var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection || null;
  var listeners = [];

  function snapshot() {
    var online = navigator.onLine !== false;
    return {
      online: online,
      type: conn && conn.type ? conn.type : '',
      effectiveType: conn && conn.effectiveType ? conn.effectiveType : '',
      downlink: conn && typeof conn.downlink === 'number' ? conn.downlink : null,
      rtt: conn && typeof conn.rtt === 'number' ? conn.rtt : null,
      saveData: conn && typeof conn.saveData === 'boolean' ? conn.saveData : null,
      supported: !!conn,
      protocol: global.location.protocol,
      origin: global.location.origin || (global.location.protocol + '//' + global.location.host),
      secure: !!global.isSecureContext,
      ua: navigator.userAgent
    };
  }
  function label(t) {
    var m = { wifi: 'Wi-Fi', cellular: '蜂窝网络', ethernet: '以太网', bluetooth: '蓝牙',
      wimax: 'WiMAX', none: '无连接', other: '其他', unknown: '未知' };
    return m[t] || '';
  }
  function emit() {
    var s = snapshot();
    listeners.forEach(function (f) { try { f(s); } catch (e) { /* noop */ } });
  }
  global.addEventListener('online', emit);
  global.addEventListener('offline', emit);
  if (conn && conn.addEventListener) {
    try { conn.addEventListener('change', emit); } catch (e) { /* 某些浏览器不支持 */ }
  }

  function probe() {
    if (global.location.protocol === 'file:') {
      return Promise.resolve({ ok: navigator.onLine, ms: null, note: 'file:// 页面无法发起同源请求，已改用 navigator.onLine 判断' });
    }
    var t0 = performance.now();
    return fetch(global.location.href, { method: 'HEAD', cache: 'no-store' })
      .then(function (r) {
        return { ok: r.ok || r.status === 0, ms: Math.round(performance.now() - t0), status: r.status };
      })
      .catch(function (e) {
        return { ok: false, ms: Math.round(performance.now() - t0), error: e.message };
      });
  }

  L.Net = {
    snapshot: snapshot, label: label, probe: probe,
    onChange: function (fn) {
      listeners.push(fn);
      return function () { var i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); };
    }
  };

  /* ---------------- 网络面板应用 ---------------- */
  function createNetwork(win) {
    var log = [];
    var lastOnline = true;
    var busy = false;

    var root = L.ui.h('<div class="nw">' +
      '<div class="nw-hero"><span class="nw-badge"></span>' +
        '<div class="nw-hero-text"><h1>正在读取网络状态…</h1><p>数据来自浏览器实时上报</p></div>' +
        '<span class="nw-live"><i></i>实时</span></div>' +
      '<div class="nw-grid">' +
        '<div class="nw-card"><span>在线状态</span><b data-f="online">—</b></div>' +
        '<div class="nw-card"><span>连接类型</span><b data-f="type">—</b></div>' +
        '<div class="nw-card"><span>有效连接类型</span><b data-f="eff">—</b></div>' +
        '<div class="nw-card"><span>下行带宽估算</span><b data-f="down">—</b></div>' +
        '<div class="nw-card"><span>往返延迟 RTT</span><b data-f="rtt">—</b></div>' +
        '<div class="nw-card"><span>省流量模式</span><b data-f="save">—</b></div>' +
      '</div>' +
      '<div class="nw-row">' +
        '<button class="st-btn" data-act="refresh"></button>' +
        '<button class="st-btn" data-act="probe"></button>' +
        '<button class="st-btn" data-act="settings"></button>' +
      '</div>' +
      '<div class="nw-result hidden"></div>' +
      '<div class="nw-note"><span class="nw-note-ic"></span><div>' +
        '<b>为什么这里看不到邻居的 Wi-Fi 列表？</b><br>' +
        '浏览器沙箱出于隐私与安全考虑，<b>不允许网页枚举 SSID、读取密码或开关无线网卡</b>。' +
        '本面板展示的是浏览器真实暴露的设备网络状态（在线状态、连接类型、带宽估算、RTT），这些值由操作系统上报、随网络变化实时更新，并非模拟数据。' +
        '若要真正扫描/连接 Wi-Fi，需要桌面端原生权限（Electron、Tauri 或系统网络管理 API）。' +
      '</div></div>' +
      '<div class="nw-log"><div class="nw-log-head">网络事件日志</div><div class="nw-log-list"></div></div>' +
      '</div>');

    var badge = root.querySelector('.nw-badge');
    var hero = root.querySelector('.nw-hero');
    var title = root.querySelector('.nw-hero-text h1');
    var sub = root.querySelector('.nw-hero-text p');
    var list = root.querySelector('.nw-log-list');
    var result = root.querySelector('.nw-result');

    badge.innerHTML = L.icon('wifi', 26);
    root.querySelector('[data-act="refresh"]').innerHTML = L.icon('refresh', 16) + ' 重新检测';
    root.querySelector('[data-act="probe"]').innerHTML = L.icon('activity', 16) + ' 连通性测试';
    root.querySelector('[data-act="settings"]').innerHTML = L.icon('settings', 16) + ' 系统设置';
    root.querySelector('.nw-note-ic').innerHTML = L.icon('info', 18);

    function addLog(text) {
      var d = new Date();
      log.unshift({ t: String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ':' + String(d.getSeconds()).padStart(2, '0'), text: text });
      if (log.length > 12) log.pop();
      list.innerHTML = log.map(function (l) {
        return '<div class="nw-log-item"><time>' + l.t + '</time><span>' + L.ui.esc(l.text) + '</span></div>';
      }).join('');
    }

    function render() {
      var s = L.Net.snapshot();
      var typeName = L.Net.label(s.type) || (s.online ? '未公开' : '无连接');
      title.textContent = s.online ? '已连接到网络' : '当前处于离线状态';
      sub.textContent = s.online
        ? (L.Net.label(s.type) || '浏览器未公开连接类型') + (s.effectiveType ? ' · 有效类型 ' + s.effectiveType : '')
        : '浏览器报告 navigator.onLine = false';
      hero.classList.toggle('off', !s.online);
      badge.innerHTML = L.icon(s.online ? 'wifi' : 'wifi-off', 26);
      var set = function (k, v) { var el = root.querySelector('[data-f="' + k + '"]'); if (el) el.textContent = v; };
      set('online', s.online ? '已连接' : '离线');
      set('type', typeName);
      set('eff', s.effectiveType || '未公开');
      set('down', s.downlink === null ? '未公开' : (s.downlink >= 1 ? s.downlink.toFixed(1) + ' Mb/s' : Math.round(s.downlink * 1000) + ' Kb/s'));
      set('rtt', s.rtt === null ? '未公开' : s.rtt + ' ms');
      set('save', s.saveData === null ? '未公开' : (s.saveData ? '已开启' : '关闭'));
      win.setTitle('网络 · ' + (s.online ? '已连接' : '离线'));
      if (s.online !== lastOnline) {
        addLog(s.online ? '网络已恢复（online 事件）' : '网络已断开（offline 事件）');
        lastOnline = s.online;
      }
    }

    root.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]'); if (!b) return;
      var act = b.dataset.act;
      if (act === 'refresh') { render(); addLog('手动重新检测网络状态'); L.OS.notify('已重新检测', navigator.onLine ? '当前在线' : '当前离线', 'refresh'); }
      else if (act === 'settings') L.OS.openApp('settings', { section: 'system' });
      else if (act === 'probe') {
        if (busy) return;
        busy = true;
        result.classList.remove('hidden');
        result.innerHTML = '<span class="nw-spin"></span> 正在测试真实连通性…';
        L.Net.probe().then(function (r) {
          busy = false;
          var ok = r.ok;
          result.className = 'nw-result ' + (ok ? 'ok' : 'bad');
          result.innerHTML = L.icon(ok ? 'check' : 'alert', 17) + '<div><b>' + (ok ? '连通性正常' : '无法连通') + '</b><span>' +
            (r.ms === null ? L.ui.esc(r.note || '') : '真实请求耗时 ' + r.ms + ' ms' + (r.status ? ' · HTTP ' + r.status : '')) +
            '</span></div>';
          addLog('连通性测试：' + (ok ? '正常' : '失败') + (r.ms === null ? '' : '（' + r.ms + ' ms）'));
        });
      }
    });

    var unsub = L.Net.onChange(function () { render(); });
    lastOnline = L.Net.snapshot().online;
    addLog('网络监视已启动 · ' + (L.Net.snapshot().online ? '在线' : '离线'));
    render();
    return { el: root, title: '网络', destroy: unsub };
  }

  Object.assign(L.apps, {
    network: {
      id: 'network', name: '网络', en: 'Network', icon: 'wifi',
      desc: '真实连接状态与网络信息', category: '系统',
      width: 760, height: 600, minW: 560, minH: 420, dock: false, order: 10, create: createNetwork
    }
  });
})(window);
