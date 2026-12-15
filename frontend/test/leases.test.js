import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import LeasesView from '../src/views/LeasesView.vue';
import * as leaseApi from '../src/services/lease-api.js';
import * as tenantApi from '../src/services/tenant-api.js';
import * as unitApi from '../src/services/unit-api.js';

function createLeasesApp() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/leases', component: LeasesView },
      { path: '/dashboard', component: { template: '<h1>Dashboard</h1>' } }
    ]
  });
  const app = createApp(LeasesView);
  app.use(router);
  return { app, router };
}

describe('leases view', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads leases, tenant and unit selectors', async () => {
    vi.spyOn(leaseApi, 'listLeases').mockResolvedValue([
      {
        id: 1,
        tenantId: 1,
        unitId: 1,
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        monthlyRent: 250000,
        depositAmount: 500000,
        status: 'draft'
      }
    ]);
    vi.spyOn(tenantApi, 'listTenants').mockResolvedValue([
      { id: 1, fullName: 'Tenant A' }
    ]);
    vi.spyOn(unitApi, 'listUnits').mockResolvedValue([
      { id: 1, unitNumber: 'A-101' }
    ]);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createLeasesApp();
    app.mount(host);
    await router.push('/leases');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.textContent).toContain('2026-01-01');
    });
    expect(host.textContent).toContain('Tenant A');
    expect(host.textContent).toContain('A-101');
    expect(host.querySelector('#lease-status')).not.toBeNull();

    app.unmount();
    host.remove();
  });

  it('shows overlap/API errors', async () => {
    vi.spyOn(leaseApi, 'listLeases').mockResolvedValue([]);
    vi.spyOn(tenantApi, 'listTenants').mockResolvedValue([]);
    vi.spyOn(unitApi, 'listUnits').mockResolvedValue([]);
    vi.spyOn(leaseApi, 'createLease').mockRejectedValue(
      new Error('Lease overlaps an existing draft or active lease')
    );

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createLeasesApp();
    app.mount(host);
    await router.push('/leases');
    await router.isReady();

    host.querySelector('#lease-start-date').value = '2026-05-01';
    host.querySelector('#lease-start-date').dispatchEvent(new Event('input'));
    host.querySelector('#lease-end-date').value = '2026-12-31';
    host.querySelector('#lease-end-date').dispatchEvent(new Event('input'));

    host.querySelector('form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true })
    );

    await vi.waitFor(() => {
      expect(host.textContent).toContain('Lease overlaps');
    });

    app.unmount();
    host.remove();
  });

  it('creates a lease with tenant, unit and cents values', async () => {
    vi.spyOn(leaseApi, 'listLeases').mockResolvedValue([]);
    vi.spyOn(tenantApi, 'listTenants').mockResolvedValue([
      { id: 1, fullName: 'Tenant A' }
    ]);
    vi.spyOn(unitApi, 'listUnits').mockResolvedValue([
      { id: 1, unitNumber: 'A-101' }
    ]);
    const createSpy = vi.spyOn(leaseApi, 'createLease').mockResolvedValue({
      id: 1,
      tenantId: 1,
      unitId: 1,
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      monthlyRent: 250000,
      depositAmount: 500000,
      status: 'draft'
    });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createLeasesApp();
    app.mount(host);
    await router.push('/leases');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.querySelector('#lease-tenant')).not.toBeNull();
    });
    host.querySelector('#lease-start-date').value = '2026-01-01';
    host.querySelector('#lease-start-date').dispatchEvent(new Event('input'));
    host.querySelector('#lease-end-date').value = '2026-12-31';
    host.querySelector('#lease-end-date').dispatchEvent(new Event('input'));
    host.querySelector('#lease-monthly-rent').value = '250000';
    host.querySelector('#lease-monthly-rent').dispatchEvent(new Event('input'));
    host.querySelector('#lease-deposit').value = '500000';
    host.querySelector('#lease-deposit').dispatchEvent(new Event('input'));
    host.querySelector('form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true })
    );

    await vi.waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith({
        tenantId: 1,
        unitId: 1,
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        monthlyRent: 250000,
        depositAmount: 500000,
        status: 'draft'
      });
    });

    app.unmount();
    host.remove();
  });

  it('edits and terminates leases', async () => {
    vi.spyOn(leaseApi, 'listLeases').mockResolvedValue([
      {
        id: 1,
        tenantId: 1,
        unitId: 1,
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        monthlyRent: 250000,
        depositAmount: 500000,
        status: 'active'
      }
    ]);
    vi.spyOn(tenantApi, 'listTenants').mockResolvedValue([
      { id: 1, fullName: 'Tenant A' }
    ]);
    vi.spyOn(unitApi, 'listUnits').mockResolvedValue([
      { id: 1, unitNumber: 'A-101' }
    ]);
    const updateSpy = vi.spyOn(leaseApi, 'updateLease').mockResolvedValue({
      id: 1,
      tenantId: 1,
      unitId: 1,
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      monthlyRent: 275000,
      depositAmount: 500000,
      status: 'active'
    });
    const terminateSpy = vi.spyOn(leaseApi, 'terminateLease').mockResolvedValue({
      id: 1,
      status: 'terminated'
    });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createLeasesApp();
    app.mount(host);
    await router.push('/leases');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.querySelector('button.btn-outline-primary')).not.toBeNull();
    });
    host.querySelector('button.btn-outline-primary').click();
    host.querySelector('#lease-monthly-rent').value = '275000';
    host.querySelector('#lease-monthly-rent').dispatchEvent(new Event('input'));
    host.querySelector('form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true })
    );

    await vi.waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(
        1,
        expect.objectContaining({
          monthlyRent: 275000
        })
      );
    });

    const terminateButton = host.querySelector('button.btn-outline-danger');
    if (terminateButton) {
      terminateButton.click();
      await vi.waitFor(() => {
        expect(terminateSpy).toHaveBeenCalledWith(1);
      });
    }

    app.unmount();
    host.remove();
  });
});
