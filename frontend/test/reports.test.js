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
    const now = new Date();
    const currentMonth =
      `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    vi.spyOn(reportApi, 'getMonthlyIncome')
      .mockResolvedValue([
        {
          month: currentMonth,
          currency: 'USD',
          totalAmount: 250000,
          paymentCount: 2
        }
      ]);
    vi.spyOn(reportApi, 'getIncomeReport')
      .mockResolvedValue({
        incomeByCurrency: [
          {
            currency: 'USD',
            totalAmount: 900000,
            paymentCount: 3
          },
          {
            currency: 'KHR',
            totalAmount: 12000,
            paymentCount: 1
          }
        ]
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
    expect(host.querySelector('.report-income-svg')).not.toBeNull();
    expect(host.querySelector('.report-occupancy-svg')).not.toBeNull();
    expect(host.querySelectorAll('.report-stat-card__icon')).toHaveLength(3);
    expect(host.querySelector('.report-export-button svg')).not.toBeNull();
    expect(host.querySelector('.report-income-legend')?.textContent)
      .toContain('Total');

    await chooseDate(host, 'income-start', '2026-01-01');
    await chooseDate(host, 'income-end', '2026-01-31');
    host.querySelector('form').dispatchEvent(
      new Event('submit', {
        bubbles: true,
        cancelable: true
      })
    );
    await vi.waitFor(() => {
      expect(host.textContent).toContain('$9,000.00');
      expect(host.textContent).toContain('12,000 ៛');
    });
    app.unmount();
    host.remove();
  });
});
