'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

function storageRoot() {
  return path.resolve(process.cwd(), process.env.STORAGE_DIR || 'storage/documents');
}

async function saveDocumentFile({ storageKey, contentBase64 }) {
  const root = storageRoot();
  await fs.mkdir(root, { recursive: true });
  const safeKey = path.basename(storageKey);
  const filePath = path.join(root, safeKey);
  await fs.writeFile(filePath, Buffer.from(contentBase64 || '', 'base64'));
  return filePath;
}

async function readDocumentFile(storageKey) {
  const safeKey = path.basename(storageKey);
  const filePath = path.join(storageRoot(), safeKey);
  return fs.readFile(filePath);
}

function storageProviderStatus() {
  const provider = process.env.STORAGE_PROVIDER || 'local';
  if (provider === 'local') {
    return { provider, configured: true, detail: storageRoot() };
  }
  if (provider === 's3') {
    return {
      provider,
      configured: Boolean(process.env.S3_BUCKET && process.env.S3_REGION),
      detail: process.env.S3_BUCKET || 'S3_BUCKET missing',
    };
  }
  if (provider === 'azure') {
    return {
      provider,
      configured: Boolean(process.env.AZURE_STORAGE_CONTAINER),
      detail: process.env.AZURE_STORAGE_CONTAINER || 'AZURE_STORAGE_CONTAINER missing',
    };
  }
  return { provider, configured: false, detail: 'Unsupported storage provider' };
}

module.exports = {
  readDocumentFile,
  saveDocumentFile,
  storageProviderStatus,
};
