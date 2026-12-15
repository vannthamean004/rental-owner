import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AuthApiError,
  getCurrentOwner,
  getCsrfToken,
  loginOwner,
  logoutOwner,
  registerOwner,
  setCsrfToken
} from '../src/services/auth-api.js';

describe('auth API client', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    setCsrfToken('');
  });

  it('registerOwner sends credentials and receives a CSRF token', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          owner: { id: 1, email: 'owner@example.com' },
          csrfToken: 'csrf-from-register'
        }
      })
    });
    vi.stubGlobal('fetch', fetchMock);

    const data = await registerOwner({
      name: 'Owner One',
      email: 'owner@example.com',
      password: 'correct horse battery'
    });

    expect(data.owner.email).toBe('owner@example.com');
    expect(getCsrfToken()).toBe('csrf-from-register');
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/register',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
        headers: expect.objectContaining({
          'Content-Type': 'application/json'
        })
      })
    );
  });

  it('loginOwner sends credentials and stores the CSRF token', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          owner: { id: 1, email: 'owner@example.com' },
          csrfToken: 'csrf-from-login'
        }
      })
    }));

    await loginOwner({
      email: 'owner@example.com',
      password: 'correct horse battery'
    });

    expect(getCsrfToken()).toBe('csrf-from-login');
  });

  it('getCurrentOwner requests the authenticated owner with credentials', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          owner: { id: 1, email: 'owner@example.com' },
          csrfToken: 'csrf-restored-from-session'
        }
      })
    });
    vi.stubGlobal('fetch', fetchMock);

    const data = await getCurrentOwner();

    expect(data.owner.id).toBe(1);
    expect(getCsrfToken()).toBe('csrf-restored-from-session');
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/me',
      expect.objectContaining({
        method: 'GET',
        credentials: 'include'
      })
    );
  });

  it('logoutOwner sends CSRF and clears the local token', async () => {
    setCsrfToken('csrf-before-logout');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: { loggedOut: true }
      })
    }));

    await logoutOwner();

    expect(getCsrfToken()).toBe('');
  });

  it('request failures expose backend error code and message', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({
        success: false,
        error: {
          code: 'AUTH_REQUIRED',
          message: 'Invalid email or password'
        }
      })
    }));

    await expect(loginOwner({
      email: 'owner@example.com',
      password: 'wrong password'
    })).rejects.toBeInstanceOf(AuthApiError);

    await expect(loginOwner({
      email: 'owner@example.com',
      password: 'wrong password'
    })).rejects.toMatchObject({
      code: 'AUTH_REQUIRED',
      message: 'Invalid email or password',
      status: 401
    });
  });
});
