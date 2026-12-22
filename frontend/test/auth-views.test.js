import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import LoginView from '../src/views/LoginView.vue';
import RegisterView from '../src/views/RegisterView.vue';
import * as authApi from '../src/services/auth-api.js';

function createViewApp(component) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', component: LoginView },
      { path: '/register', component: RegisterView },
      { path: '/dashboard', component: { template: '<h1>Dashboard</h1>' } }
    ]
  });
  const app = createApp(component);
  app.use(router);
  return { app, router };
}

describe('owner auth views', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('login view has email and password fields after mount', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createViewApp(LoginView);
    app.mount(host);
    await router.push('/login');
    await router.isReady();

    expect(host.querySelector('#login-email')).not.toBeNull();
    expect(host.querySelector('#login-password')).not.toBeNull();
    expect(host.querySelector('#login-remember-me')).not.toBeNull();
    expect(host.querySelector('.auth-forgot-password')).not.toBeNull();
    expect(host.querySelector('.auth-password-toggle')).not.toBeNull();

    app.unmount();
    host.remove();
  });

  it('passes the remember me choice to login', async () => {
    const loginSpy = vi.spyOn(authApi, 'loginOwner').mockResolvedValue({});
    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createViewApp(LoginView);
    app.mount(host);
    await router.push('/login');
    await router.isReady();

    host.querySelector('#login-email').value = 'owner@example.com';
    host.querySelector('#login-email').dispatchEvent(new Event('input'));
    host.querySelector('#login-password').value = 'correct horse battery';
    host.querySelector('#login-password').dispatchEvent(new Event('input'));
    host.querySelector('#login-remember-me').click();
    host.querySelector('form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true })
    );

    await vi.waitFor(() => {
      expect(loginSpy).toHaveBeenCalledWith({
        email: 'owner@example.com',
        password: 'correct horse battery',
        rememberMe: true
      });
    });

    app.unmount();
    host.remove();
  });

  it('reveals the password and explains unavailable password reset', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createViewApp(LoginView);
    app.mount(host);
    await router.push('/login');
    await router.isReady();

    const password = host.querySelector('#login-password');
    host.querySelector('.auth-password-toggle').click();
    await nextTick();
    expect(password.type).toBe('text');
    expect(host.querySelector('.auth-password-toggle').getAttribute('aria-label'))
      .toBe('Hide password');

    host.querySelector('.auth-forgot-password').click();
    await nextTick();
    expect(host.textContent).toContain(
      'Password reset is not available yet.'
    );

    app.unmount();
    host.remove();
  });

  it('register view renders owner registration fields', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createViewApp(RegisterView);
    app.mount(host);
    await router.push('/register');
    await router.isReady();

    expect(host.querySelector('#register-name')).not.toBeNull();
    expect(host.querySelector('#register-email')).not.toBeNull();
    expect(host.querySelector('#register-password')).not.toBeNull();

    app.unmount();
    host.remove();
  });

  it('login view shows API errors in the alert', async () => {
    vi.spyOn(authApi, 'loginOwner').mockRejectedValue(
      new Error('Invalid email or password')
    );
    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createViewApp(LoginView);
    app.mount(host);
    await router.push('/login');
    await router.isReady();

    host.querySelector('#login-email').value = 'owner@example.com';
    host.querySelector('#login-email').dispatchEvent(new Event('input'));
    host.querySelector('#login-password').value = 'wrong password';
    host.querySelector('#login-password').dispatchEvent(new Event('input'));
    host.querySelector('form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true })
    );

    await vi.waitFor(() => {
      expect(host.textContent).toContain('Invalid email or password');
    });

    app.unmount();
    host.remove();
  });
});
