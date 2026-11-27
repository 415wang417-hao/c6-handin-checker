/**
 * 云服务适配层
 * ---------------------------------------------------------------
 * 只做三件事：
 *   1. 用 publicConfig 初始化 SDK（endpoint + publishableKey，缺一不可）
 *   2. 拉模型列表
 *   3. 把流式对话包装成一个「边收边回调」的 Promise
 *
 * 密钥问题：前端不持有任何模型密钥。请求打到本应用的云服务数据面，
 * 由服务端换取上游凭证，所以这里没有、也不该有任何 API Key。
 */
(function (global) {
  'use strict';

  const CONFIG = global.APP_CONFIG.cloud;
  let client = null;
  let initError = null;

  function init() {
    if (client) return client;
    if (initError) throw initError;
    if (!global.WorkBuddyCloud || typeof global.WorkBuddyCloud.createWorkBuddyCloud !== 'function') {
      initError = new Error('SDK_LOAD_FAILED');
      throw initError;
    }
    client = global.WorkBuddyCloud.createWorkBuddyCloud({
      endpoint: CONFIG.endpoint,
      publishableKey: CONFIG.publishableKey,
      oauthRelayBaseUrl: CONFIG.oauthRelayBaseUrl
    });
    return client;
  }

  async function listModels() {
    const cloud = init();
    const models = await cloud.llm.models.list();
    if (!Array.isArray(models)) return [];
    return models.filter((m) => m && m.disabled !== true);
  }

  /** 把 SDK 抛出的错误翻译成人话 */
  function humanize(err) {
    const code = (err && err.error && err.error.code) || (err && err.code) || '';
    const raw = (err && err.error && err.error.message) || (err && err.message) || '';
    if (code === 'SDK_LOAD_FAILED') return '模型服务加载失败：请检查网络后刷新页面。';
    if (/^auth_/.test(code)) return '调用凭据校验失败（可能是页面域名与登记域名不一致）。请从正式链接打开本页。';
    if (code === 'quota_rate_limited') return '请求太密了，歇十几秒再试一次。';
    if (/^quota_/.test(code)) return '今天的模型额度用完了，明天再来批。';
    if (code === 'gateway_stream_interrupted') return '网络中途断了，已经收到的内容保留着，可以点重试。';
    if (/^(gateway_|model_)/.test(code)) return '模型服务暂时不可用，稍后重试。';
    if (/^request_stream_required/.test(code)) return '调用参数有误（流式参数缺失）。';
    if (/^request_/.test(code)) return '请求参数不被支持，可能是当前模型不支持该用法。' + (raw ? '（' + raw + '）' : '');
    if (/^internal_/.test(code)) return '服务内部错误' + (err && err.requestId ? '，编号 ' + err.requestId : '') + '。';
    if (/abort/i.test(raw)) return '已中止。';
    return raw || '未知错误，请重试。';
  }

  /**
   * 流式对话
   * @param {object} opts
   * @param {string} opts.model
   * @param {Array<{role:string, content:string}>} opts.messages  第一条必须是 system
   * @param {boolean} [opts.json] 是否要求返回 JSON
   * @param {AbortSignal} [opts.signal]
   * @param {(text:string, full:string)=>void} [opts.onDelta]
   * @returns {Promise<string>} 完整文本
   */
  async function streamChat(opts) {
    const cloud = init();
    const base = {
      model: opts.model,
      messages: opts.messages,
      stream: true,
      temperature: typeof opts.temperature === 'number' ? opts.temperature : 0.4,
      signal: opts.signal
    };

    const run = async (withJson) => {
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
      return await run(!!opts.json);
    } catch (err) {
      // 少数模型不支持 response_format：去掉它再试一次，而不是直接失败
      const code = (err && err.error && err.error.code) || '';
      if (opts.json && /^request_/.test(code) && !/stream_required/.test(code)) {
        return run(false);
      }
      err.humanMessage = humanize(err);
      throw err;
    }
  }

  global.Cloud = { init, listModels, streamChat, humanize };
})(window);
