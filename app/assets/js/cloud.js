/**
 * 多引擎 AI 适配层
 * ---------------------------------------------------------------
 * 支持三种模式：
 *   1. proxy     —— 同源后端代理（/api/health, /api/models, /api/chat）
 *   2. workbuddy —— WorkBuddy 托管云（仅在 *.app.workbuddy.host 域名下启用）
 *   3. direct    —— 浏览器直连兼容 OpenAI 接口（千问 DashScope / DeepSeek / OpenAI / 自定义）
 *
 * 所有用户填入的 API Key 仅保存在当前浏览器的 localStorage（handin.api.v1），
 * 源码中不包含任何模型密钥。
 */
(function (global) {
  'use strict';

  const CFG = global.APP_CONFIG;
  const API_STORE_KEY = 'handin.api.v1';

  let wbClient = null;
  let engine = 'direct'; // 'proxy' | 'workbuddy' | 'direct'
  let proxyModels = [];

  function readDirectConfig() {
    const def = CFG.presets.qwen;
    try {
      const raw = localStorage.getItem(API_STORE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return {
            preset: parsed.preset && CFG.presets[parsed.preset] ? parsed.preset : 'qwen',
            baseUrl: String(parsed.baseUrl || def.baseUrl).trim().replace(/\/+$/, ''),
            apiKey: String(parsed.apiKey || '').trim(),
            model: String(parsed.model || def.defaultModel).trim()
          };
        }
      }
    } catch (e) { /* 忽略隐私模式报错 */ }
    return {
      preset: 'qwen',
      baseUrl: def.baseUrl,
      apiKey: '',
      model: def.defaultModel
    };
  }

  function saveDirectConfig(next) {
    const presetKey = next.preset && CFG.presets[next.preset] ? next.preset : 'qwen';
    const preset = CFG.presets[presetKey];
    const clean = {
      preset: presetKey,
      baseUrl: String(next.baseUrl || preset.baseUrl || '').trim().replace(/\/+$/, ''),
      apiKey: String(next.apiKey || '').trim(),
      model: String(next.model || preset.defaultModel || '').trim()
    };
    try {
      localStorage.setItem(API_STORE_KEY, JSON.stringify(clean));
    } catch (e) { /* 忽略 */ }
    return clean;
  }

  function clearDirectConfig() {
    try {
      localStorage.removeItem(API_STORE_KEY);
    } catch (e) { /* 忽略 */ }
    return readDirectConfig();
  }

  function initWorkBuddy() {
    if (wbClient) return wbClient;
    if (!global.WorkBuddyCloud || typeof global.WorkBuddyCloud.createWorkBuddyCloud !== 'function') {
      throw new Error('SDK_LOAD_FAILED');
    }
    wbClient = global.WorkBuddyCloud.createWorkBuddyCloud({
      endpoint: CFG.cloud.endpoint,
      publishableKey: CFG.cloud.publishableKey,
      oauthRelayBaseUrl: CFG.cloud.oauthRelayBaseUrl
    });
    return wbClient;
  }

  async function probeProxy() {
    if (!/^https?:$/.test(global.location.protocol)) return null;
    if (/\.github\.io$/i.test(global.location.hostname)) return null;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 1800);
    try {
      const res = await fetch('/api/health', { method: 'GET', signal: ctrl.signal, cache: 'no-store' });
      if (!res.ok) return null;
      const ct = res.headers.get('content-type') || '';
      if (ct.indexOf('application/json') < 0) return null;
      const data = await res.json();
      if (data && data.ok && data.configured) {
        return Array.isArray(data.models) ? data.models : [];
      }
      return null;
    } catch (e) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async function detectEngine() {
    // 1. 优先检测同源后端代理（Vercel / 本地 Node 服务，免密钥）
    const pModels = await probeProxy();
    if (pModels) {
      engine = 'proxy';
      proxyModels = pModels;
      return engine;
    }

    // 2. WorkBuddy 托管域下使用免密数据面
    if (/\.app\.workbuddy\.host$/i.test(global.location.hostname)) {
      try {
        initWorkBuddy();
        engine = 'workbuddy';
        return engine;
      } catch (e) {
        // 降级到直连模式
      }
    }

    // 3. 默认直连千问 / OpenAI 兼容接口（用户浏览器本地配 Key）
    engine = 'direct';
    return engine;
  }

  function getEngine() {
    return engine;
  }

  function isReady() {
    if (engine === 'proxy' || engine === 'workbuddy') return true;
    const cfg = readDirectConfig();
    return !!(cfg.apiKey && cfg.baseUrl);
  }

  async function listModels() {
    await detectEngine();

    if (engine === 'proxy') {
      if (proxyModels.length) return proxyModels;
      const res = await fetch('/api/models', { cache: 'no-store' });
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data.models) ? data.models : (Array.isArray(data) ? data : []);
    }

    if (engine === 'workbuddy') {
      const cloud = initWorkBuddy();
      const models = await cloud.llm.models.list();
      if (!Array.isArray(models)) return [];
      return models.filter((m) => m && m.disabled !== true);
    }

    // direct 模式：列出当前服务商常用模型（即使未填 Key 也展示，方便用户了解可选模型）
    const cfg = readDirectConfig();
    const preset = CFG.presets[cfg.preset] || CFG.presets.qwen;
    const list = (preset.models || []).slice();
    if (cfg.model && !list.some((m) => m.id === cfg.model)) {
      list.unshift({ id: cfg.model, name: cfg.model + '（当前）' });
    }
    if (!list.length) {
      list.push({ id: cfg.model || 'qwen-plus', name: cfg.model || 'qwen-plus' });
    }
    return list;
  }

  /** 把各类错误翻译成人话 */
  function humanize(err) {
    const status = (err && (err.status || err.statusCode)) || 0;
    const code = (err && err.error && err.error.code) || (err && err.code) || '';
    const raw = (err && err.error && err.error.message) || (err && err.message) || '';
    if (code === 'NO_API_KEY') return '请先点击右上角「API 配置」填入千问或 OpenAI Key，或点「体验演示报告」预览效果。';
    if (code === 'SDK_LOAD_FAILED') return '云服务组件加载失败，可点击「API 配置」改用千问 API Key。';
    if (status === 401 || /invalid_api_key|incorrect api key|unauthorized/i.test(raw + code)) {
      return 'API Key 无效或已过期，请检查「API 配置」里的密钥。';
    }
    if (status === 403 || /^auth_/.test(code)) {
      return '调用凭据或来源校验未通过，请检查 API 配置或正式访问链接。';
    }
    if (status === 429 || code === 'quota_rate_limited') return '请求太密或触发限流，歇几秒再试一次。';
    if (/^quota_|insufficient_quota|Arrearage/i.test(code + raw)) return '当前账号额度不足或已欠费，请检查 API 账户余额。';
    if (code === 'gateway_stream_interrupted') return '网络中途断了，已经收到的内容保留着，可以点重试。';
    if (/^(gateway_|model_)/.test(code)) return '模型服务暂时不可用，稍后重试。';
    if (/^request_stream_required/.test(code)) return '调用参数有误（流式参数缺失）。';
    if (status === 400 || /^request_/.test(code)) return '请求参数不被支持，可能是当前模型不支持该用法。' + (raw ? '（' + raw + '）' : '');
    if (/^internal_/.test(code) || status >= 500) return '服务端暂时异常（' + (status || code) + '），请稍后重试。';
    if (/abort/i.test(raw) || (err && err.name === 'AbortError')) return '已中止。';
    if (/failed to fetch|networkerror|load failed/i.test(raw)) {
      return '网络请求失败（请检查网络连接，或确认所填 Base URL 支持浏览器跨域请求）。';
    }
    return raw || '未知错误，请重试。';
  }

  /** 读取标准 OpenAI SSE 响应流 */
  async function readSseStream(response, onDelta) {
    if (!response.body || typeof response.body.getReader !== 'function') {
      const json = await response.json();
      const text = (json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content) || '';
      if (text && onDelta) onDelta(text, text);
      return text;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let full = '';

    while (true) {
      const step = await reader.read();
      if (step.done) break;
      buffer += decoder.decode(step.value, { stream: true });

      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line || line.indexOf('data:') !== 0) continue;
        const dataStr = line.slice(5).trim();
        if (dataStr === '[DONE]') return full;
        try {
          const chunk = JSON.parse(dataStr);
          if (chunk && chunk.error) {
            const err = new Error(chunk.error.message || 'STREAM_ERROR');
            err.error = chunk.error;
            throw err;
          }
          const delta = chunk.choices && chunk.choices[0] && chunk.choices[0].delta;
          const content = (delta && delta.content) ||
            (chunk.choices && chunk.choices[0] && chunk.choices[0].message && chunk.choices[0].message.content) || '';
          if (content) {
            full += content;
            if (onDelta) onDelta(content, full);
          }
        } catch (parseErr) {
          if (parseErr && parseErr.error) throw parseErr;
        }
      }
    }
    return full;
  }

  async function fetchOpenAiSse(url, headers, payload, signal, onDelta) {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal
    });

    if (!res.ok) {
      let errBody = null;
      const text = await res.text().catch(() => '');
      try { errBody = JSON.parse(text); } catch (e) { /* 非 JSON 错误 */ }
      const err = new Error((errBody && errBody.error && errBody.error.message) || text || ('HTTP ' + res.status));
      err.status = res.status;
      if (errBody && errBody.error) err.error = errBody.error;
      throw err;
    }

    return readSseStream(res, onDelta);
  }

  /**
   * 统一流式对话入口
   */
  async function streamChat(opts) {
    if (engine === 'workbuddy') {
      const cloud = initWorkBuddy();
      const base = {
        model: opts.model,
        messages: opts.messages,
        stream: true,
        temperature: typeof opts.temperature === 'number' ? opts.temperature : 0.4,
        signal: opts.signal
      };
      const runWb = async (withJson) => {
        const payload = Object.assign({}, base);
        if (withJson) payload.response_format = { type: 'json_object' };
        let full = '';
        for await (const chunk of cloud.llm.chat.completions.create(payload)) {
          const delta = chunk.choices && chunk.choices[0] && chunk.choices[0].delta;
          if (delta && delta.content) {
            full += delta.content;
            if (opts.onDelta) opts.onDelta(delta.content, full);
          }
        }
        return full;
      };
      try {
        return await runWb(!!opts.json);
      } catch (err) {
        const code = (err && err.error && err.error.code) || '';
        if (opts.json && /^request_/.test(code) && !/stream_required/.test(code)) {
          return runWb(false);
        }
        err.humanMessage = humanize(err);
        throw err;
      }
    }

    const isProxy = engine === 'proxy';
    const direct = isProxy ? null : readDirectConfig();
    if (!isProxy && (!direct.apiKey || !direct.baseUrl)) {
      const err = new Error('NO_API_KEY');
      err.code = 'NO_API_KEY';
      err.humanMessage = humanize(err);
      throw err;
    }

    const targetUrl = isProxy ? '/api/chat' : (direct.baseUrl + '/chat/completions');
    const headers = { 'Content-Type': 'application/json' };
    if (!isProxy) headers['Authorization'] = 'Bearer ' + direct.apiKey;

    const basePayload = {
      model: opts.model || (direct && direct.model) || 'qwen-plus',
      messages: opts.messages,
      stream: true,
      temperature: typeof opts.temperature === 'number' ? opts.temperature : 0.4
    };

    const runHttp = (withJson) => {
      const payload = Object.assign({}, basePayload);
      if (withJson) payload.response_format = { type: 'json_object' };
      return fetchOpenAiSse(targetUrl, headers, payload, opts.signal, opts.onDelta);
    };

    try {
      return await runHttp(!!opts.json);
    } catch (err) {
      if (opts.json && err && err.status === 400) {
        try {
          return await runHttp(false);
        } catch (retryErr) {
          retryErr.humanMessage = humanize(retryErr);
          throw retryErr;
        }
      }
      err.humanMessage = humanize(err);
      throw err;
    }
  }

  /** 测试直连配置是否可用 */
  async function testDirectConfig(draft) {
    const baseUrl = String(draft.baseUrl || '').trim().replace(/\/+$/, '');
    const apiKey = String(draft.apiKey || '').trim();
    const model = String(draft.model || 'qwen-plus').trim();
    if (!baseUrl || !apiKey) {
      throw new Error('请填写完整的 Base URL 和 API Key');
    }
    const res = await fetch(baseUrl + '/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + apiKey
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: '回复 OK' }],
        max_tokens: 8
      })
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      let errObj = null;
      try { errObj = JSON.parse(text); } catch (e) {}
      const err = new Error((errObj && errObj.error && errObj.error.message) || ('HTTP ' + res.status));
      err.status = res.status;
      if (errObj && errObj.error) err.error = errObj.error;
      throw new Error(humanize(err));
    }
    return true;
  }

  global.Cloud = {
    detectEngine,
    getEngine,
    isReady,
    readDirectConfig,
    saveDirectConfig,
    clearDirectConfig,
    testDirectConfig,
    listModels,
    streamChat,
    humanize
  };
})(window);
