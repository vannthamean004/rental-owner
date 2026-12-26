import { Router } from 'express';
import { hashPassword, verifyPassword } from '../services/password.js';
import {
  CSRF_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  createCsrfToken,
  createSessionToken,
  parseCookies,
  REMEMBERED_SESSION_MAX_AGE_MS,
  serializeCsrfCookie,
  serializeExpiredCookie,
  serializeSessionCookie,
  verifySessionToken
} from '../services/session.js';

function publicOwner(owner) {
  if (!owner) {
    return null;
  }

  return {
    id: owner.id,
    name: owner.name,
    email: owner.email,
    phone: owner.phone,
    bankName: owner.bankName || '',
    bankAccountName: owner.bankAccountName || '',
    bankAccountNumber: owner.bankAccountNumber || '',
    bankCurrency: owner.bankCurrency || 'USD',
    exchangeRateKhrPerUsd: owner.exchangeRateKhrPerUsd ?? null,
    signatureDataUrl: owner.signatureDataUrl || '',
    paymentQrDataUrl: owner.paymentQrDataUrl || '',
    status: owner.status
  };
}

function validateOwnerInput({ name, email, password }, requireName = true) {
  if (requireName && (typeof name !== 'string' || name.trim().length < 2)) {
    return 'VALIDATION_ERROR';
  }
  if (typeof email !== 'string' || !email.includes('@')) {
    return 'VALIDATION_ERROR';
  }
  if (typeof password !== 'string' || password.length < 8) {
    return 'VALIDATION_ERROR';
  }
  return null;
}

export function createAuthRouter({ ownerRepository, sessionSecret }) {
  if (!ownerRepository) {
    throw new Error('Owner repository is required');
  }
  if (!sessionSecret) {
    throw new Error('SESSION_SECRET is required');
  }

  const router = Router();

  router.post('/register', async (req, res, next) => {
    try {
      const validationError = validateOwnerInput(req.body || {});
      if (validationError) {
        return res.status(400).json({
          success: false,
          error: {
            code: validationError,
            message: 'Name, email and password are invalid'
          }
        });
      }

      const passwordHash = await hashPassword(req.body.password);
      const owner = await ownerRepository.create({
        name: req.body.name.trim(),
        email: req.body.email.trim().toLowerCase(),
        passwordHash,
        phone: req.body.phone ?? null
      });
      const token = createSessionToken(owner.id, sessionSecret);
      const csrfToken = createCsrfToken();

      res.set('Set-Cookie', [
        serializeSessionCookie(token),
        serializeCsrfCookie(csrfToken)
      ]);

      res.status(201).json({
        success: true,
        data: {
          owner: publicOwner(owner),
          csrfToken
        },
        error: null
      });
    } catch (error) {
      if (error.code === 'EMAIL_EXISTS') {
        return res.status(409).json({
          success: false,
          data: null,
          error: {
            code: 'EMAIL_EXISTS',
            message: 'An owner with this email already exists'
          }
        });
      }
      if (error.code === 'VALIDATION_ERROR') {
        return res.status(400).json({
          success: false,
          data: null,
          error: {
            code: 'VALIDATION_ERROR',
            message: error.message
          }
        });
      }
      next(error);
    }
  });

  router.post('/login', async (req, res, next) => {
    try {
      const body = req.body || {};
      const validationError = validateOwnerInput(
        body,
        false
      );
      if (validationError) {
        return res.status(400).json({
          success: false,
          data: null,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Email and password are invalid'
          }
        });
      }

      const owner = await ownerRepository.findByEmail(
        body.email.trim().toLowerCase()
      );
      const isValid =
        owner &&
        owner.status === 'active' &&
        await verifyPassword(body.password, owner.passwordHash);

      if (!isValid) {
        return res.status(401).json({
          success: false,
          data: null,
          error: {
            code: 'AUTH_REQUIRED',
            message: 'Invalid email or password'
          }
        });
      }

      const sessionMaxAgeMs =
        body.rememberMe === true
          ? REMEMBERED_SESSION_MAX_AGE_MS
          : undefined;
      const token = createSessionToken(
        owner.id,
        sessionSecret,
        sessionMaxAgeMs === undefined
          ? undefined
          : Date.now() + sessionMaxAgeMs
      );
      const csrfToken = createCsrfToken();
      res.set('Set-Cookie', [
        serializeSessionCookie(token, sessionMaxAgeMs),
        serializeCsrfCookie(csrfToken)
      ]);

      res.status(200).json({
        success: true,
        data: {
          owner: publicOwner(owner),
          csrfToken
        },
        error: null
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/logout', (req, res) => {
    res.set('Set-Cookie', [
      serializeExpiredCookie(SESSION_COOKIE_NAME),
      serializeExpiredCookie(CSRF_COOKIE_NAME)
    ]);

    res.status(200).json({
      success: true,
      data: {
        loggedOut: true
      },
      error: null
    });
  });

  router.get('/me', async (req, res, next) => {
    try {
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

      const owner = await ownerRepository.findByIdWithSignature(
        payload.ownerId
      );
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

      const csrfToken = cookies[CSRF_COOKIE_NAME] || createCsrfToken();
      if (!cookies[CSRF_COOKIE_NAME]) {
        res.append('Set-Cookie', serializeCsrfCookie(csrfToken));
      }

      res.status(200).json({
        success: true,
        data: {
          owner: publicOwner(owner),
          csrfToken
        },
        error: null
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
