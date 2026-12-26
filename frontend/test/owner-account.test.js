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
        bankCurrency: 'USD',
        exchangeRateKhrPerUsd: 4100.5
      }
    });
    const updateSpy = vi.spyOn(ownerAccountApi, 'updateOwnerBankDetails')
      .mockResolvedValue({
        bankName: 'ABA Bank',
        bankAccountName: 'Owner One',
        bankAccountNumber: '000 987 654',
        bankCurrency: 'USD'
      });
    const updateExchangeRateSpy = vi.spyOn(
        ownerAccountApi,
        'updateOwnerExchangeRate'
    ).mockResolvedValue({
        exchangeRateKhrPerUsd: 4200.25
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
    expect(
      host.querySelector('.currency-flag[aria-label="United States flag"]')
    ).not.toBeNull();
    const currencyTrigger = host.querySelector('#owner-bank-currency');
    currencyTrigger.click();
    let khrOption;
    await vi.waitFor(() => {
      khrOption = [...host.querySelectorAll('.styled-select__option')]
        .find((option) => option.textContent.includes('KHR (៛)'));
      expect(khrOption).toBeTruthy();
    });
    khrOption.click();
    await vi.waitFor(() => {
      expect(
        host.querySelector('.currency-flag[aria-label="Cambodia flag"]')
      ).not.toBeNull();
    });
    currencyTrigger.click();
    let usdOption;
    await vi.waitFor(() => {
      usdOption = [...host.querySelectorAll('.styled-select__option')]
        .find((option) => option.textContent.includes('USD ($)'));
      expect(usdOption).toBeTruthy();
    });
    usdOption.click();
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
    const exchangeRateInput = host.querySelector('#owner-exchange-rate');
    expect(exchangeRateInput.value).toBe('4100.5');
    exchangeRateInput.value = '4200.25';
    exchangeRateInput.dispatchEvent(new Event('input', { bubbles: true }));
    host.querySelector('.owner-exchange-rate-card')
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() => {
      expect(updateExchangeRateSpy).toHaveBeenCalledWith('4200.25');
      expect(host.textContent).toContain('Currency exchange rate saved.');
    });

    app.unmount();
    host.remove();
  });

  it('uploads and saves the invoice signature and payment QR', async () => {
    vi.spyOn(authApi, 'getCurrentOwner').mockResolvedValue({
      owner: { signatureDataUrl: '' }
    });
    const signatureDataUrl = 'data:image/png;base64,c2ln';
    const updateInvoiceImagesSpy = vi.spyOn(
      ownerAccountApi,
      'updateOwnerInvoiceImages'
    ).mockResolvedValue({
      signatureDataUrl,
      paymentQrDataUrl: signatureDataUrl
    });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createOwnerAccountApp();
    await router.push('/owner-account');
    app.mount(host);
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.querySelector('#owner-signature-file')).not.toBeNull();
      expect(host.querySelector('#owner-payment-qr-file')).not.toBeNull();
      expect(host.textContent).toContain('Invoice signature & KHQR');
    });
    const input = host.querySelector('#owner-signature-file');
    const file = new File(['sig'], 'signature.png', {
      type: 'image/png'
    });
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [file]
    });
    input.dispatchEvent(new Event('change'));

    await vi.waitFor(() => {
      expect(
        host.querySelector(
          '.owner-upload-tile img[alt="Invoice signature preview"]'
        )?.getAttribute('src')
      ).toBe(signatureDataUrl);
    });

    const qrInput = host.querySelector('#owner-payment-qr-file');
    Object.defineProperty(qrInput, 'files', {
      configurable: true,
      value: [new File(['sig'], 'payment-qr.png', { type: 'image/png' })]
    });
    qrInput.dispatchEvent(new Event('change'));
    await vi.waitFor(() => {
      expect(
        host.querySelector('.owner-upload-tile img[alt="Payment QR code preview"]')
          ?.getAttribute('src')
      ).toBe(signatureDataUrl);
    });

    Array.from(host.querySelectorAll('button'))
      .find((button) => button.textContent.includes('Save signature & QR'))
      .click();

    await vi.waitFor(() => {
      expect(updateInvoiceImagesSpy).toHaveBeenCalledWith({
        signatureDataUrl,
        paymentQrDataUrl: signatureDataUrl
      });
      expect(host.textContent).toContain('Invoice signature and QR saved.');
    });

    app.unmount();
    host.remove();
  });
});
