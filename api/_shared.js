'use strict';

/**
 * 服务端环境变量代理公共逻辑（供 Vercel Serverless Functions 与本地 server.js 复用）
 * 所有密钥只从环境变量读取，绝不硬编码。
 */

function getBackendConfig(env = process.env) {
  const apiKey = (env.DASHSCOPE_API_KEY || env.OPENAI_API_KEY || env.AI_API_KEY || '').trim();
  const baseUrl = (env.AI_BASE_URL || 'https://dashscope.aliyuncs.com/compatible-mode/v1').trim().replace(/\/+$/, '');
  const defaultModel = (env.AI_DEFAULT_MODEL || 'qwen-plus').trim();
  const models = [
    { id: defaultModel, name: `${defaultModel}（默认 · 服务端代理）` },
    { id: 'qwen-plus', name: 'Qwen-Plus（均衡）' },
    { id: 'qwen-turbo', name: 'Qwen-Turbo（极速）' },
    { id: 'qwen-max', name: 'Qwen-Max（旗舰）' }
  ].filter((item, idx, arr) => arr.findIndex((x) => x.id === item.id) === idx);

  return {
    configured: Boolean(apiKey),
    apiKey,
    baseUrl,
    defaultModel,
    models
  };
}

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

async function proxyChat(req, res, env = process.env) {
  const cfg = getBackendConfig(env);
  if (!cfg.configured) {
    return sendJson(res, 503, {
      error: { code: 'auth_not_configured', message: '服务端未配置 DASHSCOPE_API_KEY / OPENAI_API_KEY 环境变量。' }
    });
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (e) {
    return sendJson(res, 400, { error: { code: 'request_invalid_json', message: '请求体不是合法 JSON。' } });
  }

  const messages = Array.isArray(body.messages) ? body.messages : [];
  if (!messages.length) {
    return sendJson(res, 400, { error: { code: 'request_missing_messages', message: '缺少 messages 参数。' } });
  }

  const upstreamPayload = {
    model: typeof body.model === 'string' && body.model.trim() ? body.model.trim() : cfg.defaultModel,
    messages,
    stream: true,
    temperature: typeof body.temperature === 'number' ? body.temperature : 0.4
  };
  if (body.response_format) upstreamPayload.response_format = body.response_format;

  const ctrl = new AbortController();
  req.on('close', () => ctrl.abort());

  let upstream;
  try {
    upstream = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${cfg.apiKey}`
      },
      body: JSON.stringify(upstreamPayload),
      signal: ctrl.signal
    });
  } catch (err) {
    if (ctrl.signal.aborted) return;
    return sendJson(res, 502, {
      error: { code: 'gateway_upstream_error', message: err.message || '上游模型请求失败。' }
    });
  }

  if (!upstream.ok) {
    const errText = await upstream.text().catch(() => '');
    res.statusCode = upstream.status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(errText || JSON.stringify({ error: { message: `HTTP ${upstream.status}` } }));
    return;
  }

  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');

  const reader = upstream.body.getReader();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      res.write(Buffer.from(value));
    }
  } catch (err) {
    // 客户端主动中止时静默结束
  } finally {
    res.end();
  }
}

module.exports = { getBackendConfig, sendJson, proxyChat };
