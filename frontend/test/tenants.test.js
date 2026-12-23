import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import TenantsView from '../src/views/TenantsView.vue';
import * as tenantApi from '../src/services/tenant-api.js';

function createTenantsApp() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/tenants', component: TenantsView },
      { path: '/dashboard', component: { template: '<h1>Dashboard</h1>' } }
    ]
  });
  const app = createApp(TenantsView);
  app.use(router);
  return { app, router };
}

describe('tenants view', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads and displays tenants', async () => {
    vi.spyOn(tenantApi, 'listTenants').mockResolvedValue([
      {
        id: 1,
        fullName: 'Tenant A',
        phone: '012345678',
        email: 'tenant-a@example.com',
        status: 'active',
        unitNumber: 'A-101',
        telegramLinked: true
      }
    ]);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createTenantsApp();
    app.mount(host);
    await router.push('/tenants');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.textContent).toContain('Tenant A');
    });
    expect(host.querySelector('.navbar')).toBeNull();
    expect(host.textContent).toContain('Tenants');
    expect(host.textContent).toContain('tenant-a@example.com');
    expect(host.textContent).toContain('active');
    expect(host.textContent).toContain('Unit A-101');
    expect(host.textContent).toContain('Connected');
    expect(host.querySelector('#tenant-status').textContent).toContain('Active');
    expect(host.querySelector('#tenant-status-filter').textContent)
      .toContain('Status: All');

    host.querySelector('#tenant-status').click();
    await vi.waitFor(() => {
      expect(host.querySelectorAll('.styled-select__option')).toHaveLength(2);
    });
    const activeOption = [...host.querySelectorAll('.styled-select__option')]
      .find((option) => option.textContent.includes('Active'));
    expect(activeOption.classList.contains('is-selected')).toBe(true);
    expect(activeOption.querySelector('.styled-select__dot')).not.toBeNull();

    app.unmount();
    host.remove();
  });

  it('filters tenants by contact details and status', async () => {
    vi.spyOn(tenantApi, 'listTenants').mockResolvedValue([
      {
        id: 1,
        fullName: 'Tenant A',
        phone: '012345678',
        email: 'tenant-a@example.com',
        status: 'active',
        telegramLinked: false
      },
      {
        id: 2,
        fullName: 'Tenant B',
        phone: '098765432',
        email: 'tenant-b@example.com',
        status: 'inactive',
        telegramLinked: true
      }
    ]);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createTenantsApp();
    app.mount(host);
    await router.push('/tenants');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.textContent).toContain('Tenant A');
      expect(host.textContent).toContain('Tenant B');
    });

    host.querySelector('.tenant-search input').value = 'TENANT-B@EXAMPLE.COM';
    host.querySelector('.tenant-search input').dispatchEvent(new Event('input'));
    await vi.waitFor(() => {
      expect(host.textContent).toContain('Tenant B');
      expect(host.textContent).not.toContain('Tenant A');
    });

    host.querySelector('#tenant-status-filter').click();
    await vi.waitFor(() => {
      expect(host.querySelectorAll('.styled-select__option')).toHaveLength(3);
    });
    const allOption = [...host.querySelectorAll('.styled-select__option')]
      .find((option) => option.textContent.includes('All'));
    expect(allOption.classList.contains('is-selected')).toBe(true);
    expect(allOption.querySelector('.tenant-filter__dot')).not.toBeNull();
    [...host.querySelectorAll('.styled-select__option')]
      .find((option) => option.textContent.includes('Inactive'))
      .click();
    await vi.waitFor(() => {
      expect(host.textContent).toContain('Tenant B');
      expect(host.textContent).not.toContain('Tenant A');
    });

    app.unmount();
    host.remove();
  });

  it('shows API errors from tenant loading', async () => {
    vi.spyOn(tenantApi, 'listTenants').mockRejectedValue(
      new Error('Unable to load tenants')
    );

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createTenantsApp();
    app.mount(host);
    await router.push('/tenants');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.textContent).toContain('Unable to load tenants');
    });

    app.unmount();
    host.remove();
  });

  it('creates a tenant', async () => {
    vi.spyOn(tenantApi, 'listTenants').mockResolvedValue([]);
    const createSpy = vi.spyOn(tenantApi, 'createTenant').mockResolvedValue({
      id: 1,
      fullName: 'Tenant C',
      phone: '012345678',
      email: 'tenant-c@example.com',
      status: 'active'
    });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createTenantsApp();
    app.mount(host);
    await router.push('/tenants');
    await router.isReady();

    host.querySelector('#tenant-full-name').value = 'Tenant C';
    host.querySelector('#tenant-full-name').dispatchEvent(new Event('input'));
    host.querySelector('#tenant-phone').value = '012345678';
    host.querySelector('#tenant-phone').dispatchEvent(new Event('input'));
    host.querySelector('#tenant-email').value = 'tenant-c@example.com';
    host.querySelector('#tenant-email').dispatchEvent(new Event('input'));
    host.querySelector('form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true })
    );

    await vi.waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith({
        fullName: 'Tenant C',
        phone: '012345678',
        email: 'tenant-c@example.com',
        status: 'active'
      });
    });

    app.unmount();
    host.remove();
  });

  it('edits a tenant and submits update', async () => {
    vi.spyOn(tenantApi, 'listTenants').mockResolvedValue([
      {
        id: 1,
        fullName: 'Tenant A',
        phone: '012345678',
        email: 'tenant-a@example.com',
        status: 'active'
      }
    ]);
    const updateSpy = vi.spyOn(tenantApi, 'updateTenant').mockResolvedValue({
      id: 1,
      fullName: 'Tenant Updated',
      phone: '098765432',
      email: 'tenant-a@example.com',
      status: 'inactive'
    });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createTenantsApp();
    app.mount(host);
    await router.push('/tenants');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.querySelector('button.btn-outline-primary')).not.toBeNull();
    });
    host.querySelector('button.btn-outline-primary').click();
    host.querySelector('#tenant-full-name').value = 'Tenant Updated';
    host.querySelector('#tenant-full-name').dispatchEvent(new Event('input'));
    host.querySelector('#tenant-phone').value = '098765432';
    host.querySelector('#tenant-phone').dispatchEvent(new Event('input'));
    host.querySelector('#tenant-status').click();
    await vi.waitFor(() => {
      expect(host.querySelectorAll('.styled-select__option')).toHaveLength(2);
    });
    [...host.querySelectorAll('.styled-select__option')]
      .find((option) => option.textContent.includes('Inactive'))
      .click();
    host.querySelector('form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true })
    );

    await vi.waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(
        1,
        expect.objectContaining({
          fullName: 'Tenant Updated',
          phone: '098765432',
          status: 'inactive'
        })
      );
    });

    app.unmount();
    host.remove();
  });

  it('generates and displays a Telegram link code', async () => {
    vi.spyOn(tenantApi, 'listTenants').mockResolvedValue([
      {
        id: 1,
        fullName: 'Tenant A',
        phone: null,
        email: 'tenant-a@example.com',
        status: 'active'
      }
    ]);
    vi.spyOn(tenantApi, 'generateTelegramLinkCode').mockResolvedValue({
      tenantId: 1,
      code: 'ABC123DEF456',
      expiresAt: '2026-01-01T00:15:00.000Z'
    });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createTenantsApp();
    app.mount(host);
    await router.push('/tenants');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.querySelector('button.btn-outline-info')).not.toBeNull();
    });
    host.querySelector('button.btn-outline-info').click();

    await vi.waitFor(() => {
      expect(host.querySelector('#telegram-link-code')?.textContent).toBe(
        'ABC123DEF456'
      );
    });
    expect(host.textContent).not.toContain('linkCodeHash');

    app.unmount();
    host.remove();
  });

  it('shows Telegram link generation errors', async () => {
    vi.spyOn(tenantApi, 'listTenants').mockResolvedValue([
      {
        id: 1,
        fullName: 'Tenant A',
        phone: null,
        email: null,
        status: 'active'
      }
    ]);
    vi.spyOn(tenantApi, 'generateTelegramLinkCode').mockRejectedValue(
      new Error('Tenant is not owned by this owner')
    );

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createTenantsApp();
    app.mount(host);
    await router.push('/tenants');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.querySelector('button.btn-outline-info')).not.toBeNull();
    });
    host.querySelector('button.btn-outline-info').click();

    await vi.waitFor(() => {
      expect(host.textContent).toContain(
        'Tenant is not owned by this owner'
      );
    });

    app.unmount();
    host.remove();
  });
});
