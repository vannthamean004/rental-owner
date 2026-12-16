import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import ReportsView
  from '../src/views/ReportsView.vue';
import * as reportApi
  from '../src/services/report-api.js';

function createReportsApp() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/reports',
        component: ReportsView
      }
    ]
  });
  const app = createApp(ReportsView);
  app.use(router);
  return { app, router };
}

describe('reports view', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads dashboard metrics and income report', async () => {
    vi.spyOn(reportApi, 'getDashboard')
      .mockResolvedValue({
        units: {
          occupied: 3,
          vacant: 2,
          inactive: 1
        },
        invoices: {
          paid: 4,
          pending: 2,
          overdue: 1
        },
        maintenance: {
          open: 2,
          assigned: 1,
          inProgress: 1,
          resolved: 0,
          cancelled: 0
        }
      });
    vi.spyOn(reportApi, 'getIncomeReport')
      .mockResolvedValue({
        incomeCents: 900000,
        paymentCount: 3
      });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createReportsApp();
    app.mount(host);
    await router.push('/reports');
    await router.isReady();
    await vi.waitFor(() => {
      expect(
        host.querySelector('.report-stat-card--units > strong')?.textContent
      ).toBe('3');
    });

    host.querySelector('#income-start').value =
      '2026-01-01';
    host.querySelector('#income-start').dispatchEvent(
      new Event('input')
    );
    host.querySelector('#income-end').value =
      '2026-01-31';
    host.querySelector('#income-end').dispatchEvent(
      new Event('input')
    );
    host.querySelector('form').dispatchEvent(
      new Event('submit', {
        bubbles: true,
        cancelable: true
      })
    );
    await vi.waitFor(() => {
      expect(host.textContent).toContain(
        '900000 cents'
      );
    });
    app.unmount();
    host.remove();
  });
});
