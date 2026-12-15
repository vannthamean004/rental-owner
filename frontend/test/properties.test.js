import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import PropertiesView from '../src/views/PropertiesView.vue';
import * as propertyApi from '../src/services/property-api.js';

function createPropertiesApp() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/properties', component: PropertiesView },
      { path: '/dashboard', component: { template: '<h1>Dashboard</h1>' } }
    ]
  });
  const app = createApp(PropertiesView);
  app.use(router);
  return { app, router };
}

describe('properties view', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads and displays properties', async () => {
    vi.spyOn(propertyApi, 'listProperties').mockResolvedValue([
      {
        id: 1,
        name: 'Family House',
        address: 'Phnom Penh',
        status: 'active'
      }
    ]);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createPropertiesApp();
    app.mount(host);
    await router.push('/properties');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.textContent).toContain('Family House');
    });
    expect(host.textContent).toContain('Phnom Penh');
    expect(host.textContent).toContain('active');

    app.unmount();
    host.remove();
  });

  it('shows API errors when loading properties fails', async () => {
    vi.spyOn(propertyApi, 'listProperties').mockRejectedValue(
      new Error('Unable to load properties')
    );

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createPropertiesApp();
    app.mount(host);
    await router.push('/properties');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.textContent).toContain('Unable to load properties');
    });

    app.unmount();
    host.remove();
  });

  it('creates a property and reloads the list', async () => {
    vi.spyOn(propertyApi, 'listProperties').mockResolvedValue([]);
    const createSpy = vi.spyOn(propertyApi, 'createProperty').mockResolvedValue({
      id: 1,
      name: 'New House',
      address: 'Kampot',
      status: 'active'
    });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createPropertiesApp();
    app.mount(host);
    await router.push('/properties');
    await router.isReady();

    host.querySelector('#property-name').value = 'New House';
    host.querySelector('#property-name').dispatchEvent(new Event('input'));
    host.querySelector('#property-address').value = 'Kampot';
    host.querySelector('#property-address').dispatchEvent(new Event('input'));
    host.querySelector('form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true })
    );

    await vi.waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith({
        name: 'New House',
        address: 'Kampot',
        status: 'active'
      });
    });

    app.unmount();
    host.remove();
  });

  it('starts editing a property and updates it', async () => {
    vi.spyOn(propertyApi, 'listProperties').mockResolvedValue([
      {
        id: 1,
        name: 'Family House',
        address: 'Phnom Penh',
        status: 'active'
      }
    ]);
    const updateSpy = vi.spyOn(propertyApi, 'updateProperty').mockResolvedValue({
      id: 1,
      name: 'Updated House',
      address: 'Phnom Penh',
      status: 'inactive'
    });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createPropertiesApp();
    app.mount(host);
    await router.push('/properties');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.querySelector('button.btn-outline-primary')).not.toBeNull();
    });
    host.querySelector('button.btn-outline-primary').click();
    host.querySelector('#property-name').value = 'Updated House';
    host.querySelector('#property-name').dispatchEvent(new Event('input'));
    host.querySelector('#property-status').value = 'inactive';
    host.querySelector('#property-status').dispatchEvent(new Event('change'));
    host.querySelector('form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true })
    );

    await vi.waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(
        1,
        expect.objectContaining({
          name: 'Updated House',
          status: 'inactive'
        })
      );
    });

    app.unmount();
    host.remove();
  });
});
