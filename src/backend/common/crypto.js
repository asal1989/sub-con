'use strict';

const crypto = require('node:crypto');

const ALGO = 'aes-256-gcm';
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const ENCRYPTED_PREFIX = 'enc:v1:';

function resolveKey() {
  const raw = process.env.FIELD_ENCRYPTION_KEY;
  if (!raw) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('FIELD_ENCRYPTION_KEY environment variable is required in production');
    }
    return crypto.createHash('sha256').update('dev-field-key-change-me').digest();
  }
  let key;
  if (/^[0-9a-f]{64}$/i.test(raw)) {
    key = Buffer.from(raw, 'hex');
  } else {
    key = Buffer.from(raw, 'base64');
  }
  if (key.length !== 32) {
    throw new Error('FIELD_ENCRYPTION_KEY must decode to 32 bytes (hex64 or base64)');
  }
  return key;
}

function encryptField(plaintext) {
  if (plaintext === null || plaintext === undefined || plaintext === '') {
    return null;
  }
  if (typeof plaintext === 'string' && plaintext.startsWith(ENCRYPTED_PREFIX)) {
    return plaintext;
  }
  const key = resolveKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGO, key, iv);
  const enc = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENCRYPTED_PREFIX}${iv.toString('base64url')}.${tag.toString('base64url')}.${enc.toString('base64url')}`;
}

function decryptField(value) {
  if (!value) {
    return null;
  }
  if (typeof value !== 'string' || !value.startsWith(ENCRYPTED_PREFIX)) {
    return value;
  }
  const body = value.slice(ENCRYPTED_PREFIX.length);
  const parts = body.split('.');
  if (parts.length !== 3) {
    return null;
  }
  const [ivPart, tagPart, dataPart] = parts;
  const iv = Buffer.from(ivPart, 'base64url');
  const tag = Buffer.from(tagPart, 'base64url');
  const data = Buffer.from(dataPart, 'base64url');
  if (iv.length !== IV_LENGTH || tag.length !== TAG_LENGTH) {
    return null;
  }
  const key = resolveKey();
  const decipher = crypto.createDecipheriv(ALGO, key, iv);
  decipher.setAuthTag(tag);
  const dec = Buffer.concat([decipher.update(data), decipher.final()]);
  return dec.toString('utf8');
}

module.exports = {
  encryptField,
  decryptField,
};
