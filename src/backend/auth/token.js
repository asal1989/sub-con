'use strict';

const crypto = require('node:crypto');

const DEV_FALLBACK_SECRET = 'dev-secret-change-me';

function resolveSecret(explicit) {
  if (explicit) {
    return explicit;
  }
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('JWT_SECRET environment variable is required in production');
    }
    return DEV_FALLBACK_SECRET;
  }
  if (process.env.NODE_ENV === 'production' && secret === DEV_FALLBACK_SECRET) {
    throw new Error('JWT_SECRET must not be the development default in production');
  }
  return secret;
}

function signToken(payload, secret) {
  const resolved = resolveSecret(secret);
  const header = { alg: 'HS256', typ: 'JWT' };
  const body = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 8,
  };
  const unsigned = `${base64Url(JSON.stringify(header))}.${base64Url(JSON.stringify(body))}`;
  const signature = crypto.createHmac('sha256', resolved).update(unsigned).digest('base64url');
  return `${unsigned}.${signature}`;
}

function verifyToken(token, secret) {
  if (!token) {
    return null;
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    return null;
  }

  const resolved = resolveSecret(secret);
  const [encodedHeader, encodedBody, signature] = parts;
  const expected = crypto.createHmac('sha256', resolved).update(`${encodedHeader}.${encodedBody}`).digest('base64url');
  const signatureBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (signatureBuffer.length !== expectedBuffer.length) {
    return null;
  }
  if (!crypto.timingSafeEqual(signatureBuffer, expectedBuffer)) {
    return null;
  }

  const payload = JSON.parse(Buffer.from(encodedBody, 'base64url').toString('utf8'));
  if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) {
    return null;
  }
  return payload;
}

function base64Url(value) {
  return Buffer.from(value).toString('base64url');
}

module.exports = {
  signToken,
  verifyToken,
};

