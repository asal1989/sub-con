'use strict';

const { HttpError } = require('./http-error');

function createRouter() {
  const routes = [];

  function add(method, path, handler) {
    routes.push({
      method,
      pattern: compilePath(path),
      handler,
    });
  }

  return {
    get: (path, handler) => add('GET', path, handler),
    post: (path, handler) => add('POST', path, handler),
    patch: (path, handler) => add('PATCH', path, handler),
    async handle(request) {
      const match = routes
        .filter((route) => route.method === request.method)
        .map((route) => ({ route, params: route.pattern.match(request.pathname) }))
        .find((entry) => entry.params);

      if (!match) {
        return {
          status: 404,
          body: {
            error: 'Route not found',
            method: request.method,
            path: request.pathname,
          },
        };
      }

      try {
        const result = await match.route.handler({
          ...request,
          params: match.params,
        });
        return normalizeResult(result);
      } catch (error) {
        return normalizeError(error);
      }
    },
  };
}

function compilePath(path) {
  const names = [];
  const source = path
    .split('/')
    .map((part) => {
      if (part.startsWith(':')) {
        names.push(part.slice(1));
        return '([^/]+)';
      }
      return escapeRegExp(part);
    })
    .join('/');
  const regex = new RegExp(`^${source}$`);

  return {
    match(pathname) {
      const match = regex.exec(pathname);
      if (!match) {
        return null;
      }

      return names.reduce((params, name, index) => {
        params[name] = decodeURIComponent(match[index + 1]);
        return params;
      }, {});
    },
  };
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeResult(result) {
  if (!result) {
    return { status: 204, body: {} };
  }

  return {
    status: result.status || 200,
    body: result.body === undefined ? result : result.body,
    headers: result.headers || {},
  };
}

function normalizeError(error) {
  if (error instanceof HttpError || error.statusCode) {
    return {
      status: error.statusCode,
      body: {
        error: error.message,
        details: error.details,
      },
    };
  }

  return {
    status: 500,
    body: {
      error: 'Internal server error',
      details: error.message,
    },
  };
}

module.exports = {
  createRouter,
};

