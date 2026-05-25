'use strict';

const { badRequest } = require('./http-error');

function requireFields(body, fields) {
  const missing = fields.filter((field) => body[field] === undefined || body[field] === null || body[field] === '');
  if (missing.length > 0) {
    throw badRequest('Missing required fields', { missing });
  }
}

function requireArray(body, field) {
  if (!Array.isArray(body[field])) {
    throw badRequest(`${field} must be an array`);
  }
}

module.exports = {
  requireArray,
  requireFields,
};

