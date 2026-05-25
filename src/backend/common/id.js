'use strict';

const crypto = require('node:crypto');

function createId(prefix) {
  const id = crypto.randomUUID();
  return prefix ? `${prefix}_${id}` : id;
}

function nextCode(prefix, count) {
  return `${prefix}-${String(count + 1).padStart(4, '0')}`;
}

module.exports = {
  createId,
  nextCode,
};

