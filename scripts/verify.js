'use strict';

/**
 * 本地快速自检脚本（npm run verify）
 * 启动本地服务并验证静态资源、本地 SDK 与 /api/health、/api/models 探活是否正常。
 */

const http = require('http');
const { spawn } = require('child_process');
const path = require('path');

const PORT = 18089;
const ROOT = path.resolve(__dirname, '..');

function fetchText(urlPath) {
  return new Promise((resolve, reject) => {
    http.get(`http://127.0.0.1:${PORT}${urlPath}`, (res) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { data += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    }).on('error', reject);
  });
}

async function main() {
  const proc = spawn(process.execPath, [path.join(ROOT, 'server', 'server.js')], {
    env: Object.assign({}, process.env, { PORT: String(PORT) }),
    stdio: ['ignore', 'pipe', 'pipe']
  });

  try {
    await new Promise((r) => setTimeout(r, 800));
    const checks = [
      { path: '/', mustContain: '交卷官' },
      { path: '/assets/vendor/workbuddy-cloud-sdk.js', mustContain: 'WorkBuddyCloud' },
      { path: '/assets/js/cloud.js', mustContain: 'readSseStream' },
      { path: '/api/health', mustContain: '"ok":true' },
      { path: '/api/models', mustContain: '"models"' }
    ];
    for (const c of checks) {
      const res = await fetchText(c.path);
      if (res.status !== 200 || !res.body.includes(c.mustContain)) {
        throw new Error(`Check failed for ${c.path}: status=${res.status}`);
      }
      console.log(`PASS ${c.path} (${res.status})`);
    }
    console.log('ALL LOCAL CHECKS PASSED.');
  } finally {
    proc.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
