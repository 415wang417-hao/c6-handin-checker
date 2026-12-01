'use strict';

/**
 * 零依赖本地全栈服务：托管 app/ 静态前端 + /api/* 环境变量代理
 * 用法：
 *   DASHSCOPE_API_KEY=sk-... node server/server.js
 * 或把密钥放进项目根目录 .env 文件后直接运行：
 *   node server/server.js
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const { getBackendConfig, sendJson, proxyChat } = require('../api/_shared');

const ROOT = path.resolve(__dirname, '..');
const APP_DIR = path.join(ROOT, 'app');

function loadDotEnv() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (!(k in process.env)) process.env[k] = v;
  }
}

loadDotEnv();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

const PORT = Number(process.env.PORT || 8080);

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (urlPath === '/api/health' && req.method === 'GET') {
    const cfg = getBackendConfig();
    return sendJson(res, 200, { ok: true, configured: cfg.configured, models: cfg.configured ? cfg.models : [] });
  }
  if (urlPath === '/api/models' && req.method === 'GET') {
    const cfg = getBackendConfig();
    return sendJson(res, 200, { models: cfg.configured ? cfg.models : [] });
  }
  if (urlPath === '/api/chat' && req.method === 'POST') {
    return proxyChat(req, res);
  }

  // 静态文件托管（防目录穿越）
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const safePath = path.normalize(path.join(APP_DIR, rel));
  if (!safePath.startsWith(APP_DIR)) {
    res.statusCode = 403;
    return res.end('Forbidden');
  }

  fs.readFile(safePath, (err, content) => {
    if (err) {
      res.statusCode = 404;
      return res.end('Not Found');
    }
    const ext = path.extname(safePath).toLowerCase();
    res.statusCode = 200;
    res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
    res.end(content);
  });
});

server.listen(PORT, '127.0.0.1', () => {
  const cfg = getBackendConfig();
  console.log(`[交卷官] http://127.0.0.1:${PORT}  |  环境变量代理: ${cfg.configured ? '已就绪 (' + cfg.defaultModel + ')' : '未配置密钥（前端可自填 Key）'}`);
});
