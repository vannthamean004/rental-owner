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
    dueDate: '2026-12-20',
    pdfToken: 'signed-pdf-token'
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

function clickShortcut(host, label) {
  const shortcut = [...host.querySelectorAll('.tenant-shortcut')]
    .find((button) => button.textContent.includes(label));
  if (!shortcut) {
    throw new Error(`Missing tenant shortcut: ${label}`);
  }
  shortcut.click();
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
    expect(host.textContent).toContain('Room A-101');
    expect(host.textContent).not.toContain('RENTAL OVERVIEW');
    expect(host.querySelector('.tenant-lease')).toBeNull();
    expect(host.querySelectorAll('.tenant-header__action svg')).toHaveLength(1);
    expect(host.querySelectorAll('.tenant-summary__actions svg')).toHaveLength(3);
    expect(host.querySelectorAll('.tenant-shortcut__icon svg')).toHaveLength(6);
    const balanceVisibility = host.querySelector('.tenant-summary__visibility');
    expect(host.querySelector('.tenant-summary__copy strong').textContent)
      .toContain('$2,800.00');
    balanceVisibility.click();
    await vi.waitFor(() => {
      expect(host.querySelector('.tenant-summary__copy strong').textContent)
        .toContain('••••••');
      expect(balanceVisibility.getAttribute('aria-label'))
        .toBe('បង្ហាញសមតុល្យ');
    });
    balanceVisibility.click();
    await vi.waitFor(() => {
      expect(host.querySelector('.tenant-summary__copy strong').textContent)
        .toContain('$2,800.00');
    });

    clickShortcut(host, 'ព័ត៌មានជួល');
    await vi.waitFor(() => {
      expect(host.querySelector('.tenant-lease--detail')).not.toBeNull();
    });
    expect(host.textContent).toContain('$2,500.00');
    host.querySelector('.tenant-page-header__back').click();
    await vi.waitFor(() => {
      expect(host.querySelector('.tenant-shortcut')).not.toBeNull();
    });

    clickShortcut(host, 'វិក្កយបត្រ');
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

  it('lets Telegram handle ABA app deep links directly', async () => {
    originalTelegram = window.Telegram;
    originalTitle = document.title;
    const openLink = vi.fn();
    window.Telegram = {
      WebApp: {
        initData: 'signed-init-data',
        ready: vi.fn(),
        expand: vi.fn(),
        setHeaderColor: vi.fn(),
        setBackgroundColor: vi.fn(),
        openLink
      }
    };
    vi.spyOn(telegramMiniAppApi, 'loadTelegramTenantData')
      .mockResolvedValue(tenantData);
    vi.spyOn(telegramMiniAppApi, 'createTelegramInvoiceQr')
      .mockResolvedValue({
        invoice: tenantData.invoices[0],
        payment: {
          id: 12,
          status: 'pending',
          qrImage: 'data:image/png;base64,cXItZGF0YQ==',
          deeplink: 'abamobilebank://payment'
        }
      });

    const { host, unmount } = mountTenantView();
    await vi.waitFor(() => {
      expect(host.textContent).toContain('សួស្តី, សុខា');
    });
    clickShortcut(host, 'វិក្កយបត្រ');
    await vi.waitFor(() => {
      expect(host.textContent).toContain('INV-2026-08');
    });
    Array.from(host.querySelectorAll('button'))
      .find((button) => button.textContent.includes('បង់ឥឡូវ'))
      .click();
    await vi.waitFor(() => {
      expect(host.querySelector('[role="dialog"]')).not.toBeNull();
    });

    const paymentLink = host.querySelector(
      '[role="dialog"] a.tenant-button'
    );
    const click = new MouseEvent('click', {
      bubbles: true,
      cancelable: true
    });
    paymentLink.dispatchEvent(click);

    expect(openLink).not.toHaveBeenCalled();
    expect(click.defaultPrevented).toBe(false);
    unmount();
  });

  it('links directly to the server-generated invoice PDF', async () => {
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

    const { host, unmount } = mountTenantView();
    await vi.waitFor(() => {
      expect(host.textContent).toContain('សួស្តី, សុខា');
    });
    clickShortcut(host, 'វិក្កយបត្រ');
    await vi.waitFor(() => {
      expect(host.querySelector('.tenant-invoice__download-button'))
        .not.toBeNull();
    });
    const downloadLink =
      host.querySelector('.tenant-invoice__download-button');
    expect(downloadLink.tagName).toBe('A');
    expect(host.textContent).toContain('លេខវិក្កយបត្រជួល');
    expect(host.textContent).toContain('ការបង់ប្រាក់៖ មិនទាន់បង់');
    expect(downloadLink.getAttribute('href')).toBe(
      '/api/telegram/mini-app/invoices/8/pdf?token=signed-pdf-token'
    );
    expect(downloadLink.target).toBe('_blank');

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
    clickShortcut(host, 'វិក្កយបត្រ');

    await vi.waitFor(() => {
      expect(
        host.querySelector('img[alt="QR បង់ប្រាក់ដែលម្ចាស់ផ្ទះផ្ញើ"]')
      ).not.toBeNull();
    });
    expect(host.textContent).toContain('QR បង់ប្រាក់ដែលម្ចាស់ផ្ទះបានផ្ញើ');
    expect(host.textContent).toContain('$2,800.00');
    unmount();
  });

  it('explains that a paid invoice QR can no longer be used', async () => {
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
        invoices: [{ ...tenantData.invoices[0], status: 'paid' }],
        payments: [{
          id: 17,
          invoiceId: 8,
          amount: 280000,
          currency: 'USD',
          status: 'paid',
          qrImage: 'data:image/png;base64,cXItZGF0YQ=='
        }]
      });

    const { host, unmount } = mountTenantView();
    await vi.waitFor(() => {
      expect(host.textContent).toContain('សួស្តី, សុខា');
    });
    clickShortcut(host, 'វិក្កយបត្រ');

    await vi.waitFor(() => {
      expect(host.textContent)
        .toContain('វិក្កយបត្រនេះបានបង់រួចហើយ');
    });
    expect(host.textContent)
      .toContain('QR នេះមិនអាចប្រើសម្រាប់បង់ម្ដងទៀតបានទេ');
    expect(
      host.querySelector('img[alt="QR បង់ប្រាក់ដែលម្ចាស់ផ្ទះផ្ញើ"]')
    ).toBeNull();
    expect(
      [...host.querySelectorAll('button')]
        .some((button) => button.textContent.includes('បង់ឥឡូវ'))
    ).toBe(false);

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
    clickShortcut(host, 'សំណើជួសជុល');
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

  it('renders refund and processing statuses in Khmer', async () => {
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
      .mockResolvedValue({
        ...tenantData,
        payments: [
          {
            id: 1,
            invoiceId: 8,
            amount: 258000,
            currency: 'USD',
            status: 'processing',
            receiptNumber: null,
            confirmedAt: null,
            createdAt: '2026-12-23'
          },
          {
            id: 2,
            invoiceId: 8,
            amount: 258000,
            currency: 'USD',
            status: 'refunded',
            receiptNumber: 'RCT-2026-002',
            confirmedAt: null,
            createdAt: '2026-12-23'
          }
        ]
      });

    const { host, unmount } = mountTenantView();
    await vi.waitFor(() => {
      expect(host.textContent).toContain('សួស្តី, សុខា');
    });
    clickShortcut(host, 'ប្រវត្តិបង់ប្រាក់');
    await vi.waitFor(() => {
      expect(host.textContent).toContain('កំពុងដំណើរការ');
      expect(host.textContent).toContain('បានសងប្រាក់ត្រឡប់');
    });
    unmount();
  });

  it('lets tenants exchange text messages with the owner', async () => {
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
    const loadMessages = vi.spyOn(
      telegramMiniAppApi,
      'loadTelegramChatMessages'
    ).mockResolvedValue({
      tenantId: 8,
      messages: []
    });
    const sendMessage = vi.spyOn(
      telegramMiniAppApi,
      'sendTelegramChatMessage'
    ).mockResolvedValue({
      tenantId: 8,
      message: {
        id: 21,
        tenantId: 8,
        senderRole: 'tenant',
        channel: 'mini_app',
        body: 'Please call me',
        createdAt: '2026-12-20T10:00:00Z'
      }
    });

    const { host, unmount } = mountTenantView();
    await vi.waitFor(() => {
      expect(host.textContent).toContain('សួស្តី, សុខា');
    });
    clickShortcut(host, 'ជជែក');
    await vi.waitFor(() => {
      expect(host.querySelector('#tenant-chat-body')).not.toBeNull();
    });
    const input = host.querySelector('#tenant-chat-body');
    input.value = 'Please call me';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.waitFor(() => {
      expect(host.querySelector('.tenant-chat__composer button').disabled)
        .toBe(false);
    });
    host.querySelector('.tenant-chat__composer button').click();

    await vi.waitFor(() => {
      expect(host.textContent).toContain('Please call me');
      expect(host.textContent).toContain('បានផ្ញើសារទៅម្ចាស់ផ្ទះរួចរាល់។');
    });
    expect(loadMessages).toHaveBeenCalledWith('signed-init-data');
    expect(sendMessage).toHaveBeenCalledWith(
      'signed-init-data',
      'Please call me'
    );
    unmount();
  });
});
