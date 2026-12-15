import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import MaintenanceView from '../src/views/MaintenanceView.vue';
import * as maintenanceApi
  from '../src/services/maintenance-api.js';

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

  it('loads and displays maintenance requests', async () => {
    vi.spyOn(
      maintenanceApi,
      'listMaintenanceRequests'
    ).mockResolvedValue([{
      id: 1,
      tenantId: 7,
      unitId: 5,
      description: 'Kitchen tap leaking',
      status: 'open',
      expense: 0,
      resolution: null
    }]);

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
