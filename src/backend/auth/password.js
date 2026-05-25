'use strict';

const crypto = require('node:crypto');

const ITERATIONS = 210000;
const KEY_LENGTH = 32;
const DIGEST = 'sha256';

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('base64url');
  const hash = crypto.pbkdf2Sync(String(password), salt, ITERATIONS, KEY_LENGTH, DIGEST).toString('base64url');
  return `pbkdf2:${DIGEST}:${ITERATIONS}:${salt}:${hash}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash) {
    return false;
  }
  if (storedHash.startsWith('pbkdf2:')) {
    return verifyPbkdf2(password, storedHash);
  }
  return false;
}

function verifyPbkdf2(password, storedHash) {
  const [, digest, iterationsRaw, salt, expected] = storedHash.split(':');
  const iterations = Number(iterationsRaw);
  if (!digest || !iterations || !salt || !expected) {
    return false;
  }
  const actual = crypto.pbkdf2Sync(String(password), salt, iterations, KEY_LENGTH, digest).toString('base64url');
  return timingSafeEqual(actual, expected);
}

function timingSafeEqual(left, right) {
  const leftBuffer = Buffer.from(String(left));
  const rightBuffer = Buffer.from(String(right));
  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }
  return crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

module.exports = {
  hashPassword,
  verifyPassword,
};
