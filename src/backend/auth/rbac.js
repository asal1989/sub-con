'use strict';

const { HttpError } = require('../common/http-error');

function requireAuth(user) {
  if (!user) {
    throw new HttpError(401, 'Authentication required');
  }
}

function requireAnyRole(user, roles) {
  requireAuth(user);
  if (!roles.includes(user.roleCode)) {
    throw new HttpError(403, 'You do not have permission for this action', {
      requiredRoles: roles,
      currentRole: user.roleCode,
    });
  }
}

module.exports = {
  requireAnyRole,
  requireAuth,
};

