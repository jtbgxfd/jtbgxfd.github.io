/* ==========================================================================
   LumenOS · Dock 自动隐藏
   --------------------------------------------------------------------------
   macOS 风格：窗口盖住 Dock 所在区域（尤其是最大化 / 铺满屏幕）时，Dock 自动
   滑出屏幕底部；窗口移开或全部关闭后自动回来。鼠标移到屏幕底端停留片刻，
   也能临时把 Dock 唤回来。

   判断用的不是 #dock 的实时 rect —— 隐藏后它会 translate 出屏幕，用一个变化的
   rect 去判断遮挡会陷入「隐藏 → 不遮挡 → 显示 → 又遮挡」的抖动。这里按
   offsetWidth/offsetHeight 反推 Dock 的原始位置，与 transform 无关。
   ========================================================================== */
(function (global) {
  'use strict';
  var L = global.Lumen = global.Lumen || {};
  var doc = document;
  var wrap, dock, layer;

  var BOTTOM = 16;     /* 与 CSS #dock-wrap 的 bottom 保持一致 */
  var PAD = 4;         /* 水平 / 垂直判定的小容差 */
  var MIN_OVERLAP = 12; /* 至少压住这么多像素才算「遮挡」，避免擦边就藏 */
  var EDGE = 8;        /* 屏幕最底部热区高度 */
  var PEEK_DELAY = 280;/* 到底端后停留多久才弹出，避免点状态栏时误触 */
  var HIDE_DELAY = 140;/* 离开后收起的缓冲 */

  var enabled = true;
  var hidden = false;
  var peek = false;
  var pending = null;
  var timer = 0;
  var raf = 0;

  function baseRect() {
    var w = dock.offsetWidth || 0, h = dock.offsetHeight || 0;
    var bottom = global.innerHeight - BOTTOM;
    return {
      left: (global.innerWidth - w) / 2 - PAD,
      right: (global.innerWidth + w) / 2 + PAD,
      top: bottom - h - PAD,
      bottom: bottom + PAD
    };
  }

  function liveWindows() {
    return Array.prototype.filter.call(layer.querySelectorAll('.window'), function (el) {
      if (el.classList.contains('minimized') || el.classList.contains('closing') ||
          el.classList.contains('opening') || el.classList.contains('other-workspace')) return false;
      return global.getComputedStyle(el).display !== 'none';
    });
  }

  function isCovered() {
    if (!enabled) return false;
    /* 活动概览里窗口是缩小变淡的缩略图，不该把 Dock 赶走 */
    if (doc.body.classList.contains('overview-open')) return false;
    var d = baseRect();
    return liveWindows().some(function (el) {
      var r = el.getBoundingClientRect();
      if (r.width <= 2 || r.height <= 2) return false;
      if (r.right <= d.left || r.left >= d.right) return false;
      var overlap = Math.min(r.bottom, d.bottom) - Math.max(r.top, d.top);
      return overlap >= MIN_OVERLAP;
    });
  }

  function clearPeek() {
    clearTimeout(timer);
    timer = 0;
    pending = null;
    peek = false;
    if (wrap) wrap.classList.remove('peek');
  }

  function sync() {
    var want = isCovered();
    if (want === hidden) return;
    hidden = want;
    wrap.classList.toggle('autohide', hidden);
    if (!hidden) clearPeek();
  }

  function schedule() {
    if (raf) return;
    raf = global.requestAnimationFrame(function () { raf = 0; sync(); });
  }

  function onMove(e) {
    if (!enabled || !hidden) return;
    var d = baseRect();
    var inZone = e.clientY >= d.top &&
      e.clientX >= d.left - 24 && e.clientX <= d.right + 24;
    var atEdge = e.clientY >= global.innerHeight - EDGE;
    var want = inZone || atEdge;
    if (want === pending) return;
    pending = want;
    clearTimeout(timer);
    timer = global.setTimeout(function () {
      timer = 0;
      if (!hidden || !enabled) return;
      peek = pending;
      wrap.classList.toggle('peek', peek);
    }, want ? PEEK_DELAY : HIDE_DELAY);
  }

  function setEnabled(v) {
    enabled = v !== false;
    if (!enabled) {
      hidden = false;
      wrap.classList.remove('autohide');
      clearPeek();
    } else schedule();
  }

  function init() {
    wrap = doc.getElementById('dock-wrap');
    dock = doc.getElementById('dock');
    layer = doc.getElementById('windows-layer');
    if (!wrap || !dock || !layer) return;

    /* 只关心窗口节点本身：Monaco 之类后代节点的 class 每帧都在变，
       若把它们也算进来，打字时会白白触发重算。 */
    var mo = new MutationObserver(function (records) {
      for (var i = 0; i < records.length; i++) {
        var r = records[i];
        if (r.type === 'childList' && (r.target === layer || r.target === dock)) { schedule(); return; }
        if (r.type === 'attributes' && r.target === doc.body) { schedule(); return; }
        if (r.type === 'attributes' && r.target.classList &&
            r.target.classList.contains('window')) { schedule(); return; }
      }
    });
    mo.observe(layer, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
    mo.observe(dock, { childList: true });
    mo.observe(doc.body, { attributes: true, attributeFilter: ['class'] });

    global.addEventListener('resize', schedule, { passive: true });
    doc.addEventListener('mousemove', onMove, { passive: true });
    /* 拖拽 / 缩放结束、切换标签之后兜底再算一次 */
    doc.addEventListener('mouseup', schedule, { passive: true });
    doc.addEventListener('click', schedule, { passive: true });

    setEnabled(L.OS && L.OS.state ? L.OS.state.dockAutoHide !== false : true);
    if (L.OS && L.OS.onStateChange) {
      L.OS.onStateChange(function () {
        setEnabled(L.OS.state.dockAutoHide !== false);
      });
    }
    schedule();

    L.DockAutoHide = {
      enabled: function () { return enabled; },
      hidden: function () { return hidden; },
      peek: function () { return peek; },
      sync: schedule
    };
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
