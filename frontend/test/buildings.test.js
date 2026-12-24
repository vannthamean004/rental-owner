import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import BuildingsView from '../src/views/BuildingsView.vue';
import * as buildingApi from '../src/services/building-api.js';
import * as propertyApi from '../src/services/property-api.js';
import * as unitApi from '../src/services/unit-api.js';

function createBuildingsApp() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/buildings', component: BuildingsView },
      { path: '/dashboard', component: { template: '<h1>Dashboard</h1>' } }
    ]
  });
  const app = createApp(BuildingsView);
  app.use(router);
  return { app, router };
}

describe('buildings view', () => {
  beforeEach(() => {
    vi.spyOn(unitApi, 'listUnits').mockResolvedValue([]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads buildings and owned property options', async () => {
    vi.spyOn(buildingApi, 'listBuildings').mockResolvedValue([
      {
        id: 1,
        propertyId: 1,
        name: 'Building A',
        floorCount: 3,
        status: 'active'
      }
    ]);
    vi.spyOn(propertyApi, 'listProperties').mockResolvedValue([
      { id: 1, name: 'Family House', address: 'Phnom Penh' }
    ]);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createBuildingsApp();
    app.mount(host);
    await router.push('/buildings');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.textContent).toContain('Building A');
    });
    expect(host.textContent).toContain('Family House');
    expect(host.querySelector('#building-property').textContent).toContain('Family House');

    app.unmount();
    host.remove();
  });

  it('filters buildings and shows their property and unit counts', async () => {
    vi.spyOn(buildingApi, 'listBuildings').mockResolvedValue([
      {
        id: 1,
        propertyId: 1,
        name: 'Room 2',
        floorCount: 2,
        status: 'active'
      },
      {
        id: 2,
        propertyId: 2,
        name: 'North Wing',
        floorCount: 1,
        status: 'inactive'
      }
    ]);
    vi.spyOn(propertyApi, 'listProperties').mockResolvedValue([
      { id: 1, name: 'House', address: 'Phnom Penh' },
      { id: 2, name: 'Villa', address: 'Kampot' }
    ]);
    vi.spyOn(unitApi, 'listUnits').mockResolvedValue([
      { id: 10, buildingId: 1 },
      { id: 11, buildingId: 1 },
      { id: 12, buildingId: 2 }
    ]);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createBuildingsApp();
    app.mount(host);
    await router.push('/buildings');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.textContent).toContain('2 Units');
      expect(host.textContent).toContain('House');
    });

    host.querySelector('[aria-label="Filter buildings by property"]').click();
    await vi.waitFor(() => {
      expect(host.querySelector('[role="listbox"]')).not.toBeNull();
    });
    Array.from(host.querySelectorAll('[role="option"]'))
      .find((option) => option.textContent.includes('Villa'))
      .click();
    await vi.waitFor(() => {
      expect(host.textContent).toContain('North Wing');
      expect(host.textContent).not.toContain('Room 2');
    });

    host.querySelector('[aria-label="Filter buildings by status"]').click();
    await vi.waitFor(() => {
      expect(host.querySelector('[role="listbox"]')).not.toBeNull();
    });
    Array.from(host.querySelectorAll('[role="option"]'))
      .find((option) => option.textContent.includes('Inactive'))
      .click();
    await vi.waitFor(() => {
      expect(host.querySelector('.building-action-heading')).not.toBeNull();
      expect(host.querySelector('.building-action-heading').textContent).toBe('Action');
    });

    app.unmount();
    host.remove();
  });

  it('shows API errors from building loading', async () => {
    vi.spyOn(buildingApi, 'listBuildings').mockRejectedValue(
      new Error('Unable to load buildings')
    );
    vi.spyOn(propertyApi, 'listProperties').mockResolvedValue([]);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createBuildingsApp();
    app.mount(host);
    await router.push('/buildings');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.textContent).toContain('Unable to load buildings');
    });

    app.unmount();
    host.remove();
  });

  it('creates a building under an owned property', async () => {
    vi.spyOn(buildingApi, 'listBuildings').mockResolvedValue([]);
    vi.spyOn(propertyApi, 'listProperties').mockResolvedValue([
      { id: 1, name: 'Family House', address: 'Phnom Penh' }
    ]);
    const createSpy = vi.spyOn(buildingApi, 'createBuilding').mockResolvedValue({
      id: 1,
      propertyId: 1,
      name: 'Building C',
      floorCount: 4,
      status: 'active'
    });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createBuildingsApp();
    app.mount(host);
    await router.push('/buildings');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.querySelector('#building-property')).not.toBeNull();
    });
    host.querySelector('#building-name').value = 'Building C';
    host.querySelector('#building-name').dispatchEvent(new Event('input'));
    host.querySelector('#building-floors').value = '4';
    host.querySelector('#building-floors').dispatchEvent(new Event('input'));
    host.querySelector('form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true })
    );

    await vi.waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith({
        propertyId: 1,
        name: 'Building C',
        floorCount: 4,
        status: 'active'
      });
    });

    app.unmount();
    host.remove();
  });

  it('edits a building and submits update', async () => {
    vi.spyOn(buildingApi, 'listBuildings').mockResolvedValue([
      {
        id: 1,
        propertyId: 1,
        name: 'Building A',
        floorCount: 3,
        status: 'active'
      }
    ]);
    vi.spyOn(propertyApi, 'listProperties').mockResolvedValue([
      { id: 1, name: 'Family House', address: 'Phnom Penh' }
    ]);
    const updateSpy = vi.spyOn(buildingApi, 'updateBuilding').mockResolvedValue({
      id: 1,
      propertyId: 1,
      name: 'Building Updated',
      floorCount: 5,
      status: 'inactive'
    });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createBuildingsApp();
    app.mount(host);
    await router.push('/buildings');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.querySelector('button.btn-outline-primary')).not.toBeNull();
    });
    host.querySelector('button.btn-outline-primary').click();
    host.querySelector('#building-name').value = 'Building Updated';
    host.querySelector('#building-name').dispatchEvent(new Event('input'));
    host.querySelector('#building-floors').value = '5';
    host.querySelector('#building-floors').dispatchEvent(new Event('input'));
    host.querySelector('#building-status').click();
    await vi.waitFor(() => {
      expect(host.querySelector('[role="listbox"]')).not.toBeNull();
    });
    Array.from(host.querySelectorAll('[role="option"]'))
      .find((option) => option.textContent.includes('Inactive'))
      .click();
    host.querySelector('form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true })
    );

    await vi.waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(
        1,
        expect.objectContaining({
          name: 'Building Updated',
          floorCount: 5,
          status: 'inactive'
        })
      );
    });

    app.unmount();
    host.remove();
  });
});
