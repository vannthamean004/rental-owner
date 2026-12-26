import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import UnitsView from '../src/views/UnitsView.vue';
import * as unitApi from '../src/services/unit-api.js';
import * as buildingApi from '../src/services/building-api.js';

function createUnitsApp() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/units', component: UnitsView },
      { path: '/dashboard', component: { template: '<h1>Dashboard</h1>' } }
    ]
  });
  const app = createApp(UnitsView);
  app.use(router);
  return { app, router };
}

describe('units view', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads units and owned building options', async () => {
    vi.spyOn(unitApi, 'listUnits').mockResolvedValue([
      {
        id: 1,
        buildingId: 1,
        unitNumber: 'A-101',
        rentalPrice: 250000,
        status: 'vacant'
      },
      {
        id: 2,
        buildingId: 1,
        unitNumber: '1',
        rentalPrice: 250000,
        status: 'vacant'
      }
    ]);
    vi.spyOn(buildingApi, 'listBuildings').mockResolvedValue([
      { id: 1, name: 'Building A', propertyId: 1 }
    ]);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createUnitsApp();
    app.mount(host);
    await router.push('/units');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.textContent).toContain('A-101');
    });
    expect(host.textContent).toContain('$2,500.00 / mo');
    expect(host.querySelector('#unit-building').textContent).toContain('Building A');
    expect([...host.querySelectorAll('.unit-number')].map((cell) =>
      cell.textContent.trim()
    )).toContain('Room 1');

    app.unmount();
    host.remove();
  });

  it('filters units and displays prices in USD', async () => {
    vi.spyOn(unitApi, 'listUnits').mockResolvedValue([
      {
        id: 1,
        buildingId: 1,
        unitNumber: 'A-101',
        rentalPrice: 6000,
        status: 'vacant'
      },
      {
        id: 2,
        buildingId: 2,
        unitNumber: 'B-201',
        rentalPrice: 8000,
        status: 'occupied'
      }
    ]);
    vi.spyOn(buildingApi, 'listBuildings').mockResolvedValue([
      { id: 1, name: 'Room 2', propertyId: 1 },
      { id: 2, name: 'Vanntha', propertyId: 1 }
    ]);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createUnitsApp();
    app.mount(host);
    await router.push('/units');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.textContent).toContain('$60.00 / mo');
      expect(host.textContent).toContain('Showing 2 rooms');
    });

    host.querySelector('[aria-label="Filter rooms by building"]').click();
    await vi.waitFor(() => {
      expect(host.querySelector('[role="listbox"]')).not.toBeNull();
    });
    Array.from(host.querySelectorAll('[role="option"]'))
      .find((option) => option.textContent.includes('Vanntha'))
      .click();
    await vi.waitFor(() => {
      expect(host.textContent).toContain('B-201');
      expect(host.textContent).toContain('Showing 1 room');
      expect(host.textContent).not.toContain('A-101');
    });

    host.querySelector('[aria-label="Filter rooms by status"]').click();
    await vi.waitFor(() => {
      expect(host.querySelector('[role="listbox"]')).not.toBeNull();
    });
    Array.from(host.querySelectorAll('[role="option"]'))
      .find((option) => option.textContent.includes('Occupied'))
      .click();
    await vi.waitFor(() => {
      expect(host.textContent).toContain('Showing 1 room');
      expect(host.querySelector('.unit-action-heading')).not.toBeNull();
      expect(host.querySelector('.unit-action-heading').textContent).toBe('Action');
    });

    app.unmount();
    host.remove();
  });

  it('shows API errors from unit loading', async () => {
    vi.spyOn(unitApi, 'listUnits').mockRejectedValue(
      new Error('Unable to load units')
    );
    vi.spyOn(buildingApi, 'listBuildings').mockResolvedValue([]);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createUnitsApp();
    app.mount(host);
    await router.push('/units');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.textContent).toContain('Unable to load units');
    });

    app.unmount();
    host.remove();
  });

  it('creates a unit under an owned building', async () => {
    vi.spyOn(unitApi, 'listUnits').mockResolvedValue([]);
    vi.spyOn(buildingApi, 'listBuildings').mockResolvedValue([
      { id: 1, name: 'Building A', propertyId: 1 }
    ]);
    const createSpy = vi.spyOn(unitApi, 'createUnit').mockResolvedValue({
      id: 1,
      buildingId: 1,
      unitNumber: 'A-102',
      rentalPrice: 260000,
      status: 'vacant'
    });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createUnitsApp();
    app.mount(host);
    await router.push('/units');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.querySelector('#unit-building')).not.toBeNull();
    });
    host.querySelector('#unit-number').value = 'A-102';
    host.querySelector('#unit-number').dispatchEvent(new Event('input'));
    host.querySelector('#unit-rental-price').value = '2600.00';
    host.querySelector('#unit-rental-price').dispatchEvent(new Event('input'));
    host.querySelector('form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true })
    );

    await vi.waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith({
        buildingId: 1,
        unitNumber: 'A-102',
        rentalPrice: 260000,
        status: 'vacant'
      });
    });

    app.unmount();
    host.remove();
  });

  it('edits a unit and submits update', async () => {
    vi.spyOn(unitApi, 'listUnits').mockResolvedValue([
      {
        id: 1,
        buildingId: 1,
        unitNumber: 'A-101',
        rentalPrice: 250000,
        status: 'vacant'
      }
    ]);
    vi.spyOn(buildingApi, 'listBuildings').mockResolvedValue([
      { id: 1, name: 'Building A', propertyId: 1 }
    ]);
    const updateSpy = vi.spyOn(unitApi, 'updateUnit').mockResolvedValue({
      id: 1,
      buildingId: 1,
      unitNumber: 'A-103',
      rentalPrice: 275000,
      status: 'occupied'
    });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createUnitsApp();
    app.mount(host);
    await router.push('/units');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.querySelector('button.btn-outline-primary')).not.toBeNull();
    });
    host.querySelector('button.btn-outline-primary').click();
    host.querySelector('#unit-number').value = 'A-103';
    host.querySelector('#unit-number').dispatchEvent(new Event('input'));
    host.querySelector('#unit-rental-price').value = '2750.00';
    host.querySelector('#unit-rental-price').dispatchEvent(new Event('input'));
    host.querySelector('#unit-status').click();
    await vi.waitFor(() => {
      expect(host.querySelector('[role="listbox"]')).not.toBeNull();
    });
    Array.from(host.querySelectorAll('[role="option"]'))
      .find((option) => option.textContent.includes('Occupied'))
      .click();
    host.querySelector('form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true })
    );

    await vi.waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(
        1,
        expect.objectContaining({
          unitNumber: 'A-103',
          rentalPrice: 275000,
          status: 'occupied'
        })
      );
    });

    app.unmount();
    host.remove();
  });
});
