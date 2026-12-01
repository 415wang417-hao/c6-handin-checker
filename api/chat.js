'use strict';

const { sendJson, proxyChat } = require('./_shared');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: { code: 'method_not_allowed', message: 'Only POST is allowed.' } });
  }
  return proxyChat(req, res);
};
