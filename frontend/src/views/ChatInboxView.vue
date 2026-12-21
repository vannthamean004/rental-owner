<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import PageHeading from '../components/PageHeading.vue';
import {
  listChatConversations,
  listChatMessages,
  sendChatMessage
} from '../services/chat-api.js';

const conversations = ref([]);
const selectedTenantId = ref(null);
const messages = ref([]);
const draft = ref('');
const searchQuery = ref('');
const isLoading = ref(true);
const isLoadingMessages = ref(false);
const isSending = ref(false);
const showDetails = ref(true);
const errorMessage = ref('');
const successMessage = ref('');
const messageList = ref(null);
const filteredConversations = computed(() => {
  const query = searchQuery.value.trim().toLocaleLowerCase();
  if (!query) return conversations.value;
  return conversations.value.filter((conversation) =>
    [
      conversation.tenantName,
      conversation.phone,
      conversation.lastMessage
    ].some((value) => String(value || '').toLocaleLowerCase().includes(query))
  );
});
const selectedConversation = computed(() =>
  conversations.value.find(
    (conversation) => conversation.tenantId === selectedTenantId.value
  ) || null
);
const groupedMessages = computed(() =>
  messages.value.map((message, index) => {
    const previousMessage = messages.value[index - 1];
    const currentDay = dateKey(message.createdAt);
    return {
      ...message,
      dateLabel: !previousMessage ||
        dateKey(previousMessage.createdAt) !== currentDay
        ? formatDayLabel(message.createdAt)
        : ''
    };
  })
);
let refreshTimer = null;
let refreshInProgress = false;

function dateKey(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Phnom_Penh'
  }).format(date);
}

function formatDayLabel(value) {
  const key = dateKey(value);
  const today = dateKey(new Date());
  const yesterday = dateKey(Date.now() - 24 * 60 * 60 * 1000);
  if (key === today) return 'Today';
  if (key === yesterday) return 'Yesterday';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'Asia/Phnom_Penh'
  }).format(date);
}

function formatTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Phnom_Penh'
  }).format(date);
}

function formatConversationTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const nowKey = dateKey(new Date());
  if (dateKey(date) === nowKey) return formatTime(date);
  if (dateKey(date) === dateKey(Date.now() - 24 * 60 * 60 * 1000)) {
    return 'Yesterday';
  }
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'Asia/Phnom_Penh'
  }).format(date);
}

function formatDate(value) {
  if (!value) return 'Not set';
  const date = new Date(
    /^\d{4}-\d{2}-\d{2}$/.test(String(value))
      ? `${value}T00:00:00.000Z`
      : value
  );
  if (Number.isNaN(date.getTime())) return 'Not set';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'Asia/Phnom_Penh'
  }).format(date);
}

function formatAmountInCents(value) {
  if (value === null || value === undefined) return 'Not set';
  return `$${(Number(value) / 100).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
}

function leaseStatusLabel(status) {
  const labels = {
    active: 'Active',
    draft: 'Draft'
  };
  return labels[status] || 'No current lease';
}

function paymentStatus(conversation) {
  if (!conversation.leaseStatus) return 'Not available';
  if (conversation.overdueInvoiceCount > 0) return 'Past due';
  if (conversation.pendingInvoiceCount > 0) return 'Payment due';
  return 'Up to date';
}

function paymentStatusClass(conversation) {
  if (conversation.overdueInvoiceCount > 0) return 'is-overdue';
  if (conversation.pendingInvoiceCount > 0) return 'is-due';
  return 'is-current';
}

async function scrollToLatest() {
  await nextTick();
  if (messageList.value) {
    messageList.value.scrollTop = messageList.value.scrollHeight;
  }
}

async function loadMessages(tenantId, { quiet = false } = {}) {
  if (!tenantId) {
    messages.value = [];
    return;
  }
  if (!quiet) {
    isLoadingMessages.value = true;
  }
  try {
    messages.value = await listChatMessages(tenantId);
    const conversation = conversations.value.find(
      (item) => item.tenantId === tenantId
    );
    if (conversation) conversation.unreadCount = 0;
    await scrollToLatest();
  } catch (error) {
    if (!quiet) {
      errorMessage.value = error.message || 'Unable to load messages';
    }
  } finally {
    isLoadingMessages.value = false;
  }
}

async function refreshInbox({ quiet = false } = {}) {
  if (refreshInProgress) return;
  refreshInProgress = true;
  if (!quiet) {
    isLoading.value = true;
    errorMessage.value = '';
  }
  try {
    conversations.value = await listChatConversations();
    if (
      !conversations.value.some(
        (conversation) =>
          conversation.tenantId === selectedTenantId.value
      )
    ) {
      selectedTenantId.value =
        conversations.value[0]?.tenantId ?? null;
      messages.value = [];
    }
    if (selectedTenantId.value) {
      await loadMessages(selectedTenantId.value, { quiet });
    }
  } catch (error) {
    if (!quiet) {
      errorMessage.value =
        error.message || 'Unable to load chat conversations';
    }
  } finally {
    refreshInProgress = false;
    isLoading.value = false;
  }
}

async function selectConversation(conversation) {
  selectedTenantId.value = conversation.tenantId;
  errorMessage.value = '';
  successMessage.value = '';
  await loadMessages(conversation.tenantId);
}

async function sendReply() {
  const body = draft.value.trim();
  if (
    !selectedTenantId.value ||
    !body ||
    body.length > 4000 ||
    isSending.value
  ) {
    return;
  }

  isSending.value = true;
  errorMessage.value = '';
  successMessage.value = '';
  try {
    const message = await sendChatMessage(
      selectedTenantId.value,
      body
    );
    messages.value = [...messages.value, message];
    draft.value = '';
    if (message.telegramDeliveryStatus === 'failed') {
      errorMessage.value =
        'សារត្រូវបានរក្សាទុក ប៉ុន្តែ Telegram មិនអាចផ្ញើទៅអ្នកជួលបានទេ។ សូមពិនិត្យថាគាត់បានចាប់ផ្ដើម Bot រួចហើយឬនៅ។';
    } else {
      successMessage.value = 'សារបានផ្ញើទៅអ្នកជួលរួចរាល់។';
    }
    conversations.value = [
      {
        ...selectedConversation.value,
        lastMessage: message.body,
        lastSenderRole: 'owner',
        lastMessageAt: message.createdAt,
        unreadCount: 0
      },
      ...conversations.value.filter(
        (conversation) =>
          conversation.tenantId !== selectedTenantId.value
      )
    ];
    await scrollToLatest();
  } catch (error) {
    errorMessage.value = error.message || 'Unable to send message';
  } finally {
    isSending.value = false;
  }
}

onMounted(() => {
  void refreshInbox();
  refreshTimer = window.setInterval(
    () => void refreshInbox({ quiet: true }),
    5000
  );
});

onUnmounted(() => {
  if (refreshTimer) window.clearInterval(refreshTimer);
});
</script>

<template>
  <main class="container py-5">
    <PageHeading
      eyebrow="COMMUNICATION"
      title="Messages"
      description="Reply to tenants from one inbox. Messages are shared with Telegram and the tenant Mini App."
    />

    <p v-if="errorMessage" class="alert alert-danger" role="alert">
      {{ errorMessage }}
    </p>
    <p v-if="successMessage" class="alert alert-success" role="status">
      {{ successMessage }}
    </p>

    <p v-if="isLoading" class="text-secondary">Loading conversations...</p>
    <section
      v-else
      class="chat-inbox"
      :class="{
        'chat-inbox--without-details':
          !selectedConversation || !showDetails
      }"
    >
      <aside class="chat-inbox__sidebar" aria-label="Tenant conversations">
        <header class="chat-inbox__sidebar-header">
          <div>
            <h2>Conversations</h2>
            <span>{{ conversations.length }} linked tenants</span>
          </div>
          <button
            type="button"
            class="chat-inbox__icon-button"
            aria-label="Refresh conversations"
            title="Refresh conversations"
            @click="refreshInbox()"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20 7v5h-5M4 17v-5h5m-4-1a7 7 0 0 1 12-4l3 3M4 13l3 3a7 7 0 0 0 12-4" />
            </svg>
          </button>
        </header>

        <label class="chat-inbox__search">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="10.8" cy="10.8" r="6.8" />
            <path d="m16 16 4 4" />
          </svg>
          <input
            v-model="searchQuery"
            type="search"
            placeholder="Search conversations..."
            aria-label="Search conversations"
          >
        </label>

        <div class="chat-inbox__conversation-list">
          <p v-if="!conversations.length" class="chat-inbox__empty">
            No linked Telegram accounts yet. Link a tenant from the Tenants
            page to start chatting.
          </p>
          <p
            v-else-if="!filteredConversations.length"
            class="chat-inbox__empty"
          >
            No conversations match your search.
          </p>
          <button
            v-for="conversation in filteredConversations"
            :key="conversation.tenantId"
            type="button"
            class="chat-inbox__conversation"
            :class="{
              'chat-inbox__conversation--active':
                selectedTenantId === conversation.tenantId
            }"
            :aria-current="
              selectedTenantId === conversation.tenantId
                ? 'true'
                : undefined
            "
            @click="selectConversation(conversation)"
          >
            <span class="chat-inbox__avatar" aria-hidden="true">
              {{ conversation.tenantName.slice(0, 1) }}
            </span>
            <span class="chat-inbox__conversation-copy">
              <span class="chat-inbox__conversation-topline">
                <strong>{{ conversation.tenantName }}</strong>
                <time v-if="conversation.lastMessageAt">
                  {{ formatConversationTime(conversation.lastMessageAt) }}
                </time>
              </span>
              <small>
                <template v-if="conversation.lastSenderRole === 'owner'">
                  You:
                </template>
                {{ conversation.lastMessage || 'Start a conversation' }}
              </small>
            </span>
            <span
              v-if="conversation.unreadCount"
              class="chat-inbox__unread"
              :aria-label="`${conversation.unreadCount} unread messages`"
            >
              {{ conversation.unreadCount }}
            </span>
          </button>
        </div>
      </aside>

      <section
        v-if="selectedConversation"
        class="chat-inbox__thread"
        aria-label="Conversation"
      >
        <header class="chat-inbox__thread-header">
          <div class="chat-inbox__avatar" aria-hidden="true">
            {{ selectedConversation.tenantName.slice(0, 1) }}
          </div>
          <div class="chat-inbox__thread-identity">
            <h2>{{ selectedConversation.tenantName }}</h2>
            <a
              v-if="selectedConversation.phone"
              :href="`tel:${selectedConversation.phone}`"
            >
              {{ selectedConversation.phone }}
            </a>
            <span v-else>Telegram tenant</span>
            <small>
              <span class="chat-inbox__online-dot"></span>
              Connected with Telegram
              <span class="chat-inbox__telegram-mark" aria-label="Telegram">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m21.4 4.2-3.1 15c-.2 1.1-.8 1.4-1.6.9l-4.4-3.2-2.1 2c-.2.2-.4.4-.8.4l.3-4.5 8.2-7.4c.4-.4-.1-.5-.6-.2L7.2 13.6 2.8 12.2c-1-.3-1-1 .2-1.5L20 4.1c.8-.3 1.6.2 1.4.1Z" />
                </svg>
              </span>
            </small>
          </div>
          <div class="chat-inbox__thread-actions">
            <a
              v-if="selectedConversation.phone"
              class="chat-inbox__icon-button"
              :href="`tel:${selectedConversation.phone}`"
              aria-label="Call tenant"
              title="Call tenant"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M7 3H4.5A1.5 1.5 0 0 0 3 4.5C3 13.6 10.4 21 19.5 21a1.5 1.5 0 0 0 1.5-1.5V17l-5-2-2 2a14 14 0 0 1-6-6l2-2-2-6Z" />
              </svg>
            </a>
            <button
              type="button"
              class="chat-inbox__icon-button"
              :aria-label="showDetails ? 'Hide tenant details' : 'Show tenant details'"
              :title="showDetails ? 'Hide tenant details' : 'Show tenant details'"
              @click="showDetails = !showDetails"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="5" cy="12" r="1" />
                <circle cx="12" cy="12" r="1" />
                <circle cx="19" cy="12" r="1" />
              </svg>
            </button>
          </div>
        </header>

        <div
          ref="messageList"
          class="chat-inbox__messages"
          aria-live="polite"
          aria-label="Message history"
        >
          <p v-if="isLoadingMessages" class="chat-inbox__empty">
            Loading messages...
          </p>
          <p v-else-if="!messages.length" class="chat-inbox__empty">
            No messages yet. Send a message to this tenant.
          </p>
          <template v-for="message in groupedMessages" :key="message.id">
            <div v-if="message.dateLabel" class="chat-inbox__date-divider">
              <span>{{ message.dateLabel }}</span>
            </div>
            <article
              class="chat-inbox__message"
              :class="{
                'chat-inbox__message--owner':
                  message.senderRole === 'owner'
              }"
            >
              <span class="chat-inbox__message-sender">
                {{
                  message.senderRole === 'owner'
                    ? 'You'
                    : selectedConversation.tenantName
                }}
              </span>
              <p>{{ message.body }}</p>
              <div class="chat-inbox__message-footer">
                <time :datetime="message.createdAt">
                  {{ formatTime(message.createdAt) }}
                </time>
                <small
                  v-if="
                    message.senderRole === 'owner' &&
                    message.telegramDeliveryStatus === 'failed'
                  "
                  class="chat-inbox__delivery-failed"
                >
                  Telegram delivery failed
                </small>
              </div>
            </article>
          </template>
        </div>

        <form class="chat-inbox__composer" @submit.prevent="sendReply">
          <label class="visually-hidden" for="chat-reply">
            Reply to tenant
          </label>
          <textarea
            id="chat-reply"
            v-model="draft"
            rows="2"
            maxlength="4000"
            placeholder="Write a message..."
          ></textarea>
          <div class="chat-inbox__composer-footer">
            <small>{{ draft.length }}/4000 · Sends to Telegram</small>
            <button
              type="submit"
              class="chat-inbox__send-button"
              :disabled="isSending || !draft.trim() || draft.trim().length > 4000"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="m21 3-7.2 18-3.6-7.2L3 10.2 21 3Zm0 0L10.2 13.8" />
              </svg>
              {{ isSending ? 'Sending...' : 'Send reply' }}
            </button>
          </div>
        </form>
      </section>

      <section v-else class="chat-inbox__thread chat-inbox__thread--empty">
        <p>Select a linked tenant to view or start a conversation.</p>
      </section>

      <aside
        v-if="selectedConversation && showDetails"
        class="chat-inbox__details"
        aria-label="Tenant details"
      >
        <header class="chat-inbox__details-header">
          <h2>Tenant Details</h2>
        </header>
        <div class="chat-inbox__details-content">
          <div class="chat-inbox__tenant-profile">
            <span class="chat-inbox__avatar chat-inbox__avatar--large">
              {{ selectedConversation.tenantName.slice(0, 1) }}
            </span>
            <strong>{{ selectedConversation.tenantName }}</strong>
            <a
              v-if="selectedConversation.phone"
              :href="`tel:${selectedConversation.phone}`"
            >
              {{ selectedConversation.phone }}
            </a>
            <span class="chat-inbox__profile-telegram">
              <span class="chat-inbox__online-dot"></span>
              Telegram connected
            </span>
          </div>

          <div class="chat-inbox__detail-section">
            <h3>Property &amp; Unit</h3>
            <strong>
              {{
                selectedConversation.propertyName ||
                selectedConversation.buildingName ||
                'Not assigned'
              }}
            </strong>
            <span>
              {{
                selectedConversation.buildingName &&
                selectedConversation.propertyName
                  ? selectedConversation.buildingName + ', '
                  : ''
              }}Unit {{ selectedConversation.unitNumber || '—' }}
            </span>
          </div>

          <div class="chat-inbox__status-grid">
            <div>
              <span>Lease Status</span>
              <strong
                class="chat-inbox__status-pill"
                :class="selectedConversation.leaseStatus === 'active'
                  ? 'is-current'
                  : 'is-neutral'"
              >
                {{ leaseStatusLabel(selectedConversation.leaseStatus) }}
              </strong>
            </div>
            <div>
              <span>Payment Status</span>
              <strong
                class="chat-inbox__status-pill"
                :class="paymentStatusClass(selectedConversation)"
              >
                {{ paymentStatus(selectedConversation) }}
              </strong>
            </div>
          </div>

          <div v-if="selectedConversation.leaseStatus" class="chat-inbox__lease-facts">
            <div>
              <span>Lease period</span>
              <strong>
                {{ formatDate(selectedConversation.leaseStartDate) }} –
                {{
                  selectedConversation.leaseEndDate
                    ? formatDate(selectedConversation.leaseEndDate)
                    : 'Ongoing'
                }}
              </strong>
            </div>
            <div>
              <span>Monthly Rent</span>
              <strong>{{ formatAmountInCents(selectedConversation.monthlyRent) }} / month</strong>
            </div>
            <div>
              <span>Deposit</span>
              <strong>{{ formatAmountInCents(selectedConversation.depositAmount) }}</strong>
            </div>
          </div>

          <div class="chat-inbox__quick-actions">
            <h3>Recent activity / Quick actions</h3>
            <a href="/leases">View Lease</a>
            <a href="/maintenance">Create Ticket</a>
            <a href="/payments">Payment History</a>
          </div>
        </div>
      </aside>
    </section>
  </main>
</template>

<style scoped>
.chat-inbox {
  display: grid;
  min-height: 580px;
  grid-template-columns: minmax(250px, 0.85fr) minmax(0, 1.65fr);
  overflow: hidden;
  border: 1px solid #e7eaf2;
  border-radius: 20px;
  background: #fff;
  box-shadow: var(--workspace-shadow);
}

.chat-inbox__sidebar {
  min-width: 0;
  border-right: 1px solid #e7eaf2;
}

.chat-inbox__sidebar-header,
.chat-inbox__thread-header,
.chat-inbox__composer-footer,
.chat-inbox__message-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.8rem;
}

.chat-inbox__sidebar-header {
  min-height: 76px;
  padding: 1rem;
  border-bottom: 1px solid #edf0f5;
}

.chat-inbox__sidebar-header h2,
.chat-inbox__thread-header h2 {
  margin: 0;
  color: #23304a;
  font-size: 0.95rem;
  font-weight: 750;
}

.chat-inbox__sidebar-header span,
.chat-inbox__thread-header span {
  color: #8792a7;
  font-size: 0.7rem;
}

.chat-inbox__conversation {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 0.7rem;
  padding: 0.85rem 0.9rem;
  border: 0;
  border-bottom: 1px solid #f0f2f6;
  background: #fff;
  color: inherit;
  text-align: left;
}

.chat-inbox__conversation:hover,
.chat-inbox__conversation--active {
  background: #f4f6ff;
}

.chat-inbox__avatar {
  display: grid;
  width: 40px;
  height: 40px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 14px;
  background: #eceeff;
  color: #555bdd;
  font-weight: 800;
}

.chat-inbox__conversation-copy {
  display: grid;
  min-width: 0;
  flex: 1;
  gap: 0.22rem;
}

.chat-inbox__conversation-copy strong {
  color: #2b3650;
  font-size: 0.78rem;
}

.chat-inbox__conversation-copy small {
  overflow: hidden;
  color: #8994a8;
  font-size: 0.68rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.chat-inbox__unread {
  display: grid;
  min-width: 21px;
  height: 21px;
  place-items: center;
  padding: 0 0.35rem;
  border-radius: 999px;
  background: #5b5fe8;
  color: #fff;
  font-size: 0.65rem;
  font-weight: 750;
}

.chat-inbox__thread {
  display: flex;
  min-width: 0;
  flex-direction: column;
}

.chat-inbox__thread-header {
  min-height: 76px;
  justify-content: flex-start;
  padding: 1rem 1.2rem;
  border-bottom: 1px solid #edf0f5;
}

.chat-inbox__thread-header > div:last-child {
  display: grid;
  gap: 0.18rem;
}

.chat-inbox__messages {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  gap: 0.7rem;
  overflow-y: auto;
  padding: 1rem;
  background: #f8f9fc;
}

.chat-inbox__empty {
  margin: auto;
  padding: 1.5rem;
  color: #8994a8;
  font-size: 0.78rem;
  line-height: 1.5;
  text-align: center;
}

.chat-inbox__message {
  width: fit-content;
  max-width: min(78%, 560px);
  padding: 0.7rem 0.85rem 0.55rem;
  border: 1px solid #e6e9f0;
  border-radius: 14px 14px 14px 4px;
  background: #fff;
  overflow-wrap: anywhere;
}

.chat-inbox__message--owner {
  align-self: flex-end;
  border-color: #dce4ff;
  border-radius: 14px 14px 4px 14px;
  background: #eef1ff;
}

.chat-inbox__message-sender {
  color: #7a849a;
  font-size: 0.64rem;
  font-weight: 700;
}

.chat-inbox__message p {
  margin: 0.3rem 0 0;
  color: #2d3953;
  font-size: 0.78rem;
  line-height: 1.5;
  white-space: pre-wrap;
}

.chat-inbox__message-footer {
  justify-content: flex-end;
  margin-top: 0.35rem;
  color: #939daf;
  font-size: 0.59rem;
}

.chat-inbox__delivery-failed {
  color: #b64949;
}

.chat-inbox__composer {
  padding: 0.9rem 1rem;
  border-top: 1px solid #e7eaf2;
  background: #fff;
}

.chat-inbox__composer textarea {
  width: 100%;
  resize: vertical;
  padding: 0.7rem 0.8rem;
  border: 1px solid #dfe4ed;
  border-radius: 12px;
  outline: 0;
  color: #2d3953;
  font-size: 0.8rem;
}

.chat-inbox__composer textarea:focus {
  border-color: #8588f2;
  box-shadow: 0 0 0 3px rgba(91, 95, 232, 0.1);
}

.chat-inbox__composer-footer {
  margin-top: 0.6rem;
}

.chat-inbox__composer-footer small {
  color: #8792a7;
  font-size: 0.68rem;
}

.chat-inbox__thread--empty {
  display: grid;
  place-items: center;
}

@media (max-width: 760px) {
  .chat-inbox {
    min-height: 72vh;
    grid-template-columns: minmax(0, 1fr);
  }

  .chat-inbox__sidebar {
    max-height: 210px;
    overflow-y: auto;
    border-right: 0;
    border-bottom: 1px solid #e7eaf2;
  }

  .chat-inbox__sidebar-header {
    min-height: 62px;
    position: sticky;
    top: 0;
    z-index: 1;
    background: #fff;
  }

  .chat-inbox__conversation {
    padding: 0.65rem 0.8rem;
  }
}

.chat-inbox {
  height: min(68vh, 680px);
  min-height: 570px;
  grid-template-columns:
    minmax(225px, 0.9fr)
    minmax(0, 1.8fr)
    minmax(225px, 0.92fr);
  border-color: #e4e7ef;
  border-radius: 14px;
  box-shadow: 0 12px 32px rgba(34, 43, 74, 0.08);
}

.chat-inbox--without-details {
  grid-template-columns: minmax(230px, 0.78fr) minmax(0, 1.72fr);
}

.chat-inbox__sidebar {
  display: flex;
  min-height: 0;
  flex-direction: column;
  border-right-color: #e8ebf1;
}

.chat-inbox__sidebar-header {
  min-height: 64px;
  padding: 0.8rem 0.9rem;
}

.chat-inbox__sidebar-header > div,
.chat-inbox__conversation-topline,
.chat-inbox__thread-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.chat-inbox__sidebar-header h2,
.chat-inbox__thread-header h2,
.chat-inbox__details-header h2 {
  color: #20283a;
  font-size: 0.83rem;
  font-weight: 700;
}

.chat-inbox__sidebar-header span {
  display: block;
  margin-top: 0.2rem;
  color: #818a9a;
  font-size: 0.65rem;
}

.chat-inbox__icon-button {
  display: inline-grid;
  width: 35px;
  height: 35px;
  flex: 0 0 auto;
  place-items: center;
  border: 1px solid #e4e7ef;
  border-radius: 10px;
  background: #fff;
  color: #536078;
  text-decoration: none;
}

.chat-inbox__icon-button:hover {
  border-color: #c9c8fb;
  background: #f7f7ff;
  color: #6157d9;
}

.chat-inbox__icon-button svg,
.chat-inbox__send-button svg,
.chat-inbox__search svg,
.chat-inbox__telegram-mark svg {
  width: 17px;
  height: 17px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.7;
}

.chat-inbox__search {
  display: flex;
  min-height: 38px;
  align-items: center;
  gap: 0.55rem;
  margin: 0.7rem 0.8rem;
  padding: 0 0.65rem;
  border: 1px solid #e0e4eb;
  border-radius: 9px;
  color: #8791a1;
}

.chat-inbox__search:focus-within {
  border-color: #a6a2f1;
  box-shadow: 0 0 0 3px rgba(97, 87, 217, 0.08);
}

.chat-inbox__search svg {
  width: 15px;
  height: 15px;
  flex: 0 0 auto;
}

.chat-inbox__search input {
  width: 100%;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: #30394c;
  font-size: 0.68rem;
}

.chat-inbox__search input::placeholder {
  color: #929aaa;
}

.chat-inbox__conversation-list {
  min-height: 0;
  flex: 1;
  overflow-y: auto;
}

.chat-inbox__conversation {
  min-height: 61px;
  gap: 0.65rem;
  padding: 0.7rem 0.8rem;
  border-bottom-color: #edf0f4;
  text-align: left;
}

.chat-inbox__conversation:hover,
.chat-inbox__conversation--active {
  background: #f5f5ff;
}

.chat-inbox__avatar {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: #ededff;
  color: #6358d8;
  font-size: 0.82rem;
}

.chat-inbox__conversation:nth-of-type(even) .chat-inbox__avatar {
  background: #e3f7f5;
  color: #198e92;
}

.chat-inbox__conversation-copy {
  gap: 0.22rem;
}

.chat-inbox__conversation-topline {
  min-width: 0;
}

.chat-inbox__conversation-copy strong {
  overflow: hidden;
  color: #273044;
  font-size: 0.7rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.chat-inbox__conversation-topline time {
  flex: 0 0 auto;
  color: #7f8998;
  font-size: 0.57rem;
}

.chat-inbox__conversation-copy small {
  color: #778194;
  font-size: 0.62rem;
}

.chat-inbox__unread {
  min-width: 18px;
  height: 18px;
  background: #28a36a;
  font-size: 0.59rem;
}

.chat-inbox__thread {
  min-height: 0;
  border-right: 1px solid #e8ebf1;
}

.chat-inbox__thread-header {
  min-height: 77px;
  gap: 0.7rem;
  padding: 0.75rem 1rem;
  border-bottom-color: #e8ebf1;
}

.chat-inbox__thread-header > div:last-child {
  display: flex;
}

.chat-inbox__thread-identity {
  min-width: 0;
  flex: 1;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.14rem;
}

.chat-inbox__thread-header h2 {
  margin: 0;
  font-size: 0.8rem;
}

.chat-inbox__thread-identity > a,
.chat-inbox__thread-identity > span {
  color: #788294;
  font-size: 0.63rem;
  text-decoration: none;
}

.chat-inbox__thread-identity small {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  color: #798394;
  font-size: 0.59rem;
}

.chat-inbox__online-dot {
  width: 7px;
  height: 7px;
  flex: 0 0 auto;
  border-radius: 50%;
  background: #36ae78;
}

.chat-inbox__telegram-mark {
  display: inline-grid;
  width: 14px;
  height: 14px;
  place-items: center;
  border-radius: 50%;
  background: #36a9e3;
  color: #fff;
}

.chat-inbox__telegram-mark svg {
  width: 9px;
  height: 9px;
  fill: currentColor;
  stroke: none;
}

.chat-inbox__thread-actions {
  flex: 0 0 auto;
}

.chat-inbox__messages {
  gap: 0.6rem;
  padding: 0.85rem 1rem;
  background: #fff;
}

.chat-inbox__date-divider {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  margin: 0.25rem 0;
  color: #737d8e;
  font-size: 0.61rem;
}

.chat-inbox__date-divider::before,
.chat-inbox__date-divider::after {
  height: 1px;
  flex: 1;
  background: #e9ecf1;
  content: '';
}

.chat-inbox__message {
  max-width: min(78%, 490px);
  padding: 0.62rem 0.75rem 0.48rem;
  border-color: #edf0f4;
  border-radius: 12px 12px 12px 4px;
  box-shadow: 0 2px 6px rgba(34, 43, 74, 0.025);
}

.chat-inbox__message--owner {
  border-color: #e3e1ff;
  border-radius: 12px 12px 4px 12px;
  background: #efedff;
}

.chat-inbox__message-sender {
  color: #667187;
  font-size: 0.6rem;
}

.chat-inbox__message p {
  margin-top: 0.25rem;
  color: #30384a;
  font-size: 0.7rem;
}

.chat-inbox__message-footer {
  margin-top: 0.3rem;
  color: #8a93a1;
  font-size: 0.54rem;
}

.chat-inbox__delivery-failed {
  color: #b64949;
}

.chat-inbox__composer {
  padding: 0.7rem 0.9rem 0.8rem;
  border-top-color: #e8ebf1;
}

.chat-inbox__composer textarea {
  min-height: 58px;
  resize: vertical;
  padding: 0.65rem 0.7rem;
  border-color: #dfe3eb;
  border-radius: 9px;
  font-size: 0.68rem;
}

.chat-inbox__composer-footer {
  margin-top: 0.5rem;
}

.chat-inbox__composer-footer small {
  color: #7f8999;
  font-size: 0.57rem;
}

.chat-inbox__send-button {
  display: inline-flex;
  min-height: 34px;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  padding: 0.4rem 0.75rem;
  border: 0;
  border-radius: 9px;
  background: #675be3;
  color: #fff;
  font-size: 0.65rem;
  font-weight: 650;
}

.chat-inbox__send-button:hover:not(:disabled) {
  background: #574bd1;
}

.chat-inbox__send-button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.chat-inbox__send-button svg {
  width: 14px;
  height: 14px;
}

.chat-inbox__details {
  min-width: 0;
  background: #fff;
}

.chat-inbox__details-header {
  display: flex;
  min-height: 44px;
  align-items: center;
  padding: 0.75rem 0.85rem;
  border-bottom: 1px solid #e8ebf1;
}

.chat-inbox__details-header h2 {
  margin: 0;
}

.chat-inbox__details-content {
  display: grid;
  gap: 0.8rem;
  padding: 0.85rem;
}

.chat-inbox__tenant-profile {
  display: grid;
  justify-items: center;
  gap: 0.24rem;
  padding: 0.15rem 0 0.65rem;
  border-bottom: 1px solid #edf0f4;
}

.chat-inbox__avatar--large {
  width: 46px;
  height: 46px;
  margin-bottom: 0.2rem;
  font-size: 1rem;
}

.chat-inbox__tenant-profile strong {
  color: #273044;
  font-size: 0.74rem;
}

.chat-inbox__tenant-profile > a,
.chat-inbox__profile-telegram {
  color: #7d8798;
  font-size: 0.59rem;
  text-decoration: none;
}

.chat-inbox__profile-telegram {
  display: flex;
  align-items: center;
  gap: 0.3rem;
}

.chat-inbox__detail-section {
  display: grid;
  gap: 0.22rem;
}

.chat-inbox__detail-section h3,
.chat-inbox__quick-actions h3 {
  margin: 0 0 0.1rem;
  color: #697488;
  font-size: 0.61rem;
  font-weight: 600;
}

.chat-inbox__detail-section strong {
  color: #2a3345;
  font-size: 0.65rem;
  font-weight: 650;
}

.chat-inbox__detail-section > span {
  color: #596477;
  font-size: 0.62rem;
}

.chat-inbox__status-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.4rem;
}

.chat-inbox__status-grid > div {
  display: grid;
  align-content: start;
  gap: 0.25rem;
}

.chat-inbox__status-grid > div > span,
.chat-inbox__lease-facts > div > span {
  color: #7f8999;
  font-size: 0.57rem;
}

.chat-inbox__status-pill {
  width: fit-content;
  padding: 0.18rem 0.42rem;
  border-radius: 999px;
  font-size: 0.55rem;
  font-weight: 600;
}

.chat-inbox__status-pill.is-current {
  background: #dcf5e8;
  color: #267c52;
}

.chat-inbox__status-pill.is-due {
  background: #fff1ce;
  color: #9a6a0a;
}

.chat-inbox__status-pill.is-overdue {
  background: #fde4e2;
  color: #b34a44;
}

.chat-inbox__status-pill.is-neutral {
  background: #eef0f4;
  color: #606b7d;
}

.chat-inbox__lease-facts {
  display: grid;
  gap: 0.35rem;
}

.chat-inbox__lease-facts > div {
  display: grid;
  gap: 0.18rem;
  padding: 0.48rem 0.55rem;
  border-radius: 8px;
  background: #f7f8fa;
}

.chat-inbox__lease-facts > div > strong {
  color: #343d4e;
  font-size: 0.61rem;
  font-weight: 600;
}

.chat-inbox__quick-actions {
  display: grid;
  gap: 0.35rem;
}

.chat-inbox__quick-actions a {
  display: flex;
  min-height: 30px;
  align-items: center;
  justify-content: center;
  border: 1px solid #dfe3eb;
  border-radius: 7px;
  color: #394356;
  font-size: 0.58rem;
  text-decoration: none;
}

.chat-inbox__quick-actions a:hover {
  border-color: #c9c5f8;
  background: #f7f6ff;
  color: #5b50d2;
}

@media (max-width: 1100px) {
  .chat-inbox,
  .chat-inbox--without-details {
    height: auto;
    min-height: 660px;
    grid-template-columns: minmax(220px, 0.8fr) minmax(0, 1.5fr);
  }

  .chat-inbox__details {
    grid-column: 1 / -1;
    border-top: 1px solid #e8ebf1;
  }

  .chat-inbox__details-content {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .chat-inbox__tenant-profile {
    align-content: center;
    border-right: 1px solid #edf0f4;
    border-bottom: 0;
  }
}

@media (max-width: 760px) {
  .chat-inbox,
  .chat-inbox--without-details {
    min-height: 0;
    grid-template-columns: minmax(0, 1fr);
  }

  .chat-inbox__sidebar {
    max-height: 250px;
    border-bottom: 1px solid #e8ebf1;
  }

  .chat-inbox__conversation-list {
    max-height: 170px;
  }

  .chat-inbox__thread {
    min-height: 65vh;
    border-right: 0;
  }

  .chat-inbox__details-content {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .chat-inbox__tenant-profile {
    grid-column: 1 / -1;
    border-right: 0;
    border-bottom: 1px solid #edf0f4;
  }
}

@media (min-width: 1101px) {
  .chat-inbox {
    grid-template-rows: minmax(0, 1fr);
  }

  .chat-inbox__details {
    min-height: 0;
    overflow-y: auto;
  }
}
</style>
