'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');
const { createId } = require('./common/id');
const { createRouter } = require('./common/router');
const { createInMemoryStore } = require('./data/in-memory-store');
const { createPostgresStore } = require('./data/postgres-store');
const { loadEnv } = require('./config/env');
const { verifyToken } = require('./auth/token');
const { HttpError } = require('./common/http-error');
const { registerAuthRoutes } = require('./modules/auth/routes');
const { registerSubcontractorRoutes } = require('./modules/subcontractors/routes');
const { registerProjectRoutes } = require('./modules/projects/routes');
const { registerWorkOrderRoutes } = require('./modules/work-orders/routes');
const { registerMeasurementBookRoutes } = require('./modules/measurement-books/routes');
const { registerBillRoutes } = require('./modules/bills/routes');
const { registerApprovalRoutes } = require('./modules/approvals/routes');
const { registerPaymentRoutes } = require('./modules/payments/routes');
const { registerReportRoutes } = require('./modules/reports/routes');
const { registerAuditRoutes } = require('./modules/audit/routes');
const { registerDocumentRoutes } = require('./modules/documents/routes');
const { registerNotificationRoutes } = require('./modules/notifications/routes');
const { registerAdminRoutes } = require('./modules/admin/routes');
const { registerFinanceRoutes } = require('./modules/finance/routes');
const { registerAiRoutes } = require('./modules/ai/routes');
const { runReadinessChecks } = require('./health/readiness');

function createApp(options = {}) {
  loadEnv(options.envPath);
  const store = options.store || createDefaultStore(options);
  const router = createRouter();
  const context = {
    store,
    now: options.now || (() => new Date().toISOString()),
    createId: options.createId || createId,
  };

  router.get('/health', async () => {
    const checks = await runReadinessChecks();
    const ready = checks.every((check) => check.ok);
    return {
      status: ready ? 200 : 503,
      body: {
        status: ready ? 'ok' : 'degraded',
        service: 'subcontractor-billing-api',
        checks,
      },
    };
  });

  registerAuthRoutes(router, context);
  registerSubcontractorRoutes(router, context);
  registerProjectRoutes(router, context);
  registerWorkOrderRoutes(router, context);
  registerMeasurementBookRoutes(router, context);
  registerBillRoutes(router, context);
  registerApprovalRoutes(router, context);
  registerPaymentRoutes(router, context);
  registerReportRoutes(router, context);
  registerAuditRoutes(router, context);
  registerDocumentRoutes(router, context);
  registerNotificationRoutes(router, context);
  registerAdminRoutes(router, context);
  registerFinanceRoutes(router, context);
  registerAiRoutes(router, context);

  return async function app(req, res) {
    const requestUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (req.method === 'GET' && !requestUrl.pathname.startsWith('/api/') && requestUrl.pathname !== '/health') {
      serveStatic(requestUrl.pathname, res);
      return;
    }

    try {
      const response = await router.handle({
        method: req.method,
        pathname: requestUrl.pathname,
        query: Object.fromEntries(requestUrl.searchParams.entries()),
        body: await readJsonBody(req),
        headers: req.headers,
        socket: req.socket,
        user: authenticateRequest(req, requestUrl.pathname),
      });

      writeJson(res, response.status, response.body, response.headers);
    } catch (error) {
      writeJson(res, error.statusCode || 500, { error: error.message });
    }
  };
}

function authenticateRequest(req, pathname) {
  const publicApi = pathname === '/health' || pathname === '/api/v1/auth/login';
  if (!pathname.startsWith('/api/') || publicApi) {
    return null;
  }

  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : '';
  const user = verifyToken(token);
  if (!user) {
    throw new HttpError(401, 'Authentication required');
  }
  return user;
}

function serveStatic(pathname, res) {
  const publicDir = path.resolve(__dirname, '../../public');
  const requested = pathname === '/' ? '/index.html' : pathname;
  const normalized = path.normalize(requested).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(publicDir, normalized);

  if (!filePath.startsWith(publicDir)) {
    writeJson(res, 403, { error: 'Forbidden' });
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      fs.readFile(path.join(publicDir, 'index.html'), (fallbackError, fallbackContent) => {
        if (fallbackError) {
          writeJson(res, 404, { error: 'Not found' });
          return;
        }
        res.writeHead(200, withSecurityHeaders({ 'content-type': 'text/html; charset=utf-8' }));
        res.end(fallbackContent);
      });
      return;
    }

    res.writeHead(200, withSecurityHeaders({ 'content-type': contentType(filePath) }));
    res.end(content);
  });
}

function contentType(filePath) {
  const ext = path.extname(filePath);
  return {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.svg': 'image/svg+xml',
  }[ext] || 'application/octet-stream';
}

function createDefaultStore(options) {
  if (options.forceMemory) {
    return createInMemoryStore();
  }
  if (options.usePostgres || process.env.STORE_DRIVER === 'postgres') {
    return createPostgresStore();
  }
  return createInMemoryStore();
}

const MAX_BODY_BYTES = Number(process.env.MAX_REQUEST_BODY_BYTES || 1024 * 1024);

function readJsonBody(req) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return Promise.resolve({});
  }
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let aborted = false;

    req.on('data', (chunk) => {
      if (aborted) {
        return;
      }
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        aborted = true;
        const error = new Error('Request body too large');
        error.statusCode = 413;
        req.destroy(error);
        reject(error);
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (aborted) {
        return;
      }
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(raw));
      } catch (error) {
        reject(Object.assign(new Error('Invalid JSON request body'), { statusCode: 400 }));
      }
    });

    req.on('error', (error) => {
      if (!aborted) {
        reject(error);
      }
    });
  });
}

function writeJson(res, status, body, headers = {}) {
  const contentTypeHeader = headers['content-type'] || headers['Content-Type'];
  if (typeof body === 'string' && contentTypeHeader) {
    res.writeHead(status, withSecurityHeaders(headers));
    res.end(body);
    return;
  }

  res.writeHead(status, withSecurityHeaders({
    'content-type': 'application/json; charset=utf-8',
    ...headers,
  }));
  res.end(JSON.stringify(body, null, 2));
}

function withSecurityHeaders(headers = {}) {
  return {
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'SAMEORIGIN',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'permissions-policy': 'camera=(), microphone=(), geolocation=(self)',
    'content-security-policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-src 'self' data: blob:; connect-src 'self';",
    ...headers,
  };
}

module.exports = {
  createApp,
};
