import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import PaymentsView from '../src/views/PaymentsView.vue';
import * as paymentApi from '../src/services/payment-api.js';
import * as invoiceApi from '../src/services/invoice-api.js';

function createPaymentsApp() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/payments',
        component: PaymentsView
      },
      {
        path: '/dashboard',
        component: { template: '<h1>Dashboard</h1>' }
      }
    ]
  });
  const app = createApp(PaymentsView);
  app.use(router);
  return { app, router };
}

describe('payments view', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('loads and displays payments', async () => {
    vi.spyOn(paymentApi, 'listPayments').mockResolvedValue([
      {
        id: 1,
        invoiceId: 1,
        amount: 300000,
        currency: 'USD',
        provider: 'aba-payway',
        providerReference: 'ABA-1-1',
        status: 'pending'
      }
    ]);
    vi.spyOn(invoiceApi, 'listInvoices').mockResolvedValue([
      {
        id: 1,
        invoiceNumber: 'INV-2026-001',
        totalAmount: 300000,
        currency: 'USD',
        status: 'pending'
      }
    ]);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createPaymentsApp();
    app.mount(host);
    await router.push('/payments');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.textContent).toContain('ABA-1-1');
    });
    expect(host.textContent).toContain('USD $3,000.00');
    expect(host.textContent).toContain('Pending');
    expect(host.querySelectorAll('.payments-summary__card'))
      .toHaveLength(3);
    expect(host.querySelector('.payments-table')).not.toBeNull();

    app.unmount();
    host.remove();
  });

  it('stops background polling when the session is unauthorized', async () => {
    vi.useFakeTimers();
    const listPayments = vi.spyOn(paymentApi, 'listPayments')
      .mockRejectedValue(Object.assign(
        new Error('Authentication is required'),
        { code: 'AUTH_REQUIRED', status: 401 }
      ));
    vi.spyOn(invoiceApi, 'listInvoices').mockResolvedValue([]);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createPaymentsApp();
    app.mount(host);
    await router.push('/payments');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.textContent).toContain('Authentication is required');
    });
    await vi.advanceTimersByTimeAsync(60000);
    expect(listPayments).toHaveBeenCalledTimes(1);

    app.unmount();
    host.remove();
  });

  it('creates a payment for the selected invoice', async () => {
    vi.spyOn(paymentApi, 'listPayments').mockResolvedValue([]);
    vi.spyOn(invoiceApi, 'listInvoices').mockResolvedValue([
      {
        id: 1,
        invoiceNumber: 'INV-2026-001',
        totalAmount: 300000,
        currency: 'USD',
        status: 'pending'
      }
    ]);
    const createSpy = vi.spyOn(paymentApi, 'createPayment')
      .mockResolvedValue({
        payment: { id: 1, amount: 300000, currency: 'USD' },
        providerReference: 'ABCDEF0123456789ABCD',
        qrImage: 'data:image/png;base64,aGVsbG8=',
        qrString: '000201',
        deeplink: 'abamobilebank://payment'
      });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createPaymentsApp();
    app.mount(host);
    await router.push('/payments');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.querySelector('#payment-invoice')).not.toBeNull();
    });
    host.querySelector('#payment-invoice').value = '1';
    host.querySelector('#payment-invoice').dispatchEvent(
      new Event('change', { bubbles: true })
    );
    host.querySelector('form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true })
    );

    await vi.waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith({
        invoiceId: 1,
        amount: 300000
      });
    });
    await vi.waitFor(() => {
      expect(
        host.querySelector('img[alt="ABA PayWay payment QR code"]')
      ).not.toBeNull();
    });

    app.unmount();
    host.remove();
  });

  it('keeps KHR invoice amounts as whole riel when creating payment', async () => {
    vi.spyOn(paymentApi, 'listPayments').mockResolvedValue([]);
    vi.spyOn(invoiceApi, 'listInvoices').mockResolvedValue([{
      id: 2,
      invoiceNumber: 'INV-2026-002',
      totalAmount: 258000,
      currency: 'KHR',
      status: 'pending'
    }]);
    const createSpy = vi.spyOn(paymentApi, 'createPayment')
      .mockResolvedValue({
        payment: { id: 2, amount: 258000, currency: 'KHR' },
        providerReference: 'ABA-KHR-2',
        qrImage: 'data:image/png;base64,aGVsbG8='
      });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createPaymentsApp();
    app.mount(host);
    await router.push('/payments');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.querySelector('#payment-amount')?.value)
        .toBe('258000');
      expect(host.textContent).toContain('KHR 258,000៛');
    });
    host.querySelector('form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true })
    );
    await vi.waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith({
        invoiceId: 2,
        amount: 258000
      });
    });

    app.unmount();
    host.remove();
  });

  it('keeps the payment form grid stable when an invoice currency is unset', async () => {
    vi.spyOn(paymentApi, 'listPayments').mockResolvedValue([]);
    vi.spyOn(invoiceApi, 'listInvoices').mockResolvedValue([{
      id: 3,
      invoiceNumber: 'INV-2026-003',
      totalAmount: 258000,
      currency: null,
      status: 'pending'
    }]);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createPaymentsApp();
    app.mount(host);
    await router.push('/payments');
    await router.isReady();

    await vi.waitFor(() => {
      expect(
        host.querySelector('.payments-create-fields')?.classList
          .contains('has-currency')
      ).toBe(true);
    });
    const currencyTrigger =
      host.querySelector('#payment-currency');
    currencyTrigger.click();
    let usdOption;
    await vi.waitFor(() => {
      usdOption = [...host.querySelectorAll(
        '.styled-select__option'
      )].find((option) => option.textContent.includes('USD'));
      expect(usdOption).toBeTruthy();
    });
    expect(usdOption).toBeTruthy();
    usdOption.click();
    await vi.waitFor(() => {
      expect(
        host.querySelector('.payments-create-fields')?.classList
          .contains('has-currency')
      ).toBe(true);
      expect(host.querySelector('#payment-amount').value)
        .toBe('2580.00');
    });

    app.unmount();
    host.remove();
  });

  it('shows receipt status and manually confirms a payment', async () => {
    vi.spyOn(paymentApi, 'listPayments').mockResolvedValue([
      {
        id: 1,
        invoiceId: 1,
        amount: 300000,
        provider: 'aba-payway',
        providerReference: 'ABA-1-1',
        status: 'processing',
        receiptNumber: null
      }
    ]);
    vi.spyOn(invoiceApi, 'listInvoices').mockResolvedValue([
      {
        id: 1,
        invoiceNumber: 'INV-2026-001',
        totalAmount: 300000,
        currency: 'USD',
        status: 'pending'
      }
    ]);
    vi.spyOn(window, 'prompt').mockReturnValue('Bank receipt 123');
    vi.spyOn(paymentApi, 'confirmPayment')
      .mockResolvedValue({
        id: 1,
        status: 'paid',
        receiptNumber: 'RCT-1-001'
      });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createPaymentsApp();
    app.mount(host);
    await router.push('/payments');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.textContent).toContain('Processing');
    });
    const confirmButton = Array.from(host.querySelectorAll('button'))
      .find((button) =>
        button.textContent.includes('Confirm manually')
      );
    confirmButton.dispatchEvent(
      new Event('click', { bubbles: true })
    );

    await vi.waitFor(() => {
      expect(paymentApi.confirmPayment)
        .toHaveBeenCalledWith(1, 'Bank receipt 123');
    });

    app.unmount();
    host.remove();
  });

  it('sends an active payment QR to its tenant', async () => {
    vi.spyOn(paymentApi, 'listPayments')
      .mockResolvedValue([{
        id: 1,
        invoiceId: 1,
        amount: 300000,
        currency: 'USD',
        provider: 'aba-payway',
        providerReference: 'ABA-1-1',
        status: 'pending',
        qrImage: 'data:image/png;base64,aGVsbG8=',
        qrExpiresAt: new Date(Date.now() + 60_000)
      }]);
    vi.spyOn(invoiceApi, 'listInvoices').mockResolvedValue([]);
    const sendQr = vi.spyOn(paymentApi, 'sendPaymentQrToTenant')
      .mockResolvedValue({ id: 1, qrSentAt: new Date() });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createPaymentsApp();
    app.mount(host);
    await router.push('/payments');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.textContent).toContain('View QR');
    });
    host.querySelector('.payments-qr-button').click();
    await vi.waitFor(() => {
      expect(host.querySelector('.payments-qr-modal')).not.toBeNull();
    });
    Array.from(host.querySelectorAll('button'))
      .find((button) => button.textContent.includes('Send QR to tenant'))
      .click();

    await vi.waitFor(() => {
      expect(sendQr).toHaveBeenCalledWith(1);
      expect(host.textContent).toContain('Payment QR sent to the tenant');
    });

    app.unmount();
    host.remove();
  });

  it('shows a dismissible warning when PayWay status cannot be checked', async () => {
    vi.spyOn(paymentApi, 'listPayments').mockResolvedValue([{
      id: 1,
      invoiceId: 1,
      amount: 300000,
      currency: 'USD',
      provider: 'aba-payway',
      providerReference: 'ABA-1-1',
      status: 'pending'
    }]);
    vi.spyOn(invoiceApi, 'listInvoices').mockResolvedValue([]);
    vi.spyOn(paymentApi, 'checkPaymentStatus').mockRejectedValue(
      new Error('ABA PayWay transaction check returned invalid JSON')
    );

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createPaymentsApp();
    app.mount(host);
    await router.push('/payments');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.textContent).toContain('ABA-1-1');
    });
    [...host.querySelectorAll('button')]
      .find((button) => button.textContent.includes('Check PayWay'))
      .click();

    await vi.waitFor(() => {
      const notification = host.querySelector('.payments-notification');
      expect(notification).not.toBeNull();
      expect(notification.classList.contains('is-warning')).toBe(true);
      expect(notification.textContent)
        .toContain('Payment status unavailable');
      expect(notification.textContent)
        .toContain('Its status has not been changed.');
      expect(notification.textContent)
        .not.toContain('invalid JSON');
    });
    host.querySelector('[aria-label="Dismiss notification"]').click();
    await vi.waitFor(() => {
      expect(host.querySelector('.payments-notification')).toBeNull();
    });

    app.unmount();
    host.remove();
  });

  it('shows API errors', async () => {
    vi.spyOn(paymentApi, 'listPayments').mockRejectedValue(
      new Error('Unable to load payments')
    );
    vi.spyOn(invoiceApi, 'listInvoices').mockResolvedValue([]);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createPaymentsApp();
    app.mount(host);
    await router.push('/payments');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.textContent).toContain('Unable to load payments');
    });

    app.unmount();
    host.remove();
  });
});
