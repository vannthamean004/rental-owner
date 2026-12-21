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
const isLoading = ref(true);
const isLoadingMessages = ref(false);
const isSending = ref(false);
const errorMessage = ref('');
const successMessage = ref('');
const messageList = ref(null);
const selectedConversation = computed(() =>
  conversations.value.find(
    (conversation) => conversation.tenantId === selectedTenantId.value
  ) || null
);
let refreshTimer = null;
let refreshInProgress = false;

function formatTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('km-KH', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Phnom_Penh'
  }).format(date);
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
    <section v-else class="chat-inbox">
      <aside class="chat-inbox__sidebar" aria-label="Tenant conversations">
        <header class="chat-inbox__sidebar-header">
          <div>
            <h2>Conversations</h2>
            <span>{{ conversations.length }} linked tenants</span>
          </div>
          <button
            type="button"
            class="btn btn-sm btn-outline-secondary"
            aria-label="Refresh conversations"
            @click="refreshInbox()"
          >
            Refresh
          </button>
        </header>
        <p v-if="!conversations.length" class="chat-inbox__empty">
          No linked Telegram accounts yet. Link a tenant from the Tenants page
          to start chatting.
        </p>
        <button
          v-for="conversation in conversations"
          :key="conversation.tenantId"
          type="button"
          class="chat-inbox__conversation"
          :class="{
            'chat-inbox__conversation--active':
              selectedTenantId === conversation.tenantId
          }"
          @click="selectConversation(conversation)"
        >
          <span class="chat-inbox__avatar" aria-hidden="true">
            {{ conversation.tenantName.slice(0, 1) }}
          </span>
          <span class="chat-inbox__conversation-copy">
            <strong>{{ conversation.tenantName }}</strong>
            <small>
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
          <div>
            <h2>{{ selectedConversation.tenantName }}</h2>
            <span>{{ selectedConversation.phone || 'Telegram tenant' }}</span>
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
          <p
            v-else-if="!messages.length"
            class="chat-inbox__empty"
          >
            No messages yet. Send a message to this tenant.
          </p>
          <article
            v-for="message in messages"
            :key="message.id"
            class="chat-inbox__message"
            :class="{
              'chat-inbox__message--owner':
                message.senderRole === 'owner'
            }"
          >
            <span class="chat-inbox__message-sender">
              {{ message.senderRole === 'owner' ? 'You' : selectedConversation.tenantName }}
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
        </div>

        <form class="chat-inbox__composer" @submit.prevent="sendReply">
          <label class="visually-hidden" for="chat-reply">
            Reply to tenant
          </label>
          <textarea
            id="chat-reply"
            v-model="draft"
            rows="3"
            maxlength="4000"
            placeholder="Write a message..."
          ></textarea>
          <div class="chat-inbox__composer-footer">
            <small>{{ draft.length }}/4000 · Sends to Telegram</small>
            <button
              type="submit"
              class="btn btn-primary"
              :disabled="isSending || !draft.trim() || draft.trim().length > 4000"
            >
              {{ isSending ? 'Sending...' : 'Send reply' }}
            </button>
          </div>
        </form>
      </section>

      <section v-else class="chat-inbox__thread chat-inbox__thread--empty">
        <p>Select a linked tenant to view or start a conversation.</p>
      </section>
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
</style>
