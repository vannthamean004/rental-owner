import {
  SESSION_COOKIE_NAME,
  CSRF_COOKIE_NAME,
  parseCookies,
  verifySessionToken,
  verifyCsrfToken
} from '../services/session.js';

export function createRequireOwner({ sessionSecret, ownerRepository }) {
  if (!sessionSecret) {
    throw new Error('SESSION_SECRET is required');
  }

  return async function requireOwner(req, res, next) {
    const cookies = parseCookies(req.get('cookie'));
    const payload = verifySessionToken(
      cookies[SESSION_COOKIE_NAME],
      sessionSecret
    );

    if (!payload) {
      return res.status(401).json({
        success: false,
        data: null,
        error: {
          code: 'AUTH_REQUIRED',
          message: 'Authentication is required'
        }
      });
    }

    if (
      process.env.NODE_ENV === 'production' &&
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)
    ) {
      const csrfToken = req.get('x-csrf-token');
      if (
        !verifyCsrfToken(
          csrfToken,
          cookies[CSRF_COOKIE_NAME]
        )
      ) {
        return res.status(403).json({
          success: false,
          data: null,
          error: {
            code: 'CSRF_TOKEN_REQUIRED',
            message: 'A valid CSRF token is required'
          }
        });
      }
    }

    if (!ownerRepository) {
      req.ownerId = payload.ownerId;
      return next();
    }

    try {
      const owner = await ownerRepository.findById(payload.ownerId);
      if (!owner || owner.status !== 'active') {
        return res.status(401).json({
          success: false,
          data: null,
          error: {
            code: 'AUTH_REQUIRED',
            message: 'Authentication is required'
          }
        });
      }

      req.ownerId = owner.id;
      req.owner = owner;
      return next();
    } catch (error) {
      return next(error);
    }
  };
}
