import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import MaintenanceView from '../src/views/MaintenanceView.vue';
import * as maintenanceApi
  from '../src/services/maintenance-api.js';
import * as leaseApi from '../src/services/lease-api.js';
import * as tenantApi from '../src/services/tenant-api.js';
import * as unitApi from '../src/services/unit-api.js';

const requestFixtures = [
  {
    id: 1,
    tenantId: 7,
    tenantName: 'Thida Mean',
    unitId: 5,
    unitNumber: '101',
    description: 'Kitchen tap leaking',
    status: 'open',
    expense: 0,
    resolution: null,
    createdAt: '2026-12-18T00:00:00.000Z'
  },
  {
    id: 2,
    tenantId: 8,
    tenantName: 'Sokha Vann',
    unitId: 9,
    unitNumber: '202',
    description: 'Replace bedroom light',
    status: 'resolved',
    expense: 2200,
    resolution: 'Replaced bulb',
    createdAt: '2026-12-15T00:00:00.000Z'
  }
];

function createMaintenanceApp() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/maintenance',
        component: MaintenanceView
      },
      {
        path: '/dashboard',
        component: { template: '<h1>Dashboard</h1>' }
      }
    ]
  });
  const app = createApp(MaintenanceView);
  app.use(router);
  return { app, router };
}

describe('maintenance view', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('preserves resolution text during quiet refresh', async () => {
    vi.useFakeTimers();
    const list = vi.spyOn(maintenanceApi, 'listMaintenanceRequests')
      .mockResolvedValue(requestFixtures);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createMaintenanceApp();
    app.mount(host);
    await router.push('/maintenance');
    await router.isReady();
    await vi.waitFor(() => {
      expect(host.querySelectorAll('.maintenance-table tbody tr'))
        .toHaveLength(2);
    });

    const resolution = host.querySelector(
      'input[aria-label="Resolution for request 1"]'
    );
    resolution.value = 'Waiting for replacement part';
    resolution.dispatchEvent(new Event('input', { bubbles: true }));

    await vi.advanceTimersByTimeAsync(5000);
    await Promise.resolve();

    expect(list).toHaveBeenCalled();
    expect(host.querySelector(
      'input[aria-label="Resolution for request 1"]'
    ).value).toBe('Waiting for replacement part');

    app.unmount();
    host.remove();
    vi.useRealTimers();
  });

  it('loads and displays maintenance requests', async () => {
    vi.spyOn(
      maintenanceApi,
      'listMaintenanceRequests'
    ).mockResolvedValue(requestFixtures);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createMaintenanceApp();
    app.mount(host);
    await router.push('/maintenance');
    await router.isReady();
    await vi.waitFor(() => {
      expect(host.textContent).toContain(
        'Kitchen tap leaking'
      );
      expect(host.textContent).toContain('Thida Mean');
    });
    expect(host.querySelectorAll('.maintenance-summary__card'))
      .toHaveLength(4);
    expect(host.querySelector('.maintenance-summary').textContent)
      .toContain('Open Requests');
    expect(host.querySelector('.maintenance-summary').textContent)
      .toContain('Total Cost');
    expect(host.querySelector('.maintenance-list-header')).toBeNull();
    const table = host.querySelector('.maintenance-table');
    expect(table).not.toBeNull();
    expect(table.querySelectorAll('colgroup col')).toHaveLength(9);
    expect(table.querySelector('col.maintenance-col-action')).not.toBeNull();
    expect(host.querySelector('#maintenance-status-filter'))
      .not.toBeNull();
    expect(host.querySelector('#maintenance-date-filter'))
      .not.toBeNull();
    expect(host.querySelector('.maintenance-toolbar select')).toBeNull();
    expect(host.querySelector('.maintenance-search input')
      .placeholder).toBe('Search requests...');
    app.unmount();
    host.remove();
  });

  it('shows a branded maintenance detail modal and opens edit mode', async () => {
    vi.spyOn(maintenanceApi, 'listMaintenanceRequests')
      .mockResolvedValue(requestFixtures);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createMaintenanceApp();
    app.mount(host);
    await router.push('/maintenance');
    await router.isReady();
    await vi.waitFor(() => {
      expect(host.querySelectorAll('.maintenance-table tbody tr'))
        .toHaveLength(2);
    });

    host.querySelector('button[aria-label="View request 1"]').click();
    await vi.waitFor(() => {
      expect(host.querySelector('.maintenance-detail-modal'))
        .not.toBeNull();
      expect(host.querySelector('.maintenance-detail-modal')
        .textContent).toContain('Rental Owner');
      expect(host.querySelector('.maintenance-detail-modal')
        .textContent).toContain('REQUEST #1');
    });
    expect(host.querySelectorAll('.maintenance-detail-modal dl > div'))
      .toHaveLength(7);
    expect(host.querySelector('.maintenance-detail-modal__full')
      .textContent).toContain('Kitchen tap leaking');
    expect(host.querySelector('.maintenance-detail-modal dl > div:nth-last-child(2)')
      .textContent).toContain('No resolution recorded');
    expect(host.querySelector('.maintenance-detail-modal dl > div:last-child')
      .textContent).toContain('$0.00');

    const footerButtons = host.querySelectorAll(
      '.maintenance-detail-modal .maintenance-modal__footer button'
    );
    expect([...footerButtons].map((button) => button.textContent.trim()))
      .toEqual(['Close', 'Edit']);

    app.unmount();
    host.remove();
  });

  it('filters requests and saves expense and resolution without changing status', async () => {
    vi.spyOn(maintenanceApi, 'listMaintenanceRequests')
      .mockResolvedValue(requestFixtures);
    const update = vi.spyOn(maintenanceApi, 'updateMaintenanceRequest')
      .mockImplementation(async (id, input) => ({
        ...requestFixtures.find((request) => request.id === id),
        ...input
      }));

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createMaintenanceApp();
    app.mount(host);
    await router.push('/maintenance');
    await router.isReady();
    await vi.waitFor(() => {
      expect(host.querySelectorAll('.maintenance-table tbody tr'))
        .toHaveLength(2);
    });

    const search = host.querySelector(
      'input[aria-label="Search maintenance requests"]'
    );
    search.value = 'Thida';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.waitFor(() => {
      expect(host.querySelectorAll('.maintenance-table tbody tr'))
        .toHaveLength(1);
    });

    const expense = host.querySelector(
      'input[aria-label="Expense for request 1 in USD"]'
    );
    expense.value = '12.50';
    expense.dispatchEvent(new Event('input', { bubbles: true }));
    const resolution = host.querySelector(
      'input[aria-label="Resolution for request 1"]'
    );
    resolution.value = 'Fixed the faucet';
    resolution.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.waitFor(() => {
      expect(host.querySelector('.maintenance-save-button').disabled)
        .toBe(false);
    });
    host.querySelector('.maintenance-save-button').click();

    await vi.waitFor(() => {
      expect(update).toHaveBeenCalledWith(1, {
        status: 'open',
        assignedTo: null,
        resolution: 'Fixed the faucet',
        expense: 1250
      });
    });
    app.unmount();
    host.remove();
  });

  it('creates a request for a tenant with an active lease', async () => {
    vi.spyOn(maintenanceApi, 'listMaintenanceRequests')
      .mockResolvedValue([]);
    const create = vi.spyOn(maintenanceApi, 'createMaintenanceRequest')
      .mockResolvedValue({ id: 3 });
    vi.spyOn(leaseApi, 'listLeases').mockResolvedValue([
      {
        id: 20,
        tenantId: 7,
        unitId: 5,
        status: 'active'
      },
      {
        id: 21,
        tenantId: 8,
        unitId: 6,
        status: 'active'
      }
    ]);
    vi.spyOn(tenantApi, 'listTenants').mockResolvedValue([
      { id: 7, fullName: 'Thida Mean' },
      { id: 8, fullName: 'Sokha Dara' }
    ]);
    vi.spyOn(unitApi, 'listUnits').mockResolvedValue([
      { id: 5, unitNumber: '101' },
      { id: 6, unitNumber: '202' }
    ]);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createMaintenanceApp();
    app.mount(host);
    await router.push('/maintenance');
    await router.isReady();
    await vi.waitFor(() => {
      expect(host.querySelector('.maintenance-create-button'))
        .not.toBeNull();
    });
    host.querySelector('.maintenance-create-button').click();
    await vi.waitFor(() => {
      expect(host.textContent).toContain('Thida Mean');
      expect(host.querySelector('#maintenance-unit').value).toBe('Room 101');
    });
    expect(host.querySelector('#maintenance-status').textContent.trim())
      .toBe('Open');
    expect(host.querySelector('.maintenance-create-modal')).not.toBeNull();

    host.querySelector('.maintenance-tenant-select .styled-select__trigger')
      .click();
    await vi.waitFor(() => {
      expect(host.querySelector(
        '.maintenance-tenant-select .styled-select__search-input'
      )).not.toBeNull();
    });
    const tenantSearch = host.querySelector(
      '.maintenance-tenant-select .styled-select__search-input'
    );
    tenantSearch.value = 'Dara';
    tenantSearch.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.waitFor(() => {
      expect(host.querySelector('[role="option"]').textContent)
        .toContain('Dara');
    });
    host.querySelector('[role="option"]').click();
    await vi.waitFor(() => {
      expect(host.querySelector('#maintenance-unit').value).toBe('Room 202');
    });

    const description = host.querySelector('#maintenance-description');
    description.value = 'Repair the bathroom tap';
    description.dispatchEvent(new Event('input', { bubbles: true }));
    host.querySelector(
      '.maintenance-modal form .maintenance-create-button'
    ).click();
    await vi.waitFor(() => {
      expect(create).toHaveBeenCalledWith({
        tenantId: 8,
        description: 'Repair the bathroom tap'
      });
    });
    app.unmount();
    host.remove();
  });

  it('shows maintenance API errors', async () => {
    vi.spyOn(
      maintenanceApi,
      'listMaintenanceRequests'
    ).mockRejectedValue(
      new Error('Unable to load maintenance requests')
    );
    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createMaintenanceApp();
    app.mount(host);
    await router.push('/maintenance');
    await router.isReady();
    await vi.waitFor(() => {
      expect(host.textContent).toContain(
        'Unable to load maintenance requests'
      );
    });
    app.unmount();
    host.remove();
  });
});
