import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from 'vue';
import TelegramTenantView from '../src/views/TelegramTenantView.vue';
import * as telegramMiniAppApi
  from '../src/services/telegram-mini-app-api.js';

const tenantData = {
  user: { displayName: 'សុខា' },
  lease: {
    unitNumber: 'A-101',
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    monthlyRent: 250000,
    depositAmount: 500000,
    status: 'active'
  },
  invoices: [{
    id: 8,
    invoiceNumber: 'INV-2026-08',
    rentAmount: 250000,
    waterAmount: 12000,
    electricityAmount: 18000,
    otherAmount: 0,
    totalAmount: 280000,
    currency: 'USD',
    status: 'pending',
    dueDate: '2026-12-20'
  }],
  payments: [],
  maintenanceRequests: []
};

let originalTelegram;
let originalTitle;

function mountTenantView() {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const app = createApp(TelegramTenantView);
  app.mount(host);
  return {
    host,
    unmount() {
      app.unmount();
      host.remove();
    }
  };
}

describe('Telegram tenant Mini App', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    if (originalTelegram === undefined) {
      delete window.Telegram;
    } else {
      window.Telegram = originalTelegram;
    }
    document.title = originalTitle;
  });

  it('renders structured tenant details and opens an invoice QR', async () => {
    originalTelegram = window.Telegram;
    originalTitle = document.title;
    window.Telegram = {
      WebApp: {
        initData: 'signed-init-data',
        ready: vi.fn(),
        expand: vi.fn(),
        setHeaderColor: vi.fn(),
        setBackgroundColor: vi.fn()
      }
    };
    vi.spyOn(telegramMiniAppApi, 'loadTelegramTenantData')
      .mockResolvedValue(tenantData);
    const createQr = vi.spyOn(
      telegramMiniAppApi,
      'createTelegramInvoiceQr'
    ).mockResolvedValue({
      invoice: tenantData.invoices[0],
      payment: {
        id: 12,
        status: 'pending',
        qrImage: 'data:image/png;base64,cXItZGF0YQ==',
        deeplink: null
      }
    });

    const { host, unmount } = mountTenantView();
    await vi.waitFor(() => {
      expect(host.textContent).toContain('សួស្តី, សុខា');
    });
    expect(host.textContent).toContain('A-101');
    expect(host.textContent).toContain('$2,500.00');

    host.querySelectorAll('.tenant-tabs button')[1].click();
    await vi.waitFor(() => {
      expect(host.textContent).toContain('INV-2026-08');
    });
    Array.from(host.querySelectorAll('button'))
      .find((button) => button.textContent.includes('បង់ឥឡូវ'))
      .click();
    await vi.waitFor(() => {
      expect(host.querySelector('[role="dialog"]')).not.toBeNull();
    });
    expect(createQr).toHaveBeenCalledWith('signed-init-data', 8);
    expect(host.querySelector('img[alt="ABA payment QR code"]')).not.toBeNull();
    unmount();
  });

  it('shows the owner-sent QR and amount on the invoice', async () => {
    originalTelegram = window.Telegram;
    originalTitle = document.title;
    window.Telegram = {
      WebApp: {
        initData: 'signed-init-data',
        ready: vi.fn(),
        expand: vi.fn(),
        setHeaderColor: vi.fn(),
        setBackgroundColor: vi.fn()
      }
    };
    vi.spyOn(telegramMiniAppApi, 'loadTelegramTenantData')
      .mockResolvedValue({
        ...tenantData,
        payments: [{
          id: 17,
          invoiceId: 8,
          amount: 280000,
          currency: 'USD',
          status: 'pending',
          qrImage: 'data:image/png;base64,cXItZGF0YQ==',
          qrExpiresAt: new Date(Date.now() + 60_000),
          deeplink: null
        }]
      });

    const { host, unmount } = mountTenantView();
    await vi.waitFor(() => {
      expect(host.textContent).toContain('សួស្តី, សុខា');
    });
    host.querySelectorAll('.tenant-tabs button')[1].click();

    await vi.waitFor(() => {
      expect(
        host.querySelector('img[alt="Payment QR sent by owner"]')
      ).not.toBeNull();
    });
    expect(host.textContent).toContain('QR បង់ប្រាក់ដែលម្ចាស់ផ្ទះបានផ្ញើ');
    expect(host.textContent).toContain('$2,800.00');
    unmount();
  });

  it('lets a linked tenant submit a maintenance request', async () => {
    originalTelegram = window.Telegram;
    originalTitle = document.title;
    window.Telegram = {
      WebApp: {
        initData: 'signed-init-data',
        ready: vi.fn(),
        expand: vi.fn()
      }
    };
    vi.spyOn(telegramMiniAppApi, 'loadTelegramTenantData')
      .mockResolvedValue(tenantData);
    const submit = vi.spyOn(
      telegramMiniAppApi,
      'submitTelegramMaintenanceRequest'
    ).mockResolvedValue({
      request: {
        id: 41,
        unitId: 5,
        description: 'ម៉ាស៊ីនត្រជាក់មិនដំណើរការ',
        status: 'open',
        createdAt: '2026-12-16'
      }
    });

    const { host, unmount } = mountTenantView();
    await vi.waitFor(() => {
      expect(host.textContent).toContain('សួស្តី, សុខា');
    });
    host.querySelectorAll('.tenant-tabs button')[3].click();
    await vi.waitFor(() => {
      expect(host.querySelector('#maintenance-description')).not.toBeNull();
    });
    const input = host.querySelector('#maintenance-description');
    input.value = 'ម៉ាស៊ីនត្រជាក់មិនដំណើរការ';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.waitFor(() => {
      expect(
        host.querySelector('.tenant-request-form button[type="submit"]').disabled
      ).toBe(false);
    });
    host.querySelector('.tenant-request-form button[type="submit"]').click();

    await vi.waitFor(() => {
      expect(host.textContent).toContain('បានផ្ញើសំណើជួសជុលរួចរាល់។');
    });
    expect(submit).toHaveBeenCalledWith(
      'signed-init-data',
      'ម៉ាស៊ីនត្រជាក់មិនដំណើរការ'
    );
    expect(host.textContent).toContain('ម៉ាស៊ីនត្រជាក់មិនដំណើរការ');
    unmount();
  });
});
