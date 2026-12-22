import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import MeterReadingsView from '../src/views/MeterReadingsView.vue';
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

describe('meter readings view', () => {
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
      { id: 1, unitNumber: 'A-101' }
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
    host.querySelector('#meter-period-start').value = '2026-01-01';
    host.querySelector('#meter-period-start').dispatchEvent(
      new Event('input')
    );
    host.querySelector('#meter-period-end').value = '2026-01-31';
    host.querySelector('#meter-period-end').dispatchEvent(
      new Event('input')
    );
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
