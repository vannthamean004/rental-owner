import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from 'vue';
import ChatInboxView from '../src/views/ChatInboxView.vue';
import * as chatApi from '../src/services/chat-api.js';

const conversations = [{
  tenantId: 7,
  tenantName: 'Thida',
  phone: '0887919333',
  propertyName: 'Rental Home',
  buildingName: 'Building B',
  unitNumber: '302',
  leaseStatus: 'active',
  leaseStartDate: '2026-01-01',
  leaseEndDate: '2027-12-31',
  monthlyRent: 45000,
  depositAmount: 90000,
  pendingInvoiceCount: 0,
  overdueInvoiceCount: 0,
  lastMessage: 'Hello',
  lastSenderRole: 'tenant',
  lastMessageAt: '2026-12-20T10:00:00Z',
  unreadCount: 1
}];

function mountView() {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const app = createApp(ChatInboxView);
  app.mount(host);
  return {
    host,
    unmount() {
      app.unmount();
      host.remove();
    }
  };
}

describe('Owner chat inbox', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows searchable conversations and tenant lease details', async () => {
    vi.spyOn(chatApi, 'listChatConversations')
      .mockResolvedValue([
        conversations[0],
        {
          ...conversations[0],
          tenantId: 8,
          tenantName: 'Sokha',
          phone: '012345678'
        }
      ]);
    vi.spyOn(chatApi, 'listChatMessages').mockResolvedValue([]);

    const { host, unmount } = mountView();
    await vi.waitFor(() => {
      expect(host.querySelectorAll('.chat-inbox__conversation'))
        .toHaveLength(2);
      expect(host.textContent).toContain('Building B, Unit 302');
      expect(host.textContent).toContain('$450.00 / month');
      expect(host.textContent).toContain('Up to date');
    });

    const search = host.querySelector('[aria-label="Search conversations"]');
    search.value = '012345678';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.waitFor(() => {
      expect(host.querySelectorAll('.chat-inbox__conversation'))
        .toHaveLength(1);
      expect(host.textContent).toContain('Sokha');
    });
    unmount();
  });

  it('loads a tenant thread and sends the owner reply', async () => {
    vi.spyOn(chatApi, 'listChatConversations')
      .mockResolvedValue(conversations);
    vi.spyOn(chatApi, 'listChatMessages')
      .mockResolvedValue([{
        id: 3,
        tenantId: 7,
        senderRole: 'tenant',
        body: 'Hello',
        telegramDeliveryStatus: 'not_applicable',
        createdAt: '2026-12-20T10:00:00Z'
      }]);
    const send = vi.spyOn(chatApi, 'sendChatMessage')
      .mockResolvedValue({
        id: 4,
        tenantId: 7,
        senderRole: 'owner',
        body: 'I will call you',
        telegramDeliveryStatus: 'sent',
        createdAt: '2026-12-20T10:01:00Z'
      });

    const { host, unmount } = mountView();
    await vi.waitFor(() => {
      expect(host.textContent).toContain('Thida');
      expect(host.textContent).toContain('Hello');
    });
    const input = host.querySelector('#chat-reply');
    input.value = 'I will call you';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.waitFor(() => {
      expect(host.querySelector('.chat-inbox__composer button').disabled)
        .toBe(false);
    });
    host.querySelector('.chat-inbox__composer button').click();

    await vi.waitFor(() => {
      expect(send).toHaveBeenCalledWith(7, 'I will call you');
      expect(host.textContent).toContain('I will call you');
    });
    unmount();
  });

  it('shows when a Telegram notification could not be delivered', async () => {
    vi.spyOn(chatApi, 'listChatConversations')
      .mockResolvedValue(conversations);
    vi.spyOn(chatApi, 'listChatMessages')
      .mockResolvedValue([]);
    vi.spyOn(chatApi, 'sendChatMessage')
      .mockResolvedValue({
        id: 5,
        tenantId: 7,
        senderRole: 'owner',
        body: 'Check the bot',
        telegramDeliveryStatus: 'failed',
        createdAt: '2026-12-20T10:02:00Z'
      });

    const { host, unmount } = mountView();
    await vi.waitFor(() => {
      expect(host.textContent).toContain('Thida');
      expect(host.querySelector('#chat-reply')).not.toBeNull();
    });
    const input = host.querySelector('#chat-reply');
    input.value = 'Check the bot';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.waitFor(() => {
      expect(host.querySelector('.chat-inbox__composer button').disabled)
        .toBe(false);
    });
    host.querySelector('.chat-inbox__composer button').click();

    await vi.waitFor(() => {
      expect(host.textContent).toContain('Telegram delivery failed');
      expect(host.textContent).toContain('សារត្រូវបានរក្សាទុក');
    });
    unmount();
  });
});
