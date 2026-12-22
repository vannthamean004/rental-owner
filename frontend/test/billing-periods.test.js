import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import BillingPeriodsView from '../src/views/BillingPeriodsView.vue';
import * as billingPeriodApi from
  '../src/services/billing-period-api.js';
import * as leaseApi from '../src/services/lease-api.js';

function createBillingPeriodsApp() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/billing-periods',
        component: BillingPeriodsView
      },
      {
        path: '/dashboard',
        component: { template: '<h1>Dashboard</h1>' }
      }
    ]
  });
  const app = createApp(BillingPeriodsView);
  app.use(router);
  return { app, router };
}

describe('billing periods view', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads and displays billing periods', async () => {
    vi.spyOn(billingPeriodApi, 'listBillingPeriods').mockResolvedValue([
      {
        id: 1,
        leaseId: 1,
        periodStart: '2026-01-01',
        periodEnd: '2026-01-31',
        dueDate: '2026-02-05',
        status: 'draft'
      }
    ]);
    vi.spyOn(leaseApi, 'listLeases').mockResolvedValue([
      { id: 1, unitId: 1 }
    ]);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createBillingPeriodsApp();
    app.mount(host);
    await router.push('/billing-periods');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.textContent).toContain('1 Jan 2026');
    });
    expect(host.querySelector('.billing-form-actions').parentElement)
      .toBe(host.querySelector('.billing-form-grid'));
    expect(host.textContent).toContain('5 Feb 2026');
    expect(host.textContent).toContain('Draft');

    app.unmount();
    host.remove();
  });

  it('shows API errors', async () => {
    vi.spyOn(billingPeriodApi, 'listBillingPeriods').mockRejectedValue(
      new Error('Unable to load billing periods')
    );
    vi.spyOn(leaseApi, 'listLeases').mockResolvedValue([]);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createBillingPeriodsApp();
    app.mount(host);
    await router.push('/billing-periods');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.textContent).toContain(
        'Unable to load billing periods'
      );
    });

    app.unmount();
    host.remove();
  });

  it('creates a billing period', async () => {
    vi.spyOn(billingPeriodApi, 'listBillingPeriods').mockResolvedValue([]);
    vi.spyOn(leaseApi, 'listLeases').mockResolvedValue([
      { id: 1, unitId: 1 }
    ]);
    const createSpy =
      vi.spyOn(billingPeriodApi, 'createBillingPeriod')
        .mockResolvedValue({
          id: 1,
          leaseId: 1,
          periodStart: '2026-03-01',
          periodEnd: '2026-03-31',
          dueDate: '2026-04-05',
          status: 'draft'
        });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createBillingPeriodsApp();
    app.mount(host);
    await router.push('/billing-periods');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.querySelector('#billing-lease')).not.toBeNull();
    });
    host.querySelector('#billing-period-start').value = '2026-03-01';
    host.querySelector('#billing-period-start').dispatchEvent(
      new Event('input')
    );
    host.querySelector('#billing-period-end').value = '2026-03-31';
    host.querySelector('#billing-period-end').dispatchEvent(
      new Event('input')
    );
    host.querySelector('#billing-due-date').value = '2026-04-05';
    host.querySelector('#billing-due-date').dispatchEvent(
      new Event('input')
    );
    host.querySelector('form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true })
    );

    await vi.waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith({
        leaseId: 1,
        periodStart: '2026-03-01',
        periodEnd: '2026-03-31',
        dueDate: '2026-04-05',
        status: 'draft'
      });
    });

    app.unmount();
    host.remove();
  });

  it('filters billing periods by lease or unit and status', async () => {
    vi.spyOn(billingPeriodApi, 'listBillingPeriods').mockResolvedValue([
      {
        id: 1,
        leaseId: 1,
        periodStart: '2026-01-01',
        periodEnd: '2026-01-31',
        dueDate: '2026-02-05',
        status: 'draft'
      },
      {
        id: 2,
        leaseId: 2,
        periodStart: '2026-02-01',
        periodEnd: '2026-02-28',
        dueDate: '2026-03-05',
        status: 'open'
      }
    ]);
    vi.spyOn(leaseApi, 'listLeases').mockResolvedValue([
      { id: 1, unitId: 1 },
      { id: 2, unitId: 2 }
    ]);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createBillingPeriodsApp();
    app.mount(host);
    await router.push('/billing-periods');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.querySelectorAll('.billing-table tbody tr')).toHaveLength(2);
    });
    const search = host.querySelector('input[type="search"]');
    search.value = 'Unit 2';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.waitFor(() => {
      expect(host.querySelectorAll('.billing-table tbody tr')).toHaveLength(1);
    });
    expect(host.textContent).toContain('Lease 2');

    search.value = '';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    const statusFilter = host.querySelector('.billing-filter select');
    statusFilter.value = 'open';
    statusFilter.dispatchEvent(new Event('change', { bubbles: true }));
    await vi.waitFor(() => {
      expect(host.querySelectorAll('.billing-table tbody tr')).toHaveLength(1);
    });
    expect(host.textContent).toContain('28 Feb 2026');

    app.unmount();
    host.remove();
  });

  it('edits a billing period through the update endpoint', async () => {
    const periods = [{
      id: 1,
      leaseId: 1,
      periodStart: '2026-03-01',
      periodEnd: '2026-03-31',
      dueDate: '2026-04-05',
      status: 'draft'
    }];
    vi.spyOn(billingPeriodApi, 'listBillingPeriods')
      .mockResolvedValue(periods);
    vi.spyOn(leaseApi, 'listLeases').mockResolvedValue([
      { id: 1, unitId: 1 }
    ]);
    const updateSpy =
      vi.spyOn(billingPeriodApi, 'updateBillingPeriod')
        .mockResolvedValue({
          ...periods[0],
          status: 'open',
          dueDate: '2026-04-07'
        });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createBillingPeriodsApp();
    app.mount(host);
    await router.push('/billing-periods');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.querySelector('.billing-edit-button')).not.toBeNull();
    });
    host.querySelector('.billing-edit-button').click();
    await vi.waitFor(() => {
      expect(host.textContent).toContain('Edit billing period');
    });
    host.querySelector('#billing-due-date').value = '2026-04-07';
    host.querySelector('#billing-due-date').dispatchEvent(
      new Event('input', { bubbles: true })
    );
    host.querySelector('#billing-period-status').value = 'open';
    host.querySelector('#billing-period-status').dispatchEvent(
      new Event('change', { bubbles: true })
    );
    host.querySelector('form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true })
    );

    await vi.waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(1, {
        leaseId: 1,
        periodStart: '2026-03-01',
        periodEnd: '2026-03-31',
        dueDate: '2026-04-07',
        status: 'open'
      });
    });

    app.unmount();
    host.remove();
  });
});
