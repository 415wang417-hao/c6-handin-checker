/**
 * 通用 UI 工具：选择器、提示条、剪贴板、下载、极简 Markdown 渲染
 * 不引入任何框架——页面只有三屏，手写更可控、更快。
 */
(function (global) {
  'use strict';

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  let toastTimer = null;
  function toast(msg, type) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.className = 'toast show' + (type === 'error' ? ' err' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.className = 'toast' + (type === 'error' ? ' err' : '');
    }, type === 'error' ? 4600 : 2400);
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (err) {
      return false;
    }
  }

  function download(filename, text, mime) {
    const blob = new Blob([text], { type: (mime || 'text/markdown') + ';charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function debounce(fn, wait) {
    let t = null;
    return function () {
      const args = arguments;
      clearTimeout(t);
      t = setTimeout(() => fn.apply(null, args), wait);
    };
  }

  /**
   * 极简 Markdown → HTML。
   * 先整体转义，再做受控替换：模型输出永远只当文本，不当代码执行。
   */
  function renderMarkdown(src) {
    if (!src) return '';
    const lines = String(src).replace(/\r\n/g, '\n').split('\n');
    const out = [];
    let inCode = false, inList = null, inTable = false;

    const inline = (t) => escapeHtml(t)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\[\[([^\]]+)\]\]/g, '<mark>［$1］</mark>')
      .replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<em>$2</em>');

    const closeList = () => { if (inList) { out.push('</' + inList + '>'); inList = null; } };
    const closeTable = () => { if (inTable) { out.push('</tbody></table>'); inTable = false; } };

    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i];
      if (/^```/.test(raw.trim())) {
        closeList(); closeTable();
        if (inCode) { out.push('</code></pre>'); inCode = false; }
        else { out.push('<pre><code>'); inCode = true; }
        continue;
      }
      if (inCode) { out.push(escapeHtml(raw)); continue; }

      const line = raw.trim();
      if (!line) { closeList(); closeTable(); continue; }

      const h = line.match(/^(#{1,4})\s+(.*)$/);
      if (h) {
        closeList(); closeTable();
        const lvl = Math.min(h[1].length, 3);
        out.push('<h' + lvl + '>' + inline(h[2]) + '</h' + lvl + '>');
        continue;
      }
      if (/^>\s?/.test(line)) {
        closeList(); closeTable();
        out.push('<blockquote>' + inline(line.replace(/^>\s?/, '')) + '</blockquote>');
        continue;
      }
      // 表格
      if (/^\|/.test(line)) {
        closeList();
        const cells = line.split('|').slice(1, -1).map((c) => c.trim());
        if (!inTable) { out.push('<table><tbody>'); inTable = true; }
        if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue; // 分隔行
        out.push('<tr>' + cells.map((c) => '<td>' + inline(c) + '</td>').join('') + '</tr>');
        continue;
      } else { closeTable(); }

      const ul = line.match(/^[-*+]\s+(.*)$/);
      const ol = line.match(/^(\d+)[.)]\s+(.*)$/);
      if (ul || ol) {
        const kind = ul ? 'ul' : 'ol';
        if (inList !== kind) { closeList(); out.push('<' + kind + '>'); inList = kind; }
        out.push('<li>' + inline(ul ? ul[1] : ol[2]) + '</li>');
        continue;
      }
      closeList();
      out.push('<p>' + inline(line) + '</p>');
    }
    closeList(); closeTable();
    if (inCode) out.push('</code></pre>');
    return out.join('\n');
  }

  /**
   * 流式输出期间用的「半成品净化」：把 Markdown 记号去掉，
   * 避免用户看到满屏 ** 和 ### ；流式结束后再整体转成排版过的 HTML。
   */
  function plainize(md) {
    return String(md || '')
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/^\s*>\s?/gm, '')
      .replace(/\*\*|__|`{1,3}|~~/g, '');
  }

  global.UI = { $, $$, escapeHtml, toast, copyText, download, debounce, renderMarkdown, plainize };
})(window);
