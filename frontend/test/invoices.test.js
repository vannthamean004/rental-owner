import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import InvoicesView from '../src/views/InvoicesView.vue';
import * as invoiceApi from '../src/services/invoice-api.js';
import * as leaseApi from '../src/services/lease-api.js';
import * as billingPeriodApi from
  '../src/services/billing-period-api.js';

function createInvoicesApp() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/invoices',
        component: InvoicesView
      },
      {
        path: '/dashboard',
        component: { template: '<h1>Dashboard</h1>' }
      }
    ]
  });
  const app = createApp(InvoicesView);
  app.use(router);
  return { app, router };
}

describe('invoices view', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads and displays invoices', async () => {
    vi.spyOn(invoiceApi, 'listInvoices').mockResolvedValue([
      {
        id: 1,
        leaseId: 1,
        billingPeriodId: 10,
        invoiceNumber: 'INV-2026-001',
        rentAmount: 250000,
        waterAmount: 15000,
        electricityAmount: 30000,
        otherAmount: 5000,
        totalAmount: 300000,
        currency: 'USD',
        status: 'pending',
        dueDate: '2026-02-05'
      }
    ]);
    vi.spyOn(leaseApi, 'listLeases').mockResolvedValue([
      { id: 1, unitId: 1 }
    ]);
    vi.spyOn(
      billingPeriodApi,
      'listBillingPeriods'
    ).mockResolvedValue([
      { id: 10, periodStart: '2026-01-01' }
    ]);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createInvoicesApp();
    app.mount(host);
    await router.push('/invoices');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.textContent).toContain('INV-2026-001');
    });
    expect(host.textContent).toContain('USD $3000.00');
    expect(host.textContent).toContain('pending');

    app.unmount();
    host.remove();
  });

  it('shows API errors', async () => {
    vi.spyOn(invoiceApi, 'listInvoices').mockRejectedValue(
      new Error('Unable to load invoices')
    );
    vi.spyOn(leaseApi, 'listLeases').mockResolvedValue([]);
    vi.spyOn(
      billingPeriodApi,
      'listBillingPeriods'
    ).mockResolvedValue([]);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createInvoicesApp();
    app.mount(host);
    await router.push('/invoices');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.textContent).toContain(
        'Unable to load invoices'
      );
    });

    app.unmount();
    host.remove();
  });

  it('creates invoice and shows server-calculated total preview', async () => {
    vi.spyOn(invoiceApi, 'listInvoices').mockResolvedValue([]);
    vi.spyOn(leaseApi, 'listLeases').mockResolvedValue([
      { id: 1, unitId: 1 }
    ]);
    vi.spyOn(
      billingPeriodApi,
      'listBillingPeriods'
    ).mockResolvedValue([
      { id: 10, periodStart: '2026-01-01' }
    ]);
    const createSpy =
      vi.spyOn(invoiceApi, 'createInvoice')
        .mockResolvedValue({
          id: 1,
          leaseId: 1,
          billingPeriodId: 10,
          invoiceNumber: 'INV-2026-002',
          currency: 'USD',
          rentAmount: 250000,
          waterAmount: 15000,
          electricityAmount: 30000,
          otherAmount: 5000,
          totalAmount: 300000,
          status: 'pending',
          dueDate: '2026-03-05'
        });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createInvoicesApp();
    app.mount(host);
    await router.push('/invoices');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.querySelector('#invoice-number')).not.toBeNull();
    });
    host.querySelector('#invoice-number').value = 'INV-2026-002';
    host.querySelector('#invoice-number').dispatchEvent(
      new Event('input')
    );
    host.querySelector('#invoice-due-date').value = '2026-03-05';
    host.querySelector('#invoice-due-date').dispatchEvent(
      new Event('input')
    );
    host.querySelector('#invoice-rent').value = '250000';
    host.querySelector('#invoice-rent').dispatchEvent(
      new Event('input')
    );
    host.querySelector('#invoice-water').value = '15000';
    host.querySelector('#invoice-water').dispatchEvent(
      new Event('input')
    );
    host.querySelector('#invoice-electricity').value = '30000';
    host.querySelector('#invoice-electricity').dispatchEvent(
      new Event('input')
    );
    host.querySelector('#invoice-other').value = '5000';
    host.querySelector('#invoice-other').dispatchEvent(
      new Event('input')
    );

    await vi.waitFor(() => {
      expect(host.textContent).toContain('USD $3000.00');
    });

    host.querySelector('form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true })
    );

    await vi.waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith({
        leaseId: 1,
        billingPeriodId: 10,
        invoiceNumber: 'INV-2026-002',
        currency: 'USD',
        rentAmount: 250000,
        waterAmount: 15000,
        electricityAmount: 30000,
        otherAmount: 5000,
        status: 'pending',
        dueDate: '2026-03-05'
      });
    });

    app.unmount();
    host.remove();
  });
});
