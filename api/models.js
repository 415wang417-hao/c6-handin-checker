'use strict';

const { getBackendConfig, sendJson } = require('./_shared');

module.exports = async function handler(req, res) {
  const cfg = getBackendConfig();
  return sendJson(res, 200, {
    models: cfg.configured ? cfg.models : []
  });
};
