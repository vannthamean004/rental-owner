import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import BillingPeriodsView from '../src/views/BillingPeriodsView.vue';
import * as billingPeriodApi from
  '../src/services/billing-period-api.js';
import * as leaseApi from '../src/services/lease-api.js';
import * as unitApi from '../src/services/unit-api.js';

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

describe('billing periods view', () => {
  beforeEach(() => {
    vi.spyOn(unitApi, 'listUnits').mockResolvedValue([
      { id: 1, unitNumber: '1' }
    ]);
  });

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
    expect(host.querySelector('#billing-lease').textContent)
      .toContain('Lease 1 - Room 1');
    expect(host.querySelector('#billing-period-status').textContent)
      .toContain('Draft');
    expect(host.querySelector('#billing-status-filter').textContent)
      .toContain('Status: All');

    host.querySelector('#billing-status-filter').click();
    await vi.waitFor(() => {
      expect(host.querySelector('#billing-status-filter')
        .closest('.styled-select')
        .querySelectorAll('.styled-select__option')).toHaveLength(5);
    });
    const allStatusOption = [
      ...host.querySelector('#billing-status-filter')
        .closest('.styled-select')
        .querySelectorAll('.styled-select__option')
    ].find((option) => option.textContent.includes('All'));
    expect(allStatusOption.classList.contains('is-selected')).toBe(true);
    expect(allStatusOption.querySelector('.billing-filter-dot')).not.toBeNull();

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
    await chooseDate(host, 'billing-period-start', '2026-03-01');
    await chooseDate(host, 'billing-period-end', '2026-03-31');
    await chooseDate(host, 'billing-due-date', '2026-04-05');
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
    search.value = 'Room 2';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.waitFor(() => {
      expect(host.querySelectorAll('.billing-table tbody tr')).toHaveLength(1);
    });
    expect(host.textContent).toContain('Lease 2');

    search.value = '';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    host.querySelector('#billing-status-filter').click();
    await vi.waitFor(() => {
      expect(host.querySelector('#billing-status-filter')
        .closest('.styled-select')
        .querySelectorAll('.styled-select__option')).toHaveLength(5);
    });
    [...host.querySelector('#billing-status-filter')
      .closest('.styled-select')
      .querySelectorAll('.styled-select__option')]
      .find((option) => option.textContent.includes('Open'))
      .click();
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
    await chooseDate(host, 'billing-due-date', '2026-04-07');
    host.querySelector('#billing-period-status').click();
    await vi.waitFor(() => {
      expect(host.querySelector('#billing-period-status')
        .closest('.styled-select')
        .querySelectorAll('.styled-select__option')).toHaveLength(4);
    });
    [...host.querySelector('#billing-period-status')
      .closest('.styled-select')
      .querySelectorAll('.styled-select__option')]
      .find((option) => option.textContent.includes('Open'))
      .click();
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
