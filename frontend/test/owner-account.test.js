import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import OwnerAccountView from '../src/views/OwnerAccountView.vue';
import * as authApi from '../src/services/auth-api.js';
import * as ownerAccountApi from '../src/services/owner-account-api.js';

function createOwnerAccountApp() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/owner-account', component: OwnerAccountView },
      { path: '/login', component: { template: '<h1>Login</h1>' } }
    ]
  });
  const app = createApp(OwnerAccountView);
  app.use(router);
  return { app, router };
}

describe('owner account view', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads and saves bank details for invoices', async () => {
    vi.spyOn(authApi, 'getCurrentOwner').mockResolvedValue({
      owner: {
        bankName: 'ABA Bank',
        bankAccountName: 'Owner One',
        bankAccountNumber: '000 387 094',
        bankCurrency: 'USD'
      }
    });
    const updateSpy = vi.spyOn(ownerAccountApi, 'updateOwnerBankDetails')
      .mockResolvedValue({
        bankName: 'ABA Bank',
        bankAccountName: 'Owner One',
        bankAccountNumber: '000 987 654',
        bankCurrency: 'USD'
      });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createOwnerAccountApp();
    await router.push('/owner-account');
    app.mount(host);
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.querySelector('#owner-bank-account-number').value)
        .toBe('000 387 094');
    });
    host.querySelector('#owner-bank-account-number').value = '000 987 654';
    host.querySelector('#owner-bank-account-number').dispatchEvent(
      new Event('input')
    );
    host.querySelector('form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true })
    );

    await vi.waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith({
        bankName: 'ABA Bank',
        bankAccountName: 'Owner One',
        bankAccountNumber: '000 987 654',
        bankCurrency: 'USD'
      });
    });
    await vi.waitFor(() => {
      expect(host.textContent).toContain('Invoice bank details saved.');
    });

    app.unmount();
    host.remove();
  });
});
