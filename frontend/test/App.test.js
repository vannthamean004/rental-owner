import { describe, expect, it } from 'vitest';
import { createApp, h } from 'vue';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';
import App from '../src/App.vue';

describe('App', () => {
  it('renders the current router view', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{
        path: '/',
        component: { render: () => h('h1', 'Rental Owner Health') }
      }]
    });
    const host = document.createElement('div');
    document.body.appendChild(host);
    const app = createApp(App);
    app.use(router);

    app.mount(host);
    await router.isReady();

    expect(host.querySelector('h1').textContent).toBe('Rental Owner Health');

    app.unmount();
    host.remove();
  });
});
