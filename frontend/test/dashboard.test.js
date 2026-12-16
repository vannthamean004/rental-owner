import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import DashboardView from '../src/views/DashboardView.vue';
import * as authApi from '../src/services/auth-api.js';

function createDashboardApp() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', redirect: '/dashboard' },
      { path: '/dashboard', component: DashboardView },
      { path: '/login', component: { template: '<h1>Login</h1>' } },
      { path: '/properties', component: { template: '<h1>Properties</h1>' } },
      { path: '/buildings', component: { template: '<h1>Buildings</h1>' } },
      { path: '/units', component: { template: '<h1>Units</h1>' } },
      { path: '/tenants', component: { template: '<h1>Tenants</h1>' } },
      { path: '/payments', component: { template: '<h1>Payments</h1>' } },
      { path: '/maintenance', component: { template: '<h1>Maintenance</h1>' } },
      { path: '/reports', component: { template: '<h1>Reports</h1>' } }
    ]
  });
  const app = createApp({
    components: { DashboardView },
    template: '<DashboardView />'
  });
  app.use(router);
  return { app, router };
}

describe('owner dashboard shell', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows the owner and navigation links', async () => {
    vi.spyOn(authApi, 'getCurrentOwner').mockResolvedValue({
      owner: {
        id: 1,
        name: 'Owner One',
        email: 'owner@example.com'
      }
    });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createDashboardApp();
    app.mount(host);
    await router.push('/dashboard');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.textContent).toContain('Welcome, Owner One.');
    });
    expect(host.textContent).toContain('Properties');
    expect(host.textContent).toContain('Buildings');
    expect(host.textContent).toContain('Units');
    expect(host.textContent).toContain('Tenants');
    expect(host.textContent).toContain('link their Telegram accounts');

    app.unmount();
    host.remove();
  });

  it('renders dashboard API errors', async () => {
    vi.spyOn(authApi, 'getCurrentOwner').mockRejectedValue(
      new Error('Unable to load owner')
    );

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createDashboardApp();
    app.mount(host);
    await router.push('/dashboard');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.textContent).toContain('Unable to load owner');
    });

    app.unmount();
    host.remove();
  });

  it('logout calls the auth API and navigation can return to login', async () => {
    vi.spyOn(authApi, 'getCurrentOwner').mockResolvedValue({
      owner: { id: 1, name: 'Owner One' }
    });
    const logoutSpy = vi.spyOn(authApi, 'logoutOwner').mockResolvedValue({
      loggedOut: true
    });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createDashboardApp();
    app.mount(host);
    await router.push('/dashboard');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.textContent).toContain('Welcome, Owner One.');
    });
    host.querySelector('button.btn-outline-light').click();

    await vi.waitFor(() => {
      expect(logoutSpy).toHaveBeenCalledOnce();
      expect(router.currentRoute.value.path).toBe('/login');
    });

    app.unmount();
    host.remove();
  });
});
