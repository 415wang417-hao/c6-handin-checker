'use strict';

const { getBackendConfig, sendJson } = require('./_shared');

module.exports = async function handler(req, res) {
  const cfg = getBackendConfig();
  return sendJson(res, 200, {
    ok: true,
    configured: cfg.configured,
    models: cfg.configured ? cfg.models : []
  });
};
