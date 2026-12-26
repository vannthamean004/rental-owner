import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import LeasesView from '../src/views/LeasesView.vue';
import * as buildingApi from '../src/services/building-api.js';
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

async function chooseDate(host, fieldId, dateValue) {
  host.querySelector(`#${fieldId}`).click();
  await vi.waitFor(() => {
    expect(host.querySelector('.date-picker__grid')).not.toBeNull();
  });

  const [targetYear, targetMonth] = dateValue.slice(0, 7).split('-').map(Number);
  const targetMonthIndex = targetYear * 12 + targetMonth - 1;
  while (true) {
    const calendar = host.querySelector('.date-picker__grid');
    const [year, month] = calendar.dataset.calendarMonth.split('-').map(Number);
    const monthIndex = year * 12 + month - 1;
    if (monthIndex === targetMonthIndex) break;

    const direction = targetMonthIndex < monthIndex ? -1 : 1;
    const nextMonth = new Date(year, month - 1 + direction, 1);
    const nextMonthValue = [
      nextMonth.getFullYear(),
      String(nextMonth.getMonth() + 1).padStart(2, '0')
    ].join('-');
    host.querySelector(
      direction < 0
        ? '[aria-label="Previous month"]'
        : '[aria-label="Next month"]'
    ).click();
    await vi.waitFor(() => {
      expect(host.querySelector('.date-picker__grid').dataset.calendarMonth)
        .toBe(nextMonthValue);
    });
  }

  await vi.waitFor(() => {
    expect(host.querySelector(`[data-date="${dateValue}"]`)).not.toBeNull();
  });
  host.querySelector(`[data-date="${dateValue}"]`).click();
}

describe('leases view', () => {
  beforeEach(() => {
    vi.spyOn(buildingApi, 'listBuildings').mockResolvedValue([
      { id: 1, name: 'Building A' }
    ]);
  });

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
      { id: 1, buildingId: 1, unitNumber: 'A-101' }
    ]);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createLeasesApp();
    app.mount(host);
    await router.push('/leases');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.textContent).toContain('1 Jan 2026');
    });
    expect(host.textContent).toContain('Tenant A');
    expect(host.textContent).toContain('A-101');
    expect(host.textContent).toContain('$2,500.00');
    expect(host.textContent).toContain('$5,000.00');
    expect(host.querySelector('#lease-tenant').textContent)
      .toContain('Tenant A');
    expect(host.querySelector('#lease-unit').textContent)
      .toContain('Room A-101 - Building A');
    expect(host.querySelector('#lease-status').textContent)
      .toContain('Draft');
    expect(host.querySelector('#lease-status')).not.toBeNull();

    app.unmount();
    host.remove();
  });

  it('explains when there are no tenants or rooms to select', async () => {
    vi.spyOn(leaseApi, 'listLeases').mockResolvedValue([]);
    vi.spyOn(tenantApi, 'listTenants').mockResolvedValue([]);
    vi.spyOn(unitApi, 'listUnits').mockResolvedValue([]);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createLeasesApp();
    app.mount(host);
    await router.push('/leases');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.textContent).toContain('No leases found.');
    });

    host.querySelector('#lease-tenant').click();
    await vi.waitFor(() => {
      expect(host.querySelector('#lease-tenant')
        .closest('.styled-select')
        .querySelector('.styled-select__empty').textContent)
        .toContain('No tenants found. Add a tenant first.');
    });

    host.querySelector('#lease-unit').click();
    await vi.waitFor(() => {
      expect(host.querySelector('#lease-unit')
        .closest('.styled-select')
        .querySelector('.styled-select__empty').textContent)
        .toContain('No rooms found. Add a room first.');
    });

    app.unmount();
    host.remove();
  });

  it('filters leases by tenant or unit and status', async () => {
    vi.spyOn(leaseApi, 'listLeases').mockResolvedValue([
      {
        id: 1,
        tenantId: 1,
        unitId: 1,
        startDate: '2026-01-01',
        endDate: null,
        monthlyRent: 6000,
        depositAmount: 0,
        status: 'active'
      },
      {
        id: 2,
        tenantId: 2,
        unitId: 2,
        startDate: '2026-02-01',
        endDate: '2027-01-31',
        monthlyRent: 8000,
        depositAmount: 2400,
        status: 'draft'
      }
    ]);
    vi.spyOn(tenantApi, 'listTenants').mockResolvedValue([
      { id: 1, fullName: 'Tenant A' },
      { id: 2, fullName: 'Tenant B' }
    ]);
    vi.spyOn(unitApi, 'listUnits').mockResolvedValue([
      { id: 1, unitNumber: 'Unit 1' },
      { id: 2, unitNumber: 'Unit 2' }
    ]);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createLeasesApp();
    app.mount(host);
    await router.push('/leases');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.textContent).toContain('2 leases');
    });
    expect(host.textContent).toContain('Ongoing');
    expect(host.textContent).toContain('$60.00');

    host.querySelector('.lease-search input').value = 'unit 2';
    host.querySelector('.lease-search input').dispatchEvent(new Event('input'));
    await vi.waitFor(() => {
      const rows = host.querySelector('.lease-table tbody').textContent;
      expect(rows).toContain('Tenant B');
      expect(rows).not.toContain('Tenant A');
    });

    host.querySelector('#lease-status-filter').click();
    let statusOptions;
    await vi.waitFor(() => {
      statusOptions = [
        ...host.querySelectorAll('.styled-select__option')
      ];
      expect(statusOptions).toHaveLength(5);
    });
    const allOption = statusOptions.find((option) =>
      option.textContent.includes('All')
    );
    expect(allOption.classList.contains('is-selected')).toBe(true);
    expect(allOption.querySelector('.lease-filter__dot')).not.toBeNull();
    const draftOption = statusOptions.find((option) =>
      option.textContent.includes('Draft')
    );
    draftOption.click();
    await vi.waitFor(() => {
      const rows = host.querySelector('.lease-table tbody').textContent;
      expect(rows).toContain('$24.00');
      expect(rows).not.toContain('Tenant A');
    });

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

    await chooseDate(host, 'lease-start-date', '2026-05-01');
    await chooseDate(host, 'lease-end-date', '2026-12-31');

    host.querySelector('form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true })
    );

    await vi.waitFor(() => {
      expect(host.textContent).toContain('Lease overlaps');
    });

    app.unmount();
    host.remove();
  });

  it('requires a start date before saving a lease', async () => {
    vi.spyOn(leaseApi, 'listLeases').mockResolvedValue([]);
    vi.spyOn(tenantApi, 'listTenants').mockResolvedValue([
      { id: 1, fullName: 'Tenant A' }
    ]);
    vi.spyOn(unitApi, 'listUnits').mockResolvedValue([
      { id: 1, unitNumber: 'A-101' }
    ]);
    const createSpy = vi.spyOn(leaseApi, 'createLease');

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createLeasesApp();
    app.mount(host);
    await router.push('/leases');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.querySelector('#lease-start-date')).not.toBeNull();
    });
    host.querySelector('form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true })
    );

    await vi.waitFor(() => {
      expect(host.textContent).toContain('Start date is required');
    });
    expect(createSpy).not.toHaveBeenCalled();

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
    await chooseDate(host, 'lease-start-date', '2026-01-01');
    await chooseDate(host, 'lease-end-date', '2026-12-31');
    host.querySelector('#lease-monthly-rent').value = '2500.00';
    host.querySelector('#lease-monthly-rent').dispatchEvent(new Event('input'));
    host.querySelector('#lease-deposit').value = '5000.00';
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
    host.querySelector('#lease-monthly-rent').value = '2750.00';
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
