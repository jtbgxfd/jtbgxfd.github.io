/* LumenOS · 轻量 Markdown 渲染器
   支持：标题 / 粗斜体 / 删除线 / 行内代码 / 代码块 / 引用 / 有序无序列表 /
        任务列表 / 表格 / 分割线 / 链接 / 图片占位。
   全部输出经过 HTML 转义，不执行原始 HTML。 */
(function (global) {
  'use strict';
  var L = global.Lumen || (global.Lumen = {});

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function inline(text) {
    var s = esc(text);
    var codes = [];
    s = s.replace(/`([^`]+)`/g, function (m, c) {
      codes.push(c);
      return '\u0000C' + (codes.length - 1) + '\u0000';
    });
    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g, function (m, alt, src) {
      return '<span class="md-image">' + (alt || '图片') + '<i>' + esc(src) + '</i></span>';
    });
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)[^)]*\)/g, function (m, txt, href) {
      return '<a class="md-link" data-href="' + href + '">' + txt + '</a>';
    });
    s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a class="md-link" data-href="$2">$2</a>');
    s = s.replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/__([^_]+)__/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*\w])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    s = s.replace(/(^|[^_\w])_([^_\n]+)_/g, '$1<em>$2</em>');
    s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
    s = s.replace(/\u0000C(\d+)\u0000/g, function (m, i) { return '<code>' + codes[+i] + '</code>'; });
    return s.replace(/\n/g, '<br>');
  }

  function splitRow(line) {
    return line.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|').map(function (s) { return s.trim(); });
  }

  function listBlock(lines, start, baseIndent, toc) {
    var first = lines[start].match(/^\s*([-*+]|\d+\.)\s+/);
    var ordered = /\d+\./.test(first[1]);
    var tag = ordered ? 'ol' : 'ul';
    var out = '<' + tag + '>';
    var i = start;
    while (i < lines.length) {
      var m = lines[i].match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
      if (!m) break;
      var ind = m[1].length;
      if (ind < baseIndent) break;
      if (ind > baseIndent) {
        var sub = listBlock(lines, i, ind, toc);
        if (sub.i <= i) break;
        out = out.replace(/<\/li>$/, sub.html + '</li>');
        i = sub.i;
        continue;
      }
      var txt = m[3];
      var cls = '', check = '';
      var task = txt.match(/^\[([ xX])\]\s+(.*)$/);
      if (task) {
        var done = task[1] !== ' ';
        cls = ' class="md-task' + (done ? ' done' : '') + '"';
        check = '<span class="md-check">' + (done ? '✓' : '') + '</span>';
        txt = task[2];
      }
      out += '<li' + cls + '>' + check + inline(txt);
      i++;
      while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*([-*+]|\d+\.)\s+/.test(lines[i])) {
        out += ' ' + inline(lines[i].trim()); i++;
      }
      out += '</li>';
    }
    out += '</' + tag + '>';
    return { html: out, i: i };
  }

  function parse(src) {
    var lines = String(src == null ? '' : src).replace(/\r\n?/g, '\n').split('\n');
    var html = [], toc = [], i = 0, hid = 0;
    while (i < lines.length) {
      var line = lines[i];
      if (/^\s*$/.test(line)) { i++; continue; }

      var fence = line.match(/^\s*```\s*([\w+-]*)\s*$/);
      if (fence) {
        i++;
        var buf = [];
        while (i < lines.length && !/^\s*```/.test(lines[i])) { buf.push(lines[i]); i++; }
        i++;
        html.push('<pre class="md-code"><span class="md-code-lang">' + (fence[1] || 'text') + '</span><code>' +
          esc(buf.join('\n')) + '</code></pre>');
        continue;
      }

      var head = line.match(/^(#{1,6})\s+(.*)$/);
      if (head) {
        var lv = head[1].length, txt = head[2].trim();
        hid++;
        toc.push({ level: lv, text: txt.replace(/[*_`~]/g, ''), id: 'md-h' + hid });
        html.push('<h' + lv + ' id="md-h' + hid + '" class="md-h' + lv + '">' + inline(txt) + '</h' + lv + '>');
        i++; continue;
      }

      if (/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(line)) { html.push('<hr>'); i++; continue; }

      if (/^\s*>\s?/.test(line)) {
        var q = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          q.push(lines[i].replace(/^\s*>\s?/, '')); i++;
        }
        html.push('<blockquote>' + parse(q.join('\n')).html + '</blockquote>');
        continue;
      }

      if (/\|/.test(line) && i + 1 < lines.length && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1])) {
        var headCells = splitRow(line);
        i += 2;
        var rows = [];
        while (i < lines.length && /\|/.test(lines[i]) && lines[i].trim()) { rows.push(splitRow(lines[i])); i++; }
        html.push('<div class="md-table-wrap"><table><thead><tr>' +
          headCells.map(function (c) { return '<th>' + inline(c) + '</th>'; }).join('') +
          '</tr></thead><tbody>' + rows.map(function (r) {
            return '<tr>' + r.map(function (c) { return '<td>' + inline(c) + '</td>'; }).join('') + '</tr>';
          }).join('') + '</tbody></table></div>');
        continue;
      }

      if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
        var res = listBlock(lines, i, line.match(/^(\s*)/)[1].length, toc);
        html.push(res.html);
        i = res.i > i ? res.i : i + 1;
        continue;
      }

      var p = [];
      while (i < lines.length && !/^\s*$/.test(lines[i]) &&
        !/^(#{1,6}\s|\s*```|\s*>|\s*([-*+]|\d+\.)\s+)/.test(lines[i])) {
        p.push(lines[i]); i++;
      }
      if (p.length) html.push('<p>' + inline(p.join('\n')) + '</p>');
      else i++;
    }
    return { html: html.join('\n'), toc: toc };
  }

  L.MD = { parse: parse, inline: inline, esc: esc };
  L.renderMarkdown = function (src) { return parse(src).html; };
})(window);
