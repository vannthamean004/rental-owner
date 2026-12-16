import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, h } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import App from '../src/App.vue';
import * as authApi from '../src/services/auth-api.js';

describe('App', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders the current router view', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{
        path: '/',
        component: { render: () => h('h1', 'Rental Owner Health') }
      }]
    });
    const host = document.createElement('div');
    document.body.appendChild(host);
    const app = createApp(App);
    app.use(router);

    app.mount(host);
    await router.isReady();

    expect(host.querySelector('h1').textContent).toBe('Rental Owner Health');

    app.unmount();
    host.remove();
  });

  it('wraps protected routes in the shared workspace layout', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        {
          path: '/dashboard',
          component: { render: () => h('h1', 'Dashboard content') },
          meta: { requiresAuth: true }
        },
        { path: '/login', component: { render: () => h('h1', 'Login') } },
        { path: '/:pathMatch(.*)*', component: { render: () => h('div') } }
      ]
    });
    const host = document.createElement('div');
    document.body.appendChild(host);
    const app = createApp(App);
    app.use(router);

    app.mount(host);
    await router.push('/dashboard');
    await router.isReady();

    expect(host.querySelector('.workspace-shell')).not.toBeNull();
    expect(host.querySelector('.workspace-navigation a[href="/properties"]')).not.toBeNull();
    expect(host.textContent).toContain('Dashboard content');

    app.unmount();
    host.remove();
  });

  it('logs out from the shared workspace and returns to login', async () => {
    vi.spyOn(authApi, 'logoutOwner').mockResolvedValue({ loggedOut: true });
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        {
          path: '/dashboard',
          component: { render: () => h('h1', 'Dashboard content') },
          meta: { requiresAuth: true }
        },
        { path: '/login', component: { render: () => h('h1', 'Login') } },
        { path: '/:pathMatch(.*)*', component: { render: () => h('div') } }
      ]
    });
    const host = document.createElement('div');
    document.body.appendChild(host);
    const app = createApp(App);
    app.use(router);

    app.mount(host);
    await router.push('/dashboard');
    await router.isReady();
    host.querySelector('.workspace-logout').click();

    await vi.waitFor(() => {
      expect(router.currentRoute.value.path).toBe('/login');
    });
    expect(authApi.logoutOwner).toHaveBeenCalledOnce();

    app.unmount();
    host.remove();
  });
});
