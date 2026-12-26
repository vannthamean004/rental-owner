import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import MeterReadingsView from '../src/views/MeterReadingsView.vue';
import * as buildingApi from '../src/services/building-api.js';
import * as meterApi from '../src/services/meter-reading-api.js';
import * as unitApi from '../src/services/unit-api.js';

function createMeterReadingsApp() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/meter-readings',
        component: MeterReadingsView
      },
      {
        path: '/dashboard',
        component: { template: '<h1>Dashboard</h1>' }
      }
    ]
  });
  const app = createApp(MeterReadingsView);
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

describe('meter readings view', () => {
  beforeEach(() => {
    vi.spyOn(buildingApi, 'listBuildings').mockResolvedValue([
      { id: 1, name: 'Building A' }
    ]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads readings and units', async () => {
    vi.spyOn(meterApi, 'listMeterReadings').mockResolvedValue([
      {
        id: 1,
        unitId: 1,
        utilityType: 'water',
        periodStart: '2026-01-01',
        periodEnd: '2026-01-31',
        previousReading: 100,
        currentReading: 125,
        usage: 25,
        flatRate: 1500,
        amount: 37500
      }
    ]);
    vi.spyOn(unitApi, 'listUnits').mockResolvedValue([
      { id: 1, buildingId: 1, unitNumber: 'A-101' }
    ]);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createMeterReadingsApp();
    app.mount(host);
    await router.push('/meter-readings');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.textContent).toContain('A-101');
    });
    expect(host.textContent).toContain('25');
    expect(host.textContent).toContain('$375.00');
    expect(host.textContent).toContain('1 Jan 2026');
    expect(host.querySelector('#meter-unit').textContent)
      .toContain('Room A-101 - Building A');
    expect(host.querySelector('#meter-utility').textContent)
      .toContain('Water');
    expect(host.querySelector('#meter-utility-filter').textContent)
      .toContain('Utility: All');
    expect(host.querySelector('#meter-unit-filter').textContent)
      .toContain('Room: All');

    host.querySelector('#meter-utility-filter').click();
    await vi.waitFor(() => {
      expect(host.querySelector('#meter-utility-filter')
        .closest('.styled-select')
        .querySelectorAll('.styled-select__option')).toHaveLength(3);
    });
    const allUtilityOption = [
      ...host.querySelector('#meter-utility-filter')
        .closest('.styled-select')
        .querySelectorAll('.styled-select__option')
    ].find((option) => option.textContent.includes('All'));
    expect(allUtilityOption.classList.contains('is-selected')).toBe(true);
    expect(allUtilityOption.querySelector('.meter-filter-dot')).not.toBeNull();
    [...host.querySelector('#meter-utility-filter')
      .closest('.styled-select')
      .querySelectorAll('.styled-select__option')]
      .find((option) => option.textContent.includes('Water'))
      .click();

    host.querySelector('#meter-unit-filter').click();
    await vi.waitFor(() => {
      expect(host.querySelector('#meter-unit-filter')
        .closest('.styled-select')
        .querySelectorAll('.styled-select__option')).toHaveLength(2);
    });
    expect(host.querySelector('#meter-unit-filter')
      .closest('.styled-select').textContent)
      .toContain('Room A-101 - Building A');

    app.unmount();
    host.remove();
  });

  it('shows API errors', async () => {
    vi.spyOn(meterApi, 'listMeterReadings').mockRejectedValue(
      new Error('Unable to load meter readings')
    );
    vi.spyOn(unitApi, 'listUnits').mockResolvedValue([]);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createMeterReadingsApp();
    app.mount(host);
    await router.push('/meter-readings');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.textContent).toContain(
        'Unable to load meter readings'
      );
    });

    app.unmount();
    host.remove();
  });

  it('creates meter reading and shows usage preview', async () => {
    vi.spyOn(meterApi, 'listMeterReadings').mockResolvedValue([]);
    vi.spyOn(unitApi, 'listUnits').mockResolvedValue([
      { id: 1, unitNumber: 'A-101' }
    ]);
    const createSpy =
      vi.spyOn(meterApi, 'createMeterReading')
        .mockResolvedValue({
          id: 1,
          unitId: 1,
          utilityType: 'water',
          periodStart: '2026-01-01',
          periodEnd: '2026-01-31',
          previousReading: 100,
          currentReading: 125,
          usage: 25,
          flatRate: 1500,
          amount: 37500
        });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createMeterReadingsApp();
    app.mount(host);
    await router.push('/meter-readings');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.querySelector('#meter-unit')).not.toBeNull();
    });
    await chooseDate(host, 'meter-period-start', '2026-01-01');
    await chooseDate(host, 'meter-period-end', '2026-01-31');
    host.querySelector('#meter-previous').value = '100';
    host.querySelector('#meter-previous').dispatchEvent(
      new Event('input')
    );
    host.querySelector('#meter-current').value = '125';
    host.querySelector('#meter-current').dispatchEvent(
      new Event('input')
    );
    host.querySelector('#meter-flat-rate').value = '15';
    host.querySelector('#meter-flat-rate').dispatchEvent(
      new Event('input')
    );

    await vi.waitFor(() => {
      expect(host.textContent).toContain('Usage 25 units');
      expect(host.textContent).toContain('$375.00');
    });

    host.querySelector('form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true })
    );

    await vi.waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith({
        unitId: 1,
        utilityType: 'water',
        periodStart: '2026-01-01',
        periodEnd: '2026-01-31',
        previousReading: 100,
        currentReading: 125,
        flatRate: 1500
      });
    });

    app.unmount();
    host.remove();
  });

  it('prefills the previous reading and rate from the last saved period', async () => {
    vi.spyOn(meterApi, 'listMeterReadings').mockResolvedValue([
      {
        id: 1,
        unitId: 1,
        utilityType: 'water',
        periodStart: '2026-01-01',
        periodEnd: '2026-01-31',
        previousReading: 100,
        currentReading: 125,
        usage: 25,
        flatRate: 1500,
        amount: 37500
      }
    ]);
    vi.spyOn(unitApi, 'listUnits').mockResolvedValue([
      { id: 1, unitNumber: 'A-101' }
    ]);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createMeterReadingsApp();
    app.mount(host);
    await router.push('/meter-readings');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.querySelector('#meter-previous')?.value).toBe('125');
      expect(host.querySelector('#meter-flat-rate')?.value).toBe('15.00');
      expect(host.textContent)
        .toContain('Previous reading and rate use the latest saved entry');
    });

    const currentInput = host.querySelector('#meter-current');
    currentInput.value = '130';
    currentInput.dispatchEvent(new Event('input'));
    await vi.waitFor(() => {
      expect(host.textContent).toContain('Usage 5 units');
      expect(host.textContent).toContain('$75.00');
    });

    app.unmount();
    host.remove();
  });

  it('edits a meter reading', async () => {
    vi.spyOn(meterApi, 'listMeterReadings').mockResolvedValue([
      {
        id: 1,
        unitId: 1,
        utilityType: 'electricity',
        periodStart: '2026-01-01',
        periodEnd: '2026-01-31',
        previousReading: 100,
        currentReading: 125,
        usage: 25,
        flatRate: 2000,
        amount: 50000
      }
    ]);
    vi.spyOn(unitApi, 'listUnits').mockResolvedValue([
      { id: 1, unitNumber: 'A-101' }
    ]);
    const updateSpy =
      vi.spyOn(meterApi, 'updateMeterReading')
        .mockResolvedValue({
          id: 1,
          unitId: 1,
          utilityType: 'electricity',
          periodStart: '2026-01-01',
          periodEnd: '2026-01-31',
          previousReading: 100,
          currentReading: 130,
          usage: 30,
          flatRate: 2000,
          amount: 60000
        });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createMeterReadingsApp();
    app.mount(host);
    await router.push('/meter-readings');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.querySelector('button.btn-outline-primary')).not.toBeNull();
    });
    host.querySelector('button.btn-outline-primary').click();
    host.querySelector('#meter-current').value = '130';
    host.querySelector('#meter-current').dispatchEvent(
      new Event('input')
    );
    host.querySelector('form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true })
    );

    await vi.waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(
        1,
        expect.objectContaining({
          currentReading: 130
        })
      );
    });

    app.unmount();
    host.remove();
  });
});
