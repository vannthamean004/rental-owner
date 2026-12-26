import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import InvoicesView from '../src/views/InvoicesView.vue';
import InvoicePrintout from '../src/components/InvoicePrintout.vue';
import * as invoiceApi from '../src/services/invoice-api.js';
import * as leaseApi from '../src/services/lease-api.js';
import * as billingPeriodApi from
  '../src/services/billing-period-api.js';
import * as tenantApi from '../src/services/tenant-api.js';
import * as propertyApi from '../src/services/property-api.js';
import * as buildingApi from '../src/services/building-api.js';
import * as unitApi from '../src/services/unit-api.js';
import * as meterReadingApi from '../src/services/meter-reading-api.js';
import * as authApi from '../src/services/auth-api.js';
import * as paymentApi from '../src/services/payment-api.js';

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

async function chooseDate(host, fieldId, dateValue) {
  host.querySelector(`#${fieldId}`).click();
  await vi.waitFor(() => {
    expect(host.querySelector('.date-picker__grid')).not.toBeNull();
  });

  const [targetYear, targetMonth] = dateValue.slice(0, 7).split('-').map(Number);
  const targetMonthIndex = targetYear * 12 + targetMonth - 1;
  while (true) {
    const calendar = host.querySelector('.date-picker__grid');
    const [year, month] = calendar.dataset.calendarMonth.split('-').map(Number);
    const monthIndex = year * 12 + month - 1;
    if (monthIndex === targetMonthIndex) break;

    const direction = targetMonthIndex < monthIndex ? -1 : 1;
    const nextMonth = new Date(year, month - 1 + direction, 1);
    const nextMonthValue = [
      nextMonth.getFullYear(),
      String(nextMonth.getMonth() + 1).padStart(2, '0')
    ].join('-');
    host.querySelector(
      direction < 0
        ? '[aria-label="Previous month"]'
        : '[aria-label="Next month"]'
    ).click();
    await vi.waitFor(() => {
      expect(host.querySelector('.date-picker__grid').dataset.calendarMonth)
        .toBe(nextMonthValue);
    });
  }

  await vi.waitFor(() => {
    expect(host.querySelector(`[data-date="${dateValue}"]`)).not.toBeNull();
  });
  host.querySelector(`[data-date="${dateValue}"]`).click();
}

describe('invoices view', () => {
  beforeEach(() => {
    vi.spyOn(authApi, 'getCurrentOwner').mockResolvedValue({
      owner: { exchangeRateKhrPerUsd: 4100 }
    });
    vi.spyOn(unitApi, 'listUnits').mockResolvedValue([
      { id: 1, unitNumber: '1' }
    ]);
    vi.spyOn(meterReadingApi, 'listMeterReadings').mockResolvedValue([]);
  });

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
      {
        id: 10,
        leaseId: 1,
        periodStart: '2026-01-01',
        periodEnd: '2026-01-31',
        dueDate: '2026-02-05'
      }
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
    expect(host.textContent)
      .toContain('Meter readings missing for this billing period');
    expect(host.textContent).toContain('$3,000.00');
    expect(host.textContent).toContain('Pending');
    expect(host.querySelector('#invoice-lease').textContent)
      .toContain('Lease 1 - Room 1');
    expect(host.querySelector('#invoice-period').textContent)
      .toContain('Jan 2026');
    expect(host.querySelector('#invoice-currency').textContent)
      .toContain('USD ($)');
    expect(host.querySelector('#invoice-status').textContent)
      .toContain('Pending');

    host.querySelector('#invoice-status-filter').click();
    await vi.waitFor(() => {
      expect(host.querySelector('#invoice-status-filter')
        .closest('.styled-select')
        .querySelectorAll('.styled-select__option')).toHaveLength(5);
    });
    const allStatusOption = [
      ...host.querySelector('#invoice-status-filter')
        .closest('.styled-select')
        .querySelectorAll('.styled-select__option')
    ].find((option) => option.textContent.includes('All'));
    expect(allStatusOption.classList.contains('is-selected')).toBe(true);
    expect(allStatusOption.querySelector('.invoice-status-filter__dot'))
      .not.toBeNull();

    const search = host.querySelector('input[type="search"]');
    search.value = 'INV-missing';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.waitFor(() => {
      expect(host.textContent).toContain('No invoices match your search.');
    });
    search.value = 'INV-2026-001';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.waitFor(() => {
      expect(host.textContent).toContain('INV-2026-001');
    });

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

  it('autofills invoice number, due date, rent and utility charges', async () => {
    vi.spyOn(invoiceApi, 'listInvoices').mockResolvedValue([]);
    vi.spyOn(leaseApi, 'listLeases').mockResolvedValue([
      { id: 1, unitId: 1, monthlyRent: 250000 }
    ]);
    vi.spyOn(billingPeriodApi, 'listBillingPeriods').mockResolvedValue([
      {
        id: 10,
        leaseId: 1,
        periodStart: '2026-01-01',
        periodEnd: '2026-01-31',
        dueDate: '2026-02-05'
      }
    ]);
    meterReadingApi.listMeterReadings.mockResolvedValue([
      {
        id: 1,
        unitId: 1,
        utilityType: 'water',
        periodStart: '2026-01-01',
        periodEnd: '2026-01-31',
        amount: 15000
      },
      {
        id: 2,
        unitId: 1,
        utilityType: 'electricity',
        periodStart: '2026-01-01',
        periodEnd: '2026-01-31',
        amount: 30000
      }
    ]);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createInvoicesApp();
    app.mount(host);
    await router.push('/invoices');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.querySelector('#invoice-number')?.value)
        .toBe('INV-2026-01-P10');
      expect(host.querySelector('#invoice-due-date')?.textContent)
        .toContain('5 Feb 2026');
      expect(host.querySelector('#invoice-rent')?.value).toBe('2500.00');
      expect(host.querySelector('#invoice-water')?.value).toBe('150.00');
      expect(host.querySelector('#invoice-electricity')?.value)
        .toBe('300.00');
      expect(host.textContent).toContain('$2,950.00');
    });

    host.querySelector('#invoice-currency').click();
    await vi.waitFor(() => {
      expect(
        host.querySelector('#invoice-currency')
          .closest('.styled-select')
          .querySelectorAll('.styled-select__option')
      ).toHaveLength(2);
    });
    [...host.querySelector('#invoice-currency')
      .closest('.styled-select')
      .querySelectorAll('.styled-select__option')]
      .find((option) => option.textContent.includes('KHR'))
      .click();
    await vi.waitFor(() => {
      expect(host.querySelector('#invoice-rent').value)
        .toBe('10250000');
      expect(host.querySelector('#invoice-water').value).toBe('615000');
      expect(host.querySelector('#invoice-electricity').value)
        .toBe('1230000');
      expect(host.textContent)
        .toContain('1 USD = 4,100 KHR');
    });
    host.querySelector('#invoice-other').value = '41000';
    host.querySelector('#invoice-other').dispatchEvent(
      new Event('input', { bubbles: true })
    );
    host.querySelector('#invoice-currency').click();
    await vi.waitFor(() => {
      expect(
        host.querySelector('#invoice-currency')
          .closest('.styled-select')
          .querySelectorAll('.styled-select__option')
      ).toHaveLength(2);
    });
    [...host.querySelector('#invoice-currency')
      .closest('.styled-select')
      .querySelectorAll('.styled-select__option')]
      .find((option) => option.textContent.includes('USD'))
      .click();
    await vi.waitFor(() => {
      expect(host.querySelector('#invoice-rent').value).toBe('2500.00');
      expect(host.querySelector('#invoice-water').value).toBe('150.00');
      expect(host.querySelector('#invoice-electricity').value)
        .toBe('300.00');
      expect(host.querySelector('#invoice-other').value).toBe('10.00');
    });

    app.unmount();
    host.remove();
  });

  it('requires an owner exchange rate before converting to KHR', async () => {
    vi.spyOn(invoiceApi, 'listInvoices').mockResolvedValue([]);
    vi.spyOn(leaseApi, 'listLeases').mockResolvedValue([
      { id: 1, unitId: 1, monthlyRent: 250000 }
    ]);
    vi.spyOn(billingPeriodApi, 'listBillingPeriods').mockResolvedValue([
      {
        id: 10,
        leaseId: 1,
        periodStart: '2026-01-01',
        periodEnd: '2026-01-31',
        dueDate: '2026-02-05'
      }
    ]);
    authApi.getCurrentOwner.mockResolvedValue({
      owner: { exchangeRateKhrPerUsd: null }
    });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createInvoicesApp();
    app.mount(host);
    await router.push('/invoices');
    await router.isReady();
    await vi.waitFor(() => {
      expect(host.querySelector('#invoice-rent')?.value).toBe('2500.00');
    });

    host.querySelector('#invoice-currency').click();
    await vi.waitFor(() => {
      expect(
        host.querySelector('#invoice-currency')
          .closest('.styled-select')
          .querySelectorAll('.styled-select__option')
      ).toHaveLength(2);
    });
    [...host.querySelector('#invoice-currency')
      .closest('.styled-select')
      .querySelectorAll('.styled-select__option')]
      .find((option) => option.textContent.includes('KHR'))
      .click();
    await vi.waitFor(() => {
      expect(host.querySelector('#invoice-rent').value).toBe('');
      expect(host.textContent).toContain(
        'Set the exchange rate in Owner account'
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
      {
        id: 10,
        leaseId: 1,
        periodStart: '2026-01-01',
        periodEnd: '2026-01-31'
      }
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
    await chooseDate(host, 'invoice-due-date', '2026-03-05');
    host.querySelector('#invoice-rent').value = '2500';
    host.querySelector('#invoice-rent').dispatchEvent(
      new Event('input')
    );
    host.querySelector('#invoice-water').value = '150';
    host.querySelector('#invoice-water').dispatchEvent(
      new Event('input')
    );
    host.querySelector('#invoice-electricity').value = '300';
    host.querySelector('#invoice-electricity').dispatchEvent(
      new Event('input')
    );
    host.querySelector('#invoice-other').value = '50';
    host.querySelector('#invoice-other').dispatchEvent(
      new Event('input')
    );

    await vi.waitFor(() => {
      expect(host.textContent).toContain('$3,000.00');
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

  it('prepares an invoice with tenant, property and meter details for printing', async () => {
    vi.spyOn(invoiceApi, 'listInvoices').mockResolvedValue([{
      id: 1,
      leaseId: 1,
      billingPeriodId: 10,
      invoiceNumber: 'INV-2026-001',
      rentAmount: 6000,
      waterAmount: 75,
      electricityAmount: 450,
      otherAmount: 0,
      totalAmount: 6525,
      currency: 'USD',
      status: 'pending',
      createdAt: '2026-03-31T00:00:00.000Z',
      dueDate: '2026-04-05'
    }]);
    vi.spyOn(leaseApi, 'listLeases').mockResolvedValue([
      { id: 1, tenantId: 7, unitId: 2 }
    ]);
    vi.spyOn(billingPeriodApi, 'listBillingPeriods').mockResolvedValue([
      {
        id: 10,
        leaseId: 1,
        periodStart: '2026-03-01',
        periodEnd: '2026-03-31'
      }
    ]);
    vi.spyOn(tenantApi, 'listTenants').mockResolvedValue([
      { id: 7, fullName: 'Vanntho' }
    ]);
    vi.spyOn(propertyApi, 'listProperties').mockResolvedValue([
      { id: 4, name: 'Green Village', address: 'Phnom Penh' }
    ]);
    vi.spyOn(buildingApi, 'listBuildings').mockResolvedValue([
      { id: 3, propertyId: 4 }
    ]);
    vi.spyOn(unitApi, 'listUnits').mockResolvedValue([
      { id: 2, buildingId: 3, unitNumber: 'H1' }
    ]);
    meterReadingApi.listMeterReadings.mockResolvedValue([
      {
        unitId: 2,
        utilityType: 'electricity',
        periodStart: '2026-03-01',
        periodEnd: '2026-03-31',
        previousReading: 185,
        currentReading: 200,
        usage: 15,
        amount: 450
      },
      {
        unitId: 2,
        utilityType: 'water',
        periodStart: '2026-03-01',
        periodEnd: '2026-03-31',
        previousReading: 15,
        currentReading: 16,
        usage: 1,
        amount: 75
      }
    ]);
    vi.spyOn(authApi, 'getCurrentOwner').mockResolvedValue({
      owner: {
        name: 'Landlord',
        phone: '012345678',
        email: 'owner@example.com',
        bankName: 'ABA Bank',
        bankAccountName: 'Landlord',
        bankAccountNumber: '000 387 094',
        bankCurrency: 'USD',
        signatureDataUrl: 'data:image/png;base64,c2lnbmF0dXJl'
      }
    });
    vi.spyOn(paymentApi, 'listPayments').mockResolvedValue([]);
    const createPaymentSpy = vi.spyOn(paymentApi, 'createPayment')
      .mockResolvedValue({
        payment: {
          id: 12,
          amount: 6525,
          currency: 'USD',
          qrImage: 'data:image/png;base64,cXItZGF0YQ==',
          qrExpiresAt: new Date(Date.now() + 60_000)
        }
      });
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    const host = document.createElement('div');
    document.body.appendChild(host);
    const { app, router } = createInvoicesApp();
    app.mount(host);
    await router.push('/invoices');
    await router.isReady();

    await vi.waitFor(() => {
      expect(host.textContent).toContain('INV-2026-001');
    });
    Array.from(host.querySelectorAll('button'))
      .find((button) => button.textContent.includes('Print'))
      .click();

    await vi.waitFor(() => {
      expect(printSpy).toHaveBeenCalledOnce();
    });
    expect(createPaymentSpy).toHaveBeenCalledWith({
      invoiceId: 1,
      amount: 6525
    });
    expect(host.querySelector('.invoice-printout').textContent)
      .toContain('Green Village');
    expect(host.querySelector('.invoice-printout').textContent)
      .toContain('Vanntho');
    const meterReadings = Array.from(
      host.querySelectorAll('.invoice-printout__reading')
    ).map((reading) => reading.textContent.replace(/\s+/g, ' ').trim());
    expect(meterReadings).toContain(
      'Previous: 185 · Current: 200'
    );
    expect(meterReadings).toContain(
      'Previous: 15 · Current: 16'
    );
    expect(host.querySelector('.invoice-printout').textContent)
      .toContain('$65.25');
    expect(host.querySelector('.invoice-printout').textContent)
      .toContain('Account number: 000 387 094');
    expect(
      host.querySelector('.invoice-printout__qr img').getAttribute('src')
    ).toBe('data:image/png;base64,cXItZGF0YQ==');
    expect(
      host.querySelector('.invoice-printout__signature-line img')
        .getAttribute('src')
    ).toBe('data:image/png;base64,c2lnbmF0dXJl');

    app.unmount();
    host.remove();
  });

  it('prints the owner payment QR when no generated payment QR exists', () => {
    const host = document.createElement('div');
    const app = createApp(InvoicePrintout, {
      invoice: {
        invoiceNumber: 'INV-QR-001',
        rentAmount: 10000,
        waterAmount: 0,
        electricityAmount: 0,
        otherAmount: 0,
        totalAmount: 10000,
        currency: 'USD',
        dueDate: '2026-04-05'
      },
      owner: {
        paymentQrDataUrl: 'data:image/png;base64,cXI='
      }
    });
    app.mount(host);

    expect(
      host.querySelector('.invoice-printout__qr img').getAttribute('src')
    ).toBe('data:image/png;base64,cXI=');
    expect(host.querySelector('.invoice-printout__qr').textContent)
      .toContain('$100.00');

    app.unmount();
    host.remove();
  });
});
