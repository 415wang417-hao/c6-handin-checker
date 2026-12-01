/**
 * 主控：状态、视图切换、批改流程、文档生成、追问
 */
(function (global) {
  'use strict';

  const { $, $$, toast, escapeHtml, copyText, download, debounce, renderMarkdown, plainize } = global.UI;
  const P = global.Prompts;

  const DRAFT_KEY = 'handin.draft.v1';
  const RUBRIC_KEY = 'handin.rubric.v1';

  const state = {
    rubricId: 'c6',
    customRubric: '',
    model: null,
    models: [],
    report: null,
    meta: {},
    chat: [],
    analyzeCtrl: null,
    docCtrl: null,
    docKind: null,
    docText: '',
    busy: false,
    lastAnalyzedAt: 0
  };

  /* ================= 视图 ================= */

  function showView(name) {
    ['composeView', 'analyzingView', 'reportView'].forEach((id) => {
      const el = $('#' + id);
      if (el) el.hidden = id !== name;
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ================= 评分标准 ================= */

  function renderChips() {
    const wrap = $('#rubricChips');
    wrap.innerHTML = Object.keys(P.RUBRICS).map((key) => {
      const r = P.RUBRICS[key];
      const checked = key === state.rubricId;
      return '<button class="chip" type="button" role="radio" aria-checked="' + checked +
        '" data-rubric="' + key + '">' + escapeHtml(r.name) + '</button>';
    }).join('');
  }

  function renderRubricInfo() {
    const r = P.RUBRICS[state.rubricId];
    const isCustom = state.rubricId === 'custom';
    $('#customRubricWrap').hidden = !isCustom;

    const preview = $('#rubricPreview');
    if (isCustom) {
      preview.hidden = true;
    } else {
      preview.hidden = $('#btnToggleRubric').getAttribute('aria-expanded') !== 'true';
      preview.innerHTML =
        r.dims.map((d) => '<div class="rp-row"><b>' + escapeHtml(d.label) + '</b><span>' + d.max + ' 分</span></div>').join('') +
        '<div class="rp-flag">红牌：' + r.flags.map((f) => escapeHtml(f.label)).join(' · ') + '</div>' +
        '<div class="rp-flag" style="color:#2f6b57">要交：' + r.deliverables.join('、') + '</div>';
    }

    $('#sideList').innerHTML = isCustom
      ? '<li>按你贴的标准逐条对照，缺什么说什么</li><li>标准里没写的维度不会瞎扣分</li>'
      : r.dims.map((d) => '<li><span><b>' + escapeHtml(d.label) + '</b>（' + d.max + '）<br>' +
          '<span style="font-size:12px;color:#8b8279">' + escapeHtml(d.brief) + '</span></span></li>').join('');
  }

  function setRubric(id) {
    state.rubricId = id;
    try { localStorage.setItem(RUBRIC_KEY, id); } catch (e) { /* 隐私模式下忽略 */ }
    renderChips();
    renderRubricInfo();
  }

  /* ================= 输入区 ================= */

  function syncCount() {
    const len = ($('#submission').value || '').trim().length;
    $('#charCount').textContent = len.toLocaleString('zh-CN') + ' 字';
  }

  const saveDraft = debounce(() => {
    try {
      localStorage.setItem(DRAFT_KEY, $('#submission').value || '');
    } catch (e) { /* 忽略 */ }
  }, 600);

  function restoreDraft() {
    try {
      const rubric = localStorage.getItem(RUBRIC_KEY);
      if (rubric && P.RUBRICS[rubric]) state.rubricId = rubric;
      const draft = localStorage.getItem(DRAFT_KEY);
      if (draft) $('#submission').value = draft;
    } catch (e) { /* 忽略 */ }
  }

  function stripFiles() {
    $('#submission').value = '';
    $('#fileList').textContent = '';
    syncCount();
    saveDraft();
  }

  function appendFiles(files) {
    const list = Array.prototype.filter.call(files, (f) => f && f.size <= 2 * 1024 * 1024);
    if (!list.length) {
      toast('这些文件太大了（单个上限 2MB），直接粘贴文字也行', 'error');
      return;
    }
    let pending = list.length;
    const names = [];
    list.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        const ta = $('#submission');
        const body = String(reader.result || '').trim();
        ta.value = (ta.value ? ta.value.replace(/\s+$/, '') + '\n\n' : '') +
          '=== ' + file.name + ' ===\n' + body;
        names.push(file.name);
        syncCount();
        saveDraft();
        if (--pending === 0) {
          $('#fileList').textContent = '已加入 ' + names.length + ' 个文件';
          toast('已加入 ' + names.length + ' 个文件');
        }
      };
      reader.onerror = () => {
        if (--pending === 0) toast('有文件读不出来，换成粘贴试试', 'error');
      };
      reader.readAsText(file, 'utf-8');
    });
  }

  /* ================= 模型与 API 配置 ================= */

  function syncApiBadge() {
    const btn = $('#btnApiConfig');
    const lbl = $('#apiConfigLabel');
    if (!btn || !lbl) return;
    const eng = global.Cloud.getEngine();
    const ready = global.Cloud.isReady();
    btn.classList.toggle('is-ready', ready);
    if (eng === 'proxy') {
      lbl.textContent = '服务端代理 · 免密';
    } else if (eng === 'workbuddy') {
      lbl.textContent = '云服务 · 免密';
    } else if (ready) {
      const cfg = global.Cloud.readDirectConfig();
      const preset = global.APP_CONFIG.presets[cfg.preset];
      lbl.textContent = (preset ? preset.label.split('（')[0] : 'API') + ' · 已配 Key';
    } else {
      lbl.textContent = '配置 Key';
    }
  }

  function applyPresetToModal(presetKey) {
    const preset = global.APP_CONFIG.presets[presetKey] || global.APP_CONFIG.presets.qwen;
    if (preset.baseUrl) $('#apiBaseUrl').value = preset.baseUrl;
    if (preset.defaultModel) $('#apiModelInput').value = preset.defaultModel;
    $('#apiKeyHint').textContent = preset.keyHint || '';
  }

  function openApiModal() {
    const cfg = global.Cloud.readDirectConfig();
    const eng = global.Cloud.getEngine();
    $('#apiPreset').value = cfg.preset || 'qwen';
    $('#apiBaseUrl').value = cfg.baseUrl || '';
    $('#apiKeyInput').value = cfg.apiKey || '';
    $('#apiModelInput').value = cfg.model || 'qwen-plus';
    const preset = global.APP_CONFIG.presets[cfg.preset] || global.APP_CONFIG.presets.qwen;
    $('#apiKeyHint').textContent = preset.keyHint || '';
    $('#apiModalDesc').innerHTML = eng === 'proxy'
      ? '当前已检测到 <strong>服务端环境变量代理</strong>（免填 Key 即可使用）。如需临时改用你自己的千问 / OpenAI 密钥，可在下方切换配置（仅本地预览）。'
      : '未检测到服务端环境变量代理时，可在此填写你自己的 <strong>通义千问（阿里云百炼）</strong> 或 OpenAI 兼容 API Key，直接发起真实 AI 批改与追问。';
    $('#apiModal').hidden = false;
    setTimeout(() => {
      if (!$('#apiKeyInput').value) $('#apiKeyInput').focus();
    }, 30);
  }

  function closeApiModal() {
    $('#apiModal').hidden = true;
  }

  async function loadModels() {
    const sel = $('#modelSelect');
    try {
      const models = await global.Cloud.listModels();
      state.models = models;
      syncApiBadge();
      if (!models.length) {
        sel.innerHTML = '<option value="">暂无可用模型</option>';
        toast('当前没有可用的模型，请检查 API 配置', 'error');
        return;
      }
      sel.innerHTML = models.map((m) =>
        '<option value="' + escapeHtml(m.id) + '">' + escapeHtml(m.name || m.id) + '</option>').join('');
      const directCfg = global.Cloud.readDirectConfig();
      let preferred = null;
      if (global.Cloud.getEngine() === 'direct' && directCfg.model) {
        preferred = models.find((m) => m.id === directCfg.model);
      }
      if (!preferred) {
        preferred = models.find((m) => /qwen-plus|flash|mini|haiku|lite/i.test(m.id)) || models[0];
      }
      state.model = preferred.id;
      sel.value = preferred.id;
    } catch (err) {
      syncApiBadge();
      sel.innerHTML = '<option value="">模型加载失败</option>';
      toast(global.Cloud.humanize(err), 'error');
    }
  }

  /* ================= 批改 ================= */

  const HINTS = [
    '正在通读你的交付物',
    '标出可以引用的原文证据',
    '对照评分标准逐维比对',
    '在算这一维到底该给几个分',
    '撰写判决书',
    '挑出最该先改的三件事'
  ];

  function startProgress() {
    const steps = $$('#progressSteps li');
    steps.forEach((li) => { li.dataset.state = ''; });
    if (steps[0]) steps[0].dataset.state = 'active';
    $('#tokenCount').textContent = '0 字';
    $('#analyzingHint').textContent = HINTS[0];

    let hintIdx = 0;
    const timer = setInterval(() => {
      hintIdx = (hintIdx + 1) % HINTS.length;
      $('#analyzingHint').textContent = HINTS[hintIdx];
    }, 3400);
    return timer;
  }

  function markStep(index) {
    const steps = $$('#progressSteps li');
    steps.forEach((li, i) => {
      if (i < index) li.dataset.state = 'done';
      else if (i === index) li.dataset.state = 'active';
      else li.dataset.state = '';
    });
  }

  function collectSubmission() {
    const raw = ($('#submission').value || '').trim();
    const limit = global.APP_CONFIG.maxSubmissionChars;
    if (raw.length <= limit) return { text: raw, truncated: false, kept: raw.length };
    return { text: raw.slice(0, limit), truncated: true, kept: limit };
  }

  async function analyze(opts) {
    const retry = opts && opts.retry;
    const material = collectSubmission();
    if (material.text.length < 30) {
      toast('材料太短了，至少贴 30 个字，我才好判断', 'error');
      $('#submission').focus();
      return;
    }
    if (state.rubricId === 'custom' && !($('#customRubric').value || '').trim()) {
      toast('选了自定义标准，但标准还没贴进来', 'error');
      $('#customRubric').focus();
      return;
    }
    if (!global.Cloud.isReady()) {
      openApiModal();
      toast('请先填写千问 / OpenAI Key，或点「先看演示预览」', 'error');
      return;
    }
    if (!state.model) {
      toast('还没有可用的模型，稍后再试', 'error');
      return;
    }
    const now = Date.now();
    if (!retry && now - state.lastAnalyzedAt < 2500) {
      toast('别急，上一次刚批完', 'error');
      return;
    }
    state.lastAnalyzedAt = now;
    state.busy = true;

    const rubric = P.RUBRICS[state.rubricId];
    showView('analyzingView');
    const timer = startProgress();
    const ctrl = new AbortController();
    state.analyzeCtrl = ctrl;
    $('#btnCancelAnalyze').textContent = '中止';

    const messages = [
      { role: 'system', content: P.SYSTEM_ANALYZE },
      {
        role: 'user',
        content: P.buildAnalyzePrompt({
          rubric,
          customRubric: $('#customRubric').value || '',
          submission: material.text,
          truncated: material.truncated,
          keptChars: material.kept
        }) + (retry ? '\n\n【上一次输出无法被解析】请严格只输出一个合法 JSON 对象，不要任何多余文字。' : '')
      }
    ];

    let full = '';
    try {
      full = await global.Cloud.streamChat({
        model: state.model,
        messages,
        json: true,
        temperature: 0.35,
        signal: ctrl.signal,
        onDelta: (_d, all) => {
          $('#tokenCount').textContent = all.length.toLocaleString('zh-CN') + ' 字';
          if (all.length > 220) markStep(1);
          if (all.indexOf('"dimensions"') >= 0) markStep(2);
        }
      });
    } catch (err) {
      clearInterval(timer);
      state.busy = false;
      state.analyzeCtrl = null;
      if (ctrl.signal.aborted) {
        showView('composeView');
        toast('已中止');
        return;
      }
      showView('composeView');
      toast(err.humanMessage || global.Cloud.humanize(err), 'error');
      return;
    }

    clearInterval(timer);
    markStep(3);
    $$('#progressSteps li').forEach((li) => { li.dataset.state = 'done'; });

    let data = null;
    try {
      data = global.Report.parse(full);
    } catch (e) {
      state.busy = false;
      state.analyzeCtrl = null;
      if (!retry) {
        toast('返回格式没解析出来，自动再试一次…');
        return analyze({ retry: true });
      }
      showView('composeView');
      toast('模型这次没按格式输出，再点一次「开始批改」通常就好了', 'error');
      return;
    }

    state.busy = false;
    state.analyzeCtrl = null;
    state.demoMode = false;
    state.report = data;
    state.meta = {
      rubricName: P.RUBRICS[state.rubricId].name,
      time: new Date().toLocaleString('zh-CN', { hour12: false }),
      chars: material.text.length
    };
    state.chat = [];
    $('#chatLog').innerHTML = '';
    $('#demoBanner').hidden = true;
    global.Report.render(data, state.meta);
    resetDocPanel();
    showView('reportView');
  }

  function runDemoPreview() {
    if (!($('#submission').value || '').trim()) {
      setRubric('c6');
      $('#submission').value = P.SAMPLE;
      syncCount();
      saveDraft();
    }
    const data = global.Report.parse(JSON.stringify(P.DEMO_REPORT));
    state.demoMode = true;
    state.report = data;
    state.meta = {
      rubricName: 'C6 · Web App（演示预览）',
      time: new Date().toLocaleString('zh-CN', { hour12: false }),
      chars: ($('#submission').value || '').trim().length
    };
    state.chat = [];
    $('#chatLog').innerHTML = '';
    $('#demoBanner').hidden = false;
    global.Report.render(data, state.meta);
    resetDocPanel();
    showView('reportView');
    toast('已进入演示预览模式；配置 API Key 后可对任意材料实时 AI 批改');
  }

  /* ================= 文档生成 ================= */

  function resetDocPanel() {
    state.docKind = null;
    state.docText = '';
    $('#docOutput').hidden = true;
    $('#docPreview').innerHTML = '';
    $$('.doc-btn').forEach((b) => { b.dataset.active = 'false'; b.disabled = false; });
  }

  function renderDocPreview(text) {
    $('#docPreview').innerHTML = renderMarkdown(text) + '<span class="cursor"></span>';
  }

  async function generateDoc(kind) {
    if (!state.report) return;
    if (!global.Cloud.isReady()) {
      openApiModal();
      toast('补齐文档需要调用实时模型，请先配置 API Key', 'error');
      return;
    }
    if (state.docCtrl) state.docCtrl.abort();
    const ctrl = new AbortController();
    state.docCtrl = ctrl;

    const type = P.DOC_TYPES.find((t) => t.key === kind);
    state.docKind = kind;
    state.docText = '';
    $$('.doc-btn').forEach((b) => {
      b.dataset.active = b.dataset.kind === kind ? 'true' : 'false';
      b.disabled = b.dataset.kind !== kind;
    });
    $('#docOutput').hidden = false;
    $('#docOutputTitle').textContent = type.label + ' · 生成中…';
    renderDocPreview('_正在根据你的材料起草…_');

    let pending = '';
    let lastPaint = 0;
    const paint = () => {
      state.docText = pending;
      renderDocPreview(pending);
      $('#docPreview').scrollTop = $('#docPreview').scrollHeight;
    };

    try {
      await global.Cloud.streamChat({
        model: state.model,
        messages: [
          { role: 'system', content: P.SYSTEM_DOC },
          {
            role: 'user',
            content: P.buildDocPrompt(kind, {
              submission: ($('#submission').value || '').trim().slice(0, global.APP_CONFIG.maxSubmissionChars),
              reportBrief: global.Report.brief(state.report)
            })
          }
        ],
        temperature: 0.6,
        signal: ctrl.signal,
        onDelta: (_d, all) => {
          pending = all;
          const now = Date.now();
          if (now - lastPaint > 90) { lastPaint = now; paint(); }
        }
      });
      paint();
      $('#docOutputTitle').textContent = type.file + '.md';
      toast('草稿好了，标 [[ ]] 的地方记得自己核一遍');
    } catch (err) {
      if (ctrl.signal.aborted) { $('#docOutputTitle').textContent = type.label; return; }
      renderDocPreview('_生成失败：' + (err.humanMessage || '网络好像断了') + '_\n\n再点一次「' + type.label + '」重试。');
      $('#docOutputTitle').textContent = type.label;
    } finally {
      state.docCtrl = null;
      $$('.doc-btn').forEach((b) => { b.disabled = false; });
    }
  }

  /* ================= 追问 ================= */

  function pushMsg(role, text) {
    const wrap = document.createElement('div');
    wrap.className = 'msg ' + role;
    wrap.innerHTML = '<span class="msg-role">' + (role === 'ai' ? '评' : '你') + '</span>' +
      '<div class="msg-body"></div>';
    wrap.querySelector('.msg-body').textContent = text;
    $('#chatLog').appendChild(wrap);
    wrap.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return wrap.querySelector('.msg-body');
  }

  async function ask(text) {
    const q = String(text || '').trim();
    if (!q || !state.report || !state.model) return;
    if (!global.Cloud.isReady()) {
      openApiModal();
      toast('追问评审官需要调用实时模型，请先配置 API Key', 'error');
      return;
    }
    pushMsg('user', q);
    const bubble = pushMsg('ai', '…');
    const ctrl = new AbortController();
    state.analyzeCtrl = ctrl;

    const history = state.chat.slice(-global.APP_CONFIG.maxChatHistory).map((m) => ({
      role: m.role, content: m.content.slice(0, 1200)
    }));

    try {
      const full = await global.Cloud.streamChat({
        model: state.model,
        messages: [
          { role: 'system', content: P.chatSystem(global.Report.brief(state.report)) },
          ...history,
          { role: 'user', content: q }
        ],
        temperature: 0.5,
        signal: ctrl.signal,
        onDelta: (_d, all) => { bubble.textContent = plainize(all); }
      });
      bubble.textContent = full;
      // 流式结束后再转成排版过的 HTML：流式过程中保持纯文本，避免半截标签闪烁
      bubble.classList.add('md');
      bubble.innerHTML = renderMarkdown(full);
      state.chat.push({ role: 'user', content: q }, { role: 'assistant', content: full });
    } catch (err) {
      if (ctrl.signal.aborted) {
        bubble.textContent = bubble.textContent === '…' ? '（已中止）' : bubble.textContent;
      } else {
        bubble.textContent = '问不动了：' + (err.humanMessage || '网络好像断了') + '。再发一次试试。';
      }
    } finally {
      state.analyzeCtrl = null;
    }
  }

  /* ================= 事件绑定 ================= */

  function bind() {
    // 评分标准
    $('#rubricChips').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-rubric]');
      if (btn) setRubric(btn.dataset.rubric);
    });
    $('#btnToggleRubric').addEventListener('click', () => {
      const btn = $('#btnToggleRubric');
      const open = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      btn.textContent = open ? '收起细则' : '查看细则';
      renderRubricInfo();
    });

    // 输入
    $('#submission').addEventListener('input', () => { syncCount(); saveDraft(); });
    $('#customRubric').addEventListener('input', saveDraft);
    $('#btnClear').addEventListener('click', stripFiles);
    $('#btnUpload').addEventListener('click', () => $('#fileInput').click());
    $('#fileInput').addEventListener('change', (e) => {
      appendFiles(e.target.files);
      e.target.value = '';
    });

    // 拖拽文件
    const zone = $('#dropZone');
    ['dragenter', 'dragover'].forEach((ev) => zone.addEventListener(ev, (e) => {
      e.preventDefault();
      zone.classList.add('is-over');
    }));
    ['dragleave', 'drop'].forEach((ev) => zone.addEventListener(ev, (e) => {
      e.preventDefault();
      if (ev === 'dragleave' && zone.contains(e.relatedTarget)) return;
      zone.classList.remove('is-over');
    }));
    zone.addEventListener('drop', (e) => {
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        appendFiles(e.dataTransfer.files);
      }
    });

    // 模型切换与 API 配置
    $('#modelSelect').addEventListener('change', (e) => {
      state.model = e.target.value;
      if (global.Cloud.getEngine() === 'direct' && state.model) {
        const cur = global.Cloud.readDirectConfig();
        global.Cloud.saveDirectConfig(Object.assign({}, cur, { model: state.model }));
      }
    });
    $('#btnApiConfig').addEventListener('click', openApiModal);
    $('#btnBannerConfig').addEventListener('click', openApiModal);
    $('#btnCloseModal').addEventListener('click', closeApiModal);
    $('#apiModal').addEventListener('click', (e) => {
      if (e.target === $('#apiModal')) closeApiModal();
    });
    $('#apiPreset').addEventListener('change', (e) => applyPresetToModal(e.target.value));
    $('#btnToggleKeyVis').addEventListener('click', () => {
      const inp = $('#apiKeyInput');
      const show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      $('#btnToggleKeyVis').textContent = show ? '隐藏' : '显示';
    });
    $('#btnSaveApi').addEventListener('click', async () => {
      const btn = $('#btnSaveApi');
      const next = {
        preset: $('#apiPreset').value,
        baseUrl: $('#apiBaseUrl').value.trim(),
        apiKey: $('#apiKeyInput').value.trim(),
        model: $('#apiModelInput').value.trim() || 'qwen-plus'
      };
      btn.disabled = true;
      btn.textContent = '测试连接中…';
      try {
        await global.Cloud.testDirectConfig(next);
        global.Cloud.saveDirectConfig(next);
        await loadModels();
        closeApiModal();
        toast('API 连接成功，已保存并切换为实时批改模式');
      } catch (err) {
        toast(err.message || '连接测试失败', 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = '测试并保存';
      }
    });
    $('#btnClearApi').addEventListener('click', async () => {
      global.Cloud.clearDirectConfig();
      $('#apiKeyInput').value = '';
      await loadModels();
      toast('已清除本地保存的 API Key');
    });
    $('#btnModalDemo').addEventListener('click', () => {
      closeApiModal();
      runDemoPreview();
    });

    // 主流程
    $('#btnAnalyze').addEventListener('click', () => analyze());
    $('#btnDemoPreview').addEventListener('click', runDemoPreview);
    $('#btnCancelAnalyze').addEventListener('click', () => {
      if (state.analyzeCtrl) state.analyzeCtrl.abort();
    });
    $('#btnBack').addEventListener('click', () => showView('composeView'));

    // 示例
    $('#btnSample').addEventListener('click', () => {
      setRubric('c6');
      $('#submission').value = P.SAMPLE;
      syncCount();
      saveDraft();
      showView('composeView');
      toast('示例已装好，直接点「开始批改」');
    });

    // 报告操作
    $('#btnCopyReport').addEventListener('click', async () => {
      if (!state.report) return;
      const ok = await copyText(global.Report.toMarkdown(state.report, state.meta));
      toast(ok ? '结论已复制' : '复制失败，用「下载报告」吧', ok ? '' : 'error');
    });
    $('#btnDownloadReport').addEventListener('click', () => {
      if (!state.report) return;
      const d = new Date();
      const stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
      download('交卷官_体检报告_' + stamp + '.md', global.Report.toMarkdown(state.report, state.meta));
    });

    // 维度折叠
    $('#dimList').addEventListener('click', (e) => {
      const head = e.target.closest('.dim-head');
      if (!head) return;
      const dim = head.parentElement;
      const open = dim.dataset.open === 'true';
      dim.dataset.open = open ? 'false' : 'true';
      head.setAttribute('aria-expanded', open ? 'false' : 'true');
    });

    // 文档
    $('#docActions').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-kind]');
      if (btn) generateDoc(btn.dataset.kind);
    });
    $('#btnCloseDoc').addEventListener('click', () => {
      if (state.docCtrl) state.docCtrl.abort();
      $('#docOutput').hidden = true;
      $$('.doc-btn').forEach((b) => { b.dataset.active = 'false'; b.disabled = false; });
    });
    $('#btnCopyDoc').addEventListener('click', async () => {
      const ok = await copyText(state.docText || '');
      toast(ok ? '草稿已复制' : '复制失败', ok ? '' : 'error');
    });
    $('#btnDownloadDoc').addEventListener('click', () => {
      const type = P.DOC_TYPES.find((t) => t.key === state.docKind);
      if (!type || !state.docText) { toast('还没有内容可下载', 'error'); return; }
      const d = new Date();
      const stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
      download(type.file + '_草稿_' + stamp + '.md', state.docText);
    });

    // 追问
    $('#chatForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $('#chatInput');
      const q = input.value;
      input.value = '';
      ask(q);
    });
  }

  /* ================= 启动 ================= */

  function boot() {
    restoreDraft();
    renderChips();
    renderRubricInfo();
    syncCount();
    bind();
    $('#docActions').innerHTML = P.DOC_TYPES.map((t) =>
      '<button class="doc-btn" type="button" data-kind="' + t.key + '" data-active="false">' +
      '<i>+</i>' + t.label + '</button>').join('');
    loadModels();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
