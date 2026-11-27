/**
 * 判决书的解析与渲染
 * ---------------------------------------------------------------
 * 模型返回的是 JSON 字符串，可能带代码块围栏、尾逗号、被截断。
 * 这里做三件事：尽力解析 → 校正字段 → 渲染成页面 / Markdown。
 */
(function (global) {
  'use strict';

  const { $, escapeHtml } = global.UI;

  /* ---------------- 解析 ---------------- */

  /** 修一下常见的 JSON 毛病，而不是直接报错 */
  function repair(raw) {
    let s = String(raw || '').trim();
    s = s.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    const start = s.indexOf('{');
    if (start > 0) s = s.slice(start);
    const end = s.lastIndexOf('}');
    if (end >= 0) s = s.slice(0, end + 1);
    s = s.replace(/,\s*([}\]])/g, '$1');      // 尾逗号
    s = s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' '); // 控制字符
    return s;
  }

  function parse(raw) {
    let data = null;
    try {
      data = JSON.parse(repair(raw));
    } catch (err) {
      throw new Error('PARSE_FAILED');
    }
    return normalize(data);
  }

  function num(v, fallback) {
    const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[^\d.-]/g, ''));
    return Number.isFinite(n) ? n : fallback;
  }

  function str(v, fallback) {
    if (typeof v === 'string' && v.trim()) return v.trim();
    if (v == null) return fallback || '';
    return String(v);
  }

  function gradeOf(score) {
    if (score >= 90) return { grade: 'A+', cls: 'g-a', note: '这个可以直接交' };
    if (score >= 80) return { grade: 'A', cls: 'g-a', note: '小修就能交' };
    if (score >= 70) return { grade: 'B', cls: 'g-b', note: '有明显短板，还差一口气' };
    if (score >= 60) return { grade: 'C', cls: 'g-c', note: '关键部分得重做' };
    return { grade: 'D', cls: 'g-d', note: '现在交等于白做' };
  }

  function normalize(data) {
    const dimsIn = Array.isArray(data.dimensions) ? data.dimensions : [];
    const dims = dimsIn.map((d, i) => {
      const max = Math.max(1, Math.round(num(d.max, 20)));
      const score = Math.min(max, Math.max(0, Math.round(num(d.score, 0))));
      const fixes = (Array.isArray(d.fixes) ? d.fixes : []).slice(0, 3).map((f) => {
        if (typeof f === 'string') return { priority: 'P1', text: f };
        const p = str(f && f.priority, 'P1').toUpperCase();
        return {
          priority: ['P0', 'P1', 'P2'].indexOf(p) >= 0 ? p : 'P1',
          text: str(f && (f.text || f.fix), '')
        };
      }).filter((f) => f.text);
      return {
        id: str(d.id, 'dim' + i),
        label: str(d.label, '维度 ' + (i + 1)),
        score, max,
        judgement: str(d.judgement, '未给出判断理由。'),
        evidence: str(d.evidence, '未找到相关证据'),
        fixes
      };
    });

    const sum = dims.reduce((a, d) => a + d.score, 0);
    const maxSum = dims.reduce((a, d) => a + d.max, 0) || 100;
    // 以维度分数为准反算总分：模型偶尔会自己另算一个总分，
    // 页面上「总分」和「维度合计」对不上，是最伤可信度的一种错。
    let total = dims.length ? Math.round((sum / maxSum) * 100) : num(data.totalScore, 0);
    total = Math.min(100, Math.max(0, total));

    const g = gradeOf(total);

    return {
      totalScore: total,
      grade: g.grade,
      gradeClass: g.cls,
      gradeNote: g.note,
      verdict: str(data.verdict, '这份交付物还需要再打磨一轮。'),
      oneLineWhat: str(data.oneLineWhat, ''),
      dimSum: sum,
      dimMax: maxSum,
      dimensions: dims,
      redFlags: (Array.isArray(data.redFlags) ? data.redFlags : []).map((f) => ({
        id: str(f && f.id, ''),
        title: str(f && (f.title || f.name), '红牌'),
        why: str(f && f.why, ''),
        fix: str(f && f.fix, '')
      })).filter((f) => f.title),
      highlights: (Array.isArray(data.highlights) ? data.highlights : [])
        .map((h) => str(h, '')).filter(Boolean).slice(0, 3),
      topFixes: (Array.isArray(data.topFixes) ? data.topFixes : [])
        .map((h) => str(h, '')).filter(Boolean).slice(0, 4),
      missingArtifacts: (Array.isArray(data.missingArtifacts) ? data.missingArtifacts : [])
        .map((h) => str(h, '')).filter(Boolean).slice(0, 8)
    };
  }

  /* ---------------- 雷达图 ---------------- */

  function radar(dims) {
    const n = Math.max(3, dims.length);
    const W = 300, C = 150, R = 92;
    const pts = (ratio) => {
      const arr = [];
      for (let i = 0; i < n; i++) {
        const a = (Math.PI * 2 * i) / n - Math.PI / 2;
        arr.push([C + Math.cos(a) * R * ratio, C + Math.sin(a) * R * ratio]);
      }
      return arr;
    };
    const toPoly = (arr) => arr.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');

    const rings = [1, 0.75, 0.5, 0.25].map((r, i) =>
      '<polygon points="' + toPoly(pts(r)) + '" fill="' + (i === 0 ? 'rgba(255,253,248,.6)' : 'none') +
      '" stroke="#e2d9c9" stroke-width="1" />'
    ).join('');

    const spokes = pts(1).map((p) =>
      '<line x1="' + C + '" y1="' + C + '" x2="' + p[0].toFixed(1) + '" y2="' + p[1].toFixed(1) +
      '" stroke="#e8dfcf" stroke-width="1" />'
    ).join('');

    const values = dims.map((d) => Math.max(0.06, Math.min(1, d.score / d.max)));
    const shape = values.map((v, i) => {
      const a = (Math.PI * 2 * i) / n - Math.PI / 2;
      return [C + Math.cos(a) * R * v, C + Math.sin(a) * R * v];
    });

    const area = '<polygon points="' + toPoly(shape) +
      '" fill="rgba(191,58,43,.13)" stroke="#bf3a2b" stroke-width="1.8" stroke-linejoin="round" ' +
      'style="opacity:0;animation:fadeIn .5s ease .25s forwards" />';

    const dots = shape.map((p) =>
      '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="2.6" fill="#bf3a2b" />'
    ).join('');

    const labels = dims.map((d, i) => {
      const a = (Math.PI * 2 * i) / n - Math.PI / 2;
      const x = C + Math.cos(a) * (R + 26);
      const y = C + Math.sin(a) * (R + 22);
      const anchor = Math.abs(Math.cos(a)) < 0.2 ? 'middle' : (Math.cos(a) > 0 ? 'start' : 'end');
      return '<text x="' + x.toFixed(1) + '" y="' + (y + 3).toFixed(1) + '" text-anchor="' + anchor +
        '" font-size="10.5" fill="#54504a" font-family="-apple-system,PingFang SC,Microsoft YaHei,sans-serif">' +
        escapeHtml(d.label) + '</text>' +
        '<text x="' + x.toFixed(1) + '" y="' + (y + 15).toFixed(1) + '" text-anchor="' + anchor +
        '" font-size="10" fill="#8b8279" font-family="ui-monospace,monospace">' + d.score + '/' + d.max + '</text>';
    }).join('');

    return '<svg viewBox="0 0 300 300" role="img" aria-label="五维评分雷达图">' +
      '<style>@keyframes fadeIn{to{opacity:1}}</style>' +
      rings + spokes + area + dots + labels + '</svg>';
  }

  /* ---------------- 渲染 ---------------- */

  let current = null;

  function render(data, meta) {
    current = data;
    const openFirst = data.dimensions
      .map((d, i) => ({ i, ratio: d.score / d.max }))
      .sort((a, b) => a.ratio - b.ratio)[0];

    $('#scoreValue').textContent = String(data.totalScore);
    const badge = $('#gradeBadge');
    badge.textContent = data.grade;
    badge.className = 'grade-badge ' + data.gradeClass;
    $('#verdict').textContent = data.verdict;

    const metaBits = [];
    metaBits.push(data.gradeNote);
    if (meta && meta.rubricName) metaBits.push(meta.rubricName);
    if (meta && meta.time) metaBits.push(meta.time);
    $('#scoreMeta').textContent = metaBits.filter(Boolean).join(' · ');
    $('#scoreWhat').textContent = data.oneLineWhat ? '它看起来是：' + data.oneLineWhat : '';

    $('#radarWrap').innerHTML = radar(data.dimensions);
    $('#radarWrap').setAttribute('aria-label',
      '五维评分：' + data.dimensions.map((d) => d.label + ' ' + d.score + '/' + d.max).join('，'));

    // 红牌
    const flagBlock = $('#redFlagBlock');
    if (data.redFlags.length) {
      flagBlock.hidden = false;
      flagBlock.innerHTML =
        '<div class="redflag-head"><h2>红牌预警</h2><span class="count">' + data.redFlags.length + '</span></div>' +
        '<p>以下问题不会扣几分——它们会直接让评审停在这里。</p>' +
        data.redFlags.map((f) =>
          '<div class="flag-item"><h3>' + escapeHtml(f.title) + '</h3>' +
          '<p>' + escapeHtml(f.why) + '</p>' +
          (f.fix ? '<p class="flag-fix">怎么救：' + escapeHtml(f.fix) + '</p>' : '') +
          '</div>'
        ).join('');
    } else {
      flagBlock.hidden = true;
      flagBlock.innerHTML = '';
    }

    // 维度
    $('#dimList').innerHTML = data.dimensions.map((d, i) => {
      const ratio = d.score / d.max;
      const cls = ratio >= 0.8 ? 'bar-good' : ratio >= 0.6 ? 'bar-mid' : 'bar-bad';
      const open = openFirst && openFirst.i === i;
      return '<div class="dim" data-open="' + (open ? 'true' : 'false') + '">' +
        '<button class="dim-head" type="button" aria-expanded="' + (open ? 'true' : 'false') + '">' +
          '<span class="dim-name"><b>' + escapeHtml(d.label) + '</b></span>' +
          '<span class="dim-score"><b>' + d.score + '</b> / ' + d.max + ' <span class="dim-toggle">▾</span></span>' +
        '</button>' +
        '<div class="dim-bar"><i class="' + cls + '" data-w="' + Math.round(ratio * 100) + '"></i></div>' +
        '<div class="dim-body">' +
          '<p class="dim-judge">' + escapeHtml(d.judgement) + '</p>' +
          '<div class="dim-evidence">' + escapeHtml(d.evidence) + '</div>' +
          (d.fixes.length
            ? '<ul class="dim-fixes">' + d.fixes.map((f) =>
                '<li><span class="pri pri-' + f.priority + '">' + f.priority + '</span><span>' +
                escapeHtml(f.text) + '</span></li>').join('') + '</ul>'
            : '') +
        '</div>' +
      '</div>';
    }).join('');

    // 进度条动画
    requestAnimationFrame(() => {
      Array.prototype.forEach.call(document.querySelectorAll('.dim-bar i'), (el) => {
        el.style.width = (el.dataset.w || 0) + '%';
      });
    });

    // 亮点 / 优先改
    $('#highlightList').innerHTML = data.highlights.length
      ? data.highlights.map((h) => '<li>' + escapeHtml(h) + '</li>').join('')
      : '<li>这份材料里没找到能撑住分数的亮点——这也是信息。</li>';
    $('#fixList').innerHTML = data.topFixes.length
      ? data.topFixes.map((f) => '<li>' + escapeHtml(f) + '</li>').join('')
      : '<li>按维度里的 P0 逐条改即可。</li>';

    // 缺失交付物
    const missBlock = $('#missingBlock');
    if (data.missingArtifacts.length) {
      missBlock.hidden = false;
      $('#missingList').innerHTML = data.missingArtifacts
        .map((m) => '<span>' + escapeHtml(m) + '</span>').join('');
    } else {
      missBlock.hidden = true;
    }
  }

  /** 给模型看的判决简报（追问、写文档时复用，控制 token） */
  function brief(data) {
    const lines = [];
    lines.push('总分 ' + data.totalScore + '/100（' + data.grade + '）：' + data.verdict);
    if (data.oneLineWhat) lines.push('这是：' + data.oneLineWhat);
    data.dimensions.forEach((d) => {
      lines.push('- ' + d.label + ' ' + d.score + '/' + d.max + '：' + d.judgement);
      if (d.fixes.length) lines.push('  改法：' + d.fixes.map((f) => '[' + f.priority + ']' + f.text).join('；'));
    });
    if (data.redFlags.length) {
      lines.push('红牌：' + data.redFlags.map((f) => f.title + '（' + f.why + '）').join('；'));
    }
    if (data.missingArtifacts.length) lines.push('缺失交付物：' + data.missingArtifacts.join('、'));
    return lines.join('\n');
  }

  /** 导出 Markdown */
  function toMarkdown(data, meta) {
    const L = [];
    L.push('# 交卷官 · 体检报告');
    L.push('');
    L.push('> ' + (meta && meta.rubricName ? meta.rubricName : '评分标准') +
      '　|　' + (meta && meta.time ? meta.time : '') +
      '　|　材料 ' + ((meta && meta.chars) || 0) + ' 字');
    L.push('');
    L.push('## 总分 ' + data.totalScore + ' / 100（' + data.grade + '）');
    L.push('');
    L.push('**判决**：' + data.verdict);
    if (data.oneLineWhat) L.push('');
    if (data.oneLineWhat) L.push('**这是什么**：' + data.oneLineWhat);
    L.push('');
    if (data.redFlags.length) {
      L.push('## 🚩 红牌预警');
      data.redFlags.forEach((f) => {
        L.push('');
        L.push('- **' + f.title + '**：' + f.why);
        if (f.fix) L.push('  - 怎么救：' + f.fix);
      });
      L.push('');
    }
    L.push('## 维度得分');
    L.push('');
    L.push('| 维度 | 得分 | 判断 | 证据 |');
    L.push('| --- | --- | --- | --- |');
    data.dimensions.forEach((d) => {
      L.push('| ' + d.label + ' | ' + d.score + '/' + d.max + ' | ' +
        d.judgement.replace(/\n/g, ' ') + ' | ' + d.evidence.replace(/\n/g, ' ') + ' |');
    });
    L.push('');
    L.push('## 先改这三件');
    data.topFixes.forEach((f, i) => L.push((i + 1) + '. ' + f));
    L.push('');
    if (data.highlights.length) {
      L.push('## 值得留住的地方');
      data.highlights.forEach((h) => L.push('- ' + h));
      L.push('');
    }
    if (data.missingArtifacts.length) {
      L.push('## 缺失的交付物');
      L.push(data.missingArtifacts.map((m) => '- ' + m).join('\n'));
      L.push('');
    }
    L.push('---');
    L.push('_由「交卷官」生成，AI 判断仅供参考，最终以人工评审为准。_');
    return L.join('\n');
  }

  global.Report = { parse, render, brief, toMarkdown, gradeOf, get current() { return current; } };
})(window);
