<script setup>
import {
  computed,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  watch
} from 'vue';
import {
  createTelegramInvoiceQr,
  confirmTelegramDemoPayment,
  loadTelegramChatMessages,
  loadTelegramTenantData,
  sendTelegramChatMessage,
  submitTelegramMaintenanceRequest
} from '../services/telegram-mini-app-api.js';

const activeTab = ref('home');
const tenantData = ref(null);
const isLoading = ref(true);
const isBalanceVisible = ref(true);
const printingInvoiceId = ref(null);
const isSubmittingRequest = ref(false);
const payingInvoiceId = ref(null);
const confirmingDemoPayment = ref(false);
const requestDescription = ref('');
const qrPayment = ref(null);
const chatMessages = ref([]);
const chatBody = ref('');
const isLoadingChat = ref(false);
const isSendingChat = ref(false);
const chatError = ref('');
const chatSuccess = ref('');
const errorMessage = ref('');
const successMessage = ref('');
const webApp = window.Telegram?.WebApp || null;
const initData = webApp?.initData || '';
let chatRefreshTimer = null;
let chatRequestPending = false;

const displayName = computed(() =>
  tenantData.value?.user?.displayName || 'អ្នកជួល'
);
const unpaidInvoices = computed(() =>
  (tenantData.value?.invoices || []).filter((invoice) =>
    ['pending', 'overdue'].includes(invoice.status)
  )
);
const totalDue = computed(() =>
  unpaidInvoices.value.reduce((sum, invoice) => {
    if (invoice.currency !== 'USD' && invoice.currency !== 'KHR') {
      return sum;
    }
    return sum + invoice.totalAmount;
  }, 0)
);
const totalDueCurrency = computed(() => {
  const currencies = new Set(
    unpaidInvoices.value
      .map((invoice) => invoice.currency)
      .filter((currency) => currency === 'USD' || currency === 'KHR')
  );
  return currencies.size === 1 ? [...currencies][0] : null;
});
const nextDueInvoice = computed(() =>
  [...unpaidInvoices.value].sort((first, second) =>
    String(first.dueDate || '').localeCompare(String(second.dueDate || ''))
  )[0] || null
);
const pageTitle = computed(() => ({
  lease: 'ព័ត៌មានការជួល',
  invoices: 'វិក្កយបត្រ',
  payments: 'ប្រវត្តិបង់ប្រាក់',
  chat: 'ជជែកជាមួយម្ចាស់ផ្ទះ',
  repairs: 'សំណើជួសជុល'
}[activeTab.value] || 'ព័ត៌មានអ្នកជួល'));

function formatAmount(amount, currency) {
  if (currency === 'USD') {
    return `\$${(Number(amount) / 100).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    })}`;
  }
  if (currency === 'KHR') {
    return `${Number(amount).toLocaleString('en-US')} ៛`;
  }
  return 'រង់ចាំកំណត់រូបិយប័ណ្ណ';
}

function formatDate(value) {
  if (!value) return 'មិនទាន់កំណត់';
  const date = new Date(
    /^\d{4}-\d{2}-\d{2}$/.test(String(value))
      ? `${value}T00:00:00.000Z`
      : value
  );
  if (Number.isNaN(date.getTime())) return String(value);
  const dateParts = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    timeZone: /^\d{4}-\d{2}-\d{2}$/.test(String(value))
      ? 'UTC'
      : 'Asia/Phnom_Penh'
  }).formatToParts(date);
  const parts = Object.fromEntries(
    dateParts.map((part) => [part.type, part.value])
  );
  const months = [
    'មករា', 'កុម្ភៈ', 'មីនា', 'មេសា', 'ឧសភា', 'មិថុនា',
    'កក្កដា', 'សីហា', 'កញ្ញា', 'តុលា', 'វិច្ឆិកា', 'ធ្នូ'
  ];
  return `${parts.day} ${months[Number(parts.month) - 1]} ${parts.year}`;
}

function activeQrForInvoice(invoiceId) {
  return (tenantData.value?.payments || []).find((payment) =>
    payment.invoiceId === invoiceId &&
    payment.status === 'pending' &&
    payment.qrImage &&
    (!payment.qrExpiresAt ||
      new Date(payment.qrExpiresAt).getTime() > Date.now())
  ) || null;
}

function statusLabel(status) {
  const labels = {
    active: 'សកម្ម',
    draft: 'ព្រាង',
    pending: 'មិនទាន់បង់',
    overdue: 'ហួសកាលកំណត់',
    paid: 'បានបង់រួច',
    processing: 'កំពុងដំណើរការ',
    refunded: 'បានសងប្រាក់ត្រឡប់',
    failed: 'បរាជ័យ',
    open: 'កំពុងរង់ចាំ',
    assigned: 'បានចាត់តាំង',
    in_progress: 'កំពុងដោះស្រាយ',
    resolved: 'បានដោះស្រាយ',
    cancelled: 'បានបោះបង់',
    closed: 'បានបិទ'
  };
  return Object.prototype.hasOwnProperty.call(labels, status)
    ? labels[status]
    : status || 'មិនស្គាល់';
}

async function loadData() {
  if (!initData) {
    isLoading.value = false;
    return;
  }
  isLoading.value = true;
  errorMessage.value = '';
  try {
    tenantData.value = await loadTelegramTenantData(initData);
  } catch (error) {
    errorMessage.value = error.message || 'មិនអាចផ្ទុកព័ត៌មានបានទេ។';
  } finally {
    isLoading.value = false;
  }
}

function formatChatTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('km-KH', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Phnom_Penh'
  }).format(date);
}

async function loadChat({ quiet = false } = {}) {
  if (!initData || chatRequestPending) return;
  chatRequestPending = true;
  if (!quiet) {
    isLoadingChat.value = true;
    chatError.value = '';
  }
  try {
    const result = await loadTelegramChatMessages(initData);
    chatMessages.value = result.messages;
  } catch (error) {
    if (!quiet) {
      chatError.value =
        error.message || 'មិនអាចផ្ទុកសារបានទេ។';
    }
  } finally {
    chatRequestPending = false;
    isLoadingChat.value = false;
  }
}

async function sendChat() {
  const body = chatBody.value.trim();
  if (!body || body.length > 4000 || isSendingChat.value) return;
  isSendingChat.value = true;
  chatError.value = '';
  chatSuccess.value = '';
  try {
    const result = await sendTelegramChatMessage(initData, body);
    chatMessages.value = [
      ...chatMessages.value,
      result.message
    ];
    chatBody.value = '';
    chatSuccess.value = 'បានផ្ញើសារទៅម្ចាស់ផ្ទះរួចរាល់។';
    webApp?.HapticFeedback?.notificationOccurred?.('success');
  } catch (error) {
    chatError.value = error.message || 'មិនអាចផ្ញើសារបានទេ។';
    webApp?.HapticFeedback?.notificationOccurred?.('error');
  } finally {
    isSendingChat.value = false;
  }
}

async function payInvoice(invoice) {
  payingInvoiceId.value = invoice.id;
  errorMessage.value = '';
  successMessage.value = '';
  qrPayment.value = null;
  try {
    qrPayment.value = await createTelegramInvoiceQr(initData, invoice.id);
    webApp?.HapticFeedback?.notificationOccurred?.('success');
  } catch (error) {
    errorMessage.value = error.message || 'មិនអាចបង្កើត QR បានទេ។';
    webApp?.HapticFeedback?.notificationOccurred?.('error');
  } finally {
    payingInvoiceId.value = null;
  }
}

function startQuickPayment() {
  const invoice = unpaidInvoices.value[0];
  if (!invoice) {
    errorMessage.value = 'មិនមានវិក្កយបត្រដែលត្រូវបង់នៅពេលនេះទេ។';
    return;
  }
  void payInvoice(invoice);
}

async function printInvoice(invoice) {
  printingInvoiceId.value = invoice.id;
  await nextTick();
  try {
    window.print();
  } catch (error) {
    errorMessage.value = error.message || 'មិនអាចបើកការបោះពុម្ពបានទេ។';
  } finally {
    printingInvoiceId.value = null;
  }
}

async function confirmDemoPayment() {
  if (!qrPayment.value?.invoice?.id || confirmingDemoPayment.value) return;
  confirmingDemoPayment.value = true;
  errorMessage.value = '';
  successMessage.value = '';
  try {
    await confirmTelegramDemoPayment(
      initData,
      qrPayment.value.invoice.id
    );
    const refreshed = await loadTelegramTenantData(initData);
    tenantData.value = refreshed;
    qrPayment.value = null;
    successMessage.value =
      'បញ្ជាក់ការបង់សាកល្បងរួចរាល់។ Dashboard ម្ចាស់ផ្ទះនឹងបង្ហាញថាបានបង់។';
    webApp?.HapticFeedback?.notificationOccurred?.('success');
  } catch (error) {
    errorMessage.value =
      error.message || 'មិនអាចបញ្ជាក់ការបង់សាកល្បងបានទេ។';
    webApp?.HapticFeedback?.notificationOccurred?.('error');
  } finally {
    confirmingDemoPayment.value = false;
  }
}

async function submitMaintenanceRequest() {
  const description = requestDescription.value.trim();
  if (description.length < 3) {
    errorMessage.value = 'សូមពិពណ៌នាបញ្ហាយ៉ាងតិច 3 តួអក្សរ។';
    return;
  }

  isSubmittingRequest.value = true;
  errorMessage.value = '';
  successMessage.value = '';
  try {
    const result = await submitTelegramMaintenanceRequest(
      initData,
      description
    );
    tenantData.value = {
      ...tenantData.value,
      maintenanceRequests: [
        result.request,
        ...(tenantData.value?.maintenanceRequests || [])
      ]
    };
    requestDescription.value = '';
    successMessage.value = 'បានផ្ញើសំណើជួសជុលរួចរាល់។';
    activeTab.value = 'repairs';
  } catch (error) {
    errorMessage.value = error.message || 'មិនអាចផ្ញើសំណើបានទេ។';
  } finally {
    isSubmittingRequest.value = false;
  }
}

function openPaymentLink(event, url) {
  if (
    /^https?:\/\//i.test(url) &&
    typeof webApp?.openLink === 'function'
  ) {
    event.preventDefault();
    webApp.openLink(url);
  }
}

onMounted(() => {
  document.title = 'អង្គភាពគ្រប់គ្រងការជួល | អ្នកជួល';
  webApp?.ready?.();
  webApp?.expand?.();
  webApp?.setHeaderColor?.('#081b2c');
  webApp?.setBackgroundColor?.('#081b2c');
  void loadData();
});

watch(activeTab, (tab) => {
  if (chatRefreshTimer) {
    window.clearInterval(chatRefreshTimer);
    chatRefreshTimer = null;
  }
  if (tab === 'chat') {
    void loadChat();
    chatRefreshTimer = window.setInterval(
      () => void loadChat({ quiet: true }),
      5000
    );
  }
});

onUnmounted(() => {
  if (chatRefreshTimer) {
    window.clearInterval(chatRefreshTimer);
  }
});
</script>

<template>
  <main
    class="tenant-app"
    :class="{ 'is-printing-invoice': printingInvoiceId !== null }"
  >
    <div v-if="isLoading" class="tenant-loading" role="status">
      <span class="tenant-spinner" aria-hidden="true"></span>
      <span>កំពុងផ្ទុកព័ត៌មាន...</span>
    </div>

    <section v-else-if="!initData" class="tenant-gate">
      <div class="tenant-gate__icon" aria-hidden="true">🏠</div>
      <p class="tenant-eyebrow">RENTAL OWNER</p>
      <h1>បើក Mini App តាម Telegram</h1>
      <p>សូមចូល bot ផ្ញើ /start ហើយចុចប៊ូតុង Mini App នៅក្រោមសារ ដើម្បីមើលព័ត៌មានជួលរបស់អ្នក។</p>
    </section>

    <template v-else>
      <header v-if="activeTab === 'home'" class="tenant-header">
        <div class="tenant-profile">
          <span class="tenant-avatar" aria-hidden="true">
            {{ displayName.slice(0, 1) }}
          </span>
          <div class="tenant-profile__copy">
            <p class="tenant-eyebrow">ផ្ទាំងព័ត៌មានអ្នកជួល</p>
            <h1>សួស្តី, {{ displayName }}</h1>
            <span class="tenant-profile__unit">
              Unit {{ tenantData?.lease?.unitNumber || '—' }}
              <i
                v-if="tenantData?.lease?.status === 'active'"
                class="tenant-online-dot"
                aria-hidden="true"
              ></i>
              {{ tenantData?.lease?.status === 'active' ? 'សកម្ម' : 'អ្នកជួល' }}
            </span>
          </div>
          <button
            type="button"
            class="tenant-header__action"
            aria-label="បើកជជែក"
            @click="activeTab = 'chat'"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" />
              <path d="m22 7-10 7L2 7" />
            </svg>
          </button>
        </div>
      </header>
      <header v-else class="tenant-page-header">
        <button
          type="button"
          class="tenant-page-header__back"
          aria-label="ត្រឡប់ទៅទំព័រដើម"
          @click="activeTab = 'home'"
        >
          ‹
        </button>
        <h1>{{ pageTitle }}</h1>
        <button
          type="button"
          class="tenant-page-header__refresh"
          aria-label="ធ្វើបច្ចុប្បន្នភាព"
          :disabled="isLoading"
          @click="loadData"
        >
          ↻
        </button>
      </header>

      <div class="tenant-content">
        <p v-if="errorMessage" class="tenant-alert tenant-alert--error" role="alert">
          <span aria-hidden="true">!</span>
          {{ errorMessage }}
        </p>
        <p v-if="successMessage" class="tenant-alert tenant-alert--success" role="status">
          <span aria-hidden="true">✓</span>
          {{ successMessage }}
        </p>

        <section v-if="activeTab === 'home'" class="tenant-section">
          <div class="tenant-summary">
            <div class="tenant-summary__top">
              <div class="tenant-summary__copy">
                <div class="tenant-summary__label">
                  <span>សមតុល្យត្រូវបង់</span>
                  <button
                    type="button"
                    class="tenant-summary__visibility"
                    :aria-label="isBalanceVisible ? 'លាក់សមតុល្យ' : 'បង្ហាញសមតុល្យ'"
                    :aria-pressed="!isBalanceVisible"
                    @click="isBalanceVisible = !isBalanceVisible"
                  >
                    <svg
                      v-if="isBalanceVisible"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="1.8"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                    <svg
                      v-else
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="1.8"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      aria-hidden="true"
                    >
                      <path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8" />
                      <path d="M9.9 5.2A10.7 10.7 0 0 1 12 5c6.4 0 10 7 10 7a15.7 15.7 0 0 1-3.2 4.1M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7a10 10 0 0 0 4-.8" />
                    </svg>
                  </button>
                </div>
                <strong>
                  {{ isBalanceVisible
                    ? totalDueCurrency
                    ? formatAmount(totalDue, totalDueCurrency)
                    : unpaidInvoices.length
                      ? 'ច្រើនរូបិយប័ណ្ណ'
                      : formatAmount(0, 'USD')
                    : '••••••' }}
                </strong>
              </div>
              <span class="tenant-summary__unit">
                Unit {{ tenantData?.lease?.unitNumber || '—' }}
              </span>
            </div>
            <div class="tenant-summary__actions">
              <button type="button" @click="activeTab = 'invoices'">
                <span aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <path d="M14 2v6h6M8 13h8M8 17h8" />
                  </svg>
                </span> វិក្កយបត្រ
              </button>
              <button type="button" @click="startQuickPayment">
                <span aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3z" />
                    <path d="M14 14h3v3h-3zM20 14v2M14 20h2M19 19h2v2h-2zM20 17v1" />
                  </svg>
                </span> បង់ប្រាក់
              </button>
              <button type="button" @click="activeTab = 'payments'">
                <span aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M3 12a9 9 0 1 0 2.6-6.4L3 8" />
                    <path d="M3 3v5h5M12 7v5l3 2" />
                  </svg>
                </span> ប្រវត្តិ
              </button>
            </div>
          </div>

          <div class="tenant-section-heading">
            <div>
              <p class="tenant-eyebrow">RENTAL OVERVIEW</p>
              <h2>ព័ត៌មានការជួល</h2>
            </div>
            <span class="tenant-section-heading__date">{{ formatDate(new Date()) }}</span>
          </div>

          <article v-if="tenantData?.lease" class="tenant-card tenant-lease">
            <div class="tenant-card__topline">
              <span class="tenant-card__icon tenant-card__icon--blue" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="m3 10 9-7 9 7" />
                  <path d="M5 9v11h14V9M9 20v-6h6v6" />
                </svg>
              </span>
              <span class="tenant-status tenant-status--active">
                {{ statusLabel(tenantData.lease.status) }}
              </span>
            </div>
            <p class="tenant-card__caption">បន្ទប់របស់អ្នក</p>
            <h3>{{ tenantData.lease.unitNumber }}</h3>
            <div class="tenant-lease__details">
              <div>
                <span>ថ្លៃជួលប្រចាំខែ</span>
                <strong>{{ formatAmount(tenantData.lease.monthlyRent, 'USD') }}</strong>
              </div>
              <div>
                <span>ប្រាក់កក់</span>
                <strong>{{ formatAmount(tenantData.lease.depositAmount, 'USD') }}</strong>
              </div>
              <div>
                <span>ចាប់ពី</span>
                <strong>{{ formatDate(tenantData.lease.startDate) }}</strong>
              </div>
              <div>
                <span>ដល់</span>
                <strong>
                  {{ tenantData.lease.endDate
                    ? formatDate(tenantData.lease.endDate)
                    : 'មិនកំណត់ — កំពុងជួល' }}
                </strong>
              </div>
            </div>
          </article>
          <article v-else class="tenant-card tenant-empty">
            <span class="tenant-empty__icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path d="m3 10 9-7 9 7" />
                <path d="M5 9v11h14V9M9 20v-6h6v6" />
              </svg>
            </span>
            <div>
              <h3>មិនទាន់មានកិច្ចសន្យាជួល</h3>
              <p>សូមទាក់ទងម្ចាស់ផ្ទះដើម្បីពិនិត្យព័ត៌មានកិច្ចសន្យា។</p>
            </div>
          </article>

          <div class="tenant-section-heading tenant-section-heading--compact">
            <div>
              <p class="tenant-eyebrow">QUICK ACCESS</p>
              <h2>សេវាកម្ម</h2>
            </div>
          </div>
          <div class="tenant-shortcuts">
            <button
              type="button"
              class="tenant-shortcut"
              @click="activeTab = 'lease'"
            >
              <span class="tenant-shortcut__icon tenant-shortcut__icon--blue" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="m3 10 9-7 9 7" />
                  <path d="M5 9v11h14V9M9 20v-6h6v6" />
                </svg>
              </span>
              <strong>ព័ត៌មានជួល</strong>
            </button>
            <button
              type="button"
              class="tenant-shortcut"
              @click="activeTab = 'invoices'"
            >
              <span class="tenant-shortcut__icon tenant-shortcut__icon--amber" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <path d="M14 2v6h6M8 13h8M8 17h8" />
                </svg>
              </span>
              <strong>វិក្កយបត្រ</strong>
            </button>
            <button
              type="button"
              class="tenant-shortcut"
              @click="startQuickPayment"
            >
              <span class="tenant-shortcut__icon tenant-shortcut__icon--red" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3z" />
                  <path d="M14 14h3v3h-3zM20 14v2M14 20h2M19 19h2v2h-2zM20 17v1" />
                </svg>
              </span>
              <strong>បង់ KHQR</strong>
            </button>
            <button
              type="button"
              class="tenant-shortcut"
              @click="activeTab = 'chat'"
            >
              <span class="tenant-shortcut__icon tenant-shortcut__icon--cyan" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 8.7 4a8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z" />
                  <path d="M8 10h8M8 14h5" />
                </svg>
              </span>
              <strong>ជជែក</strong>
            </button>
            <button
              type="button"
              class="tenant-shortcut"
              @click="activeTab = 'repairs'"
            >
              <span class="tenant-shortcut__icon tenant-shortcut__icon--green" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M14.2 6.8a4.5 4.5 0 0 0-5.8-5.3l2.4 2.4-2.9 2.9-2.4-2.4a4.5 4.5 0 0 0 5.3 5.8l6.6 6.6a2 2 0 0 0 2.8-2.8z" />
                </svg>
              </span>
              <strong>សំណើជួសជុល</strong>
            </button>
            <button
              type="button"
              class="tenant-shortcut"
              @click="activeTab = 'payments'"
            >
              <span class="tenant-shortcut__icon tenant-shortcut__icon--purple" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M3 12a9 9 0 1 0 2.6-6.4L3 8" />
                  <path d="M3 3v5h5M12 7v5l3 2" />
                </svg>
              </span>
              <strong>ប្រវត្តិបង់ប្រាក់</strong>
            </button>
          </div>

          <div class="tenant-section-heading tenant-section-heading--compact">
            <div>
              <p class="tenant-eyebrow">UPDATES</p>
              <h2>ការជូនដំណឹង</h2>
            </div>
          </div>
          <article class="tenant-card tenant-announcement">
            <span class="tenant-announcement__icon" aria-hidden="true">⌁</span>
            <div>
              <strong>
                {{ nextDueInvoice ? 'សូមបង់វិក្កយបត្រតាមកាលកំណត់' : 'មិនមានការបង់ប្រាក់ជំពាក់' }}
              </strong>
              <p v-if="nextDueInvoice">
                {{ nextDueInvoice.invoiceNumber }} ·
                {{ formatAmount(nextDueInvoice.totalAmount, nextDueInvoice.currency) }}
                · {{ formatDate(nextDueInvoice.dueDate) }}
              </p>
              <p v-else>ស្ថានភាពវិក្កយបត្ររបស់អ្នកទាន់សម័យ។</p>
            </div>
          </article>
        </section>

        <section v-else-if="activeTab === 'lease'" class="tenant-section">
          <article v-if="tenantData?.lease" class="tenant-card tenant-lease tenant-lease--detail">
            <div class="tenant-card__topline">
              <span class="tenant-card__icon tenant-card__icon--blue" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="m3 10 9-7 9 7" />
                  <path d="M5 9v11h14V9M9 20v-6h6v6" />
                </svg>
              </span>
              <span class="tenant-status tenant-status--active">
                {{ statusLabel(tenantData.lease.status) }}
              </span>
            </div>
            <p class="tenant-card__caption">UNIT</p>
            <h2>{{ tenantData.lease.unitNumber }}</h2>
            <div class="tenant-lease__details">
              <div>
                <span>ថ្លៃជួលប្រចាំខែ</span>
                <strong>{{ formatAmount(tenantData.lease.monthlyRent, 'USD') }}</strong>
              </div>
              <div>
                <span>ប្រាក់កក់</span>
                <strong>{{ formatAmount(tenantData.lease.depositAmount, 'USD') }}</strong>
              </div>
              <div>
                <span>ចាប់ពី</span>
                <strong>{{ formatDate(tenantData.lease.startDate) }}</strong>
              </div>
              <div>
                <span>ដល់</span>
                <strong>
                  {{ tenantData.lease.endDate
                    ? formatDate(tenantData.lease.endDate)
                    : 'មិនកំណត់ — កំពុងជួល' }}
                </strong>
              </div>
            </div>
          </article>
          <article v-else class="tenant-card tenant-empty">
            <span class="tenant-empty__icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path d="m3 10 9-7 9 7" />
                <path d="M5 9v11h14V9M9 20v-6h6v6" />
              </svg>
            </span>
            <div>
              <h3>មិនទាន់មានកិច្ចសន្យាជួល</h3>
              <p>សូមទាក់ទងម្ចាស់ផ្ទះដើម្បីពិនិត្យព័ត៌មានកិច្ចសន្យា។</p>
            </div>
          </article>
        </section>

        <section v-else-if="activeTab === 'invoices'" class="tenant-section">
          <div class="tenant-section-heading">
            <div>
              <p class="tenant-eyebrow">INVOICE DETAILS</p>
              <span class="tenant-section-note">ព័ត៌មានចំនួនទឹកប្រាក់ និងកាលកំណត់</span>
            </div>
            <span class="tenant-count">{{ tenantData?.invoices?.length || 0 }}</span>
          </div>
          <div v-if="tenantData?.invoices?.length" class="tenant-list">
            <article
              v-for="invoice in tenantData.invoices"
              :key="invoice.id"
              class="tenant-card tenant-invoice"
              :class="{ 'is-print-target': printingInvoiceId === invoice.id }"
            >
              <div class="tenant-invoice__header">
                <div>
                  <span class="tenant-card__caption">លេខវិក្កយបត្រ</span>
                  <h3>{{ invoice.invoiceNumber }}</h3>
                </div>
                <span
                  class="tenant-status"
                  :class="`tenant-status--${invoice.status}`"
                >
                  {{ statusLabel(invoice.status) }}
                </span>
              </div>
              <div class="tenant-invoice__amount">
                <span>ចំនួនសរុប</span>
                <strong>{{ formatAmount(invoice.totalAmount, invoice.currency) }}</strong>
              </div>
              <div class="tenant-invoice__breakdown">
                <div>
                  <span>ថ្លៃជួល</span>
                  <strong>{{ formatAmount(invoice.rentAmount, invoice.currency) }}</strong>
                </div>
                <div>
                  <span>ទឹក</span>
                  <strong>{{ formatAmount(invoice.waterAmount, invoice.currency) }}</strong>
                </div>
                <div>
                  <span>ភ្លើង</span>
                  <strong>{{ formatAmount(invoice.electricityAmount, invoice.currency) }}</strong>
                </div>
                <div>
                  <span>ផ្សេងៗ</span>
                  <strong>{{ formatAmount(invoice.otherAmount, invoice.currency) }}</strong>
                </div>
              </div>
              <div class="tenant-invoice__footer">
                <span>កាលកំណត់៖ {{ formatDate(invoice.dueDate) }}</span>
                <button
                  v-if="['pending', 'overdue'].includes(invoice.status)"
                  type="button"
                  class="tenant-button tenant-button--small"
                  :disabled="payingInvoiceId === invoice.id || !invoice.currency"
                  @click="payInvoice(invoice)"
                >
                  {{ payingInvoiceId === invoice.id ? 'កំពុងរៀបចំ...' : 'បង់ឥឡូវ' }}
                </button>
              </div>
              <button
                type="button"
                class="tenant-button tenant-button--wide tenant-invoice__print-button"
                :disabled="printingInvoiceId === invoice.id"
                @click="printInvoice(invoice)"
              >
                {{ printingInvoiceId === invoice.id
                  ? 'កំពុងរៀបចំឯកសារ...'
                  : 'ទាញយក / បោះពុម្ពវិក្កយបត្រ PDF' }}
              </button>
              <p v-if="!invoice.currency" class="tenant-invoice__warning">
                សូមម្ចាស់ផ្ទះកំណត់រូបិយប័ណ្ណជាមុនសិន។
              </p>
              <aside
                v-if="activeQrForInvoice(invoice.id)"
                class="tenant-invoice__qr-card"
              >
                <strong>QR បង់ប្រាក់ដែលម្ចាស់ផ្ទះបានផ្ញើ</strong>
                <span>
                  ចំនួនទឹកប្រាក់៖
                  {{ formatAmount(
                    activeQrForInvoice(invoice.id).amount,
                    activeQrForInvoice(invoice.id).currency
                  ) }}
                </span>
                <img
                  class="tenant-invoice__qr"
                  :src="activeQrForInvoice(invoice.id).qrImage"
                  alt="QR បង់ប្រាក់ដែលម្ចាស់ផ្ទះផ្ញើ"
                >
                <a
                  v-if="activeQrForInvoice(invoice.id).deeplink"
                  class="tenant-button tenant-button--small"
                  :href="activeQrForInvoice(invoice.id).deeplink"
                  target="_blank"
                  rel="noopener noreferrer"
                  @click="openPaymentLink(
                    $event,
                    activeQrForInvoice(invoice.id).deeplink
                  )"
                >
                  បើក ABA បង់ប្រាក់
                </a>
              </aside>
            </article>
          </div>
          <div v-else class="tenant-card tenant-empty">
            <span class="tenant-empty__icon" aria-hidden="true">✓</span>
            <div>
              <h3>មិនមានវិក្កយបត្រ</h3>
              <p>ពេលមានវិក្កយបត្រថ្មី វានឹងបង្ហាញនៅទីនេះ។</p>
            </div>
          </div>
        </section>

        <section v-else-if="activeTab === 'payments'" class="tenant-section">
          <div class="tenant-section-heading">
            <div>
              <p class="tenant-eyebrow">PAYMENT ACTIVITY</p>
              <span class="tenant-section-note">ប្រវត្តិនៃការទូទាត់របស់អ្នក</span>
            </div>
            <span class="tenant-count">{{ tenantData?.payments?.length || 0 }}</span>
          </div>
          <div v-if="tenantData?.payments?.length" class="tenant-list">
            <article
              v-for="payment in tenantData.payments"
              :key="payment.id"
              class="tenant-card tenant-payment"
            >
              <span
                class="tenant-payment__icon"
                :class="`tenant-payment__icon--${payment.status}`"
                aria-hidden="true"
              >
                {{
                  payment.status === 'paid'
                    ? '↗'
                    : payment.status === 'refunded'
                      ? '↶'
                      : payment.status === 'failed'
                        ? '!'
                        : '↻'
                }}
              </span>
              <div class="tenant-payment__main">
                <strong>{{ formatAmount(payment.amount, payment.currency) }}</strong>
                <span>{{ payment.receiptNumber || `ការបង់ប្រាក់ #${payment.id}` }}</span>
                <small>
                  {{ formatDate(
                    payment.confirmedAt ||
                    payment.createdAt ||
                    payment.qrSentAt
                  ) }}
                </small>
              </div>
              <span
                class="tenant-status"
                :class="`tenant-status--${payment.status}`"
              >
                {{ statusLabel(payment.status) }}
              </span>
            </article>
          </div>
          <div v-else class="tenant-card tenant-empty">
            <span class="tenant-empty__icon" aria-hidden="true">◉</span>
            <div>
              <h3>មិនទាន់មានប្រវត្តិបង់ប្រាក់</h3>
              <p>ការបង់ប្រាក់របស់អ្នកនឹងបង្ហាញនៅទីនេះ។</p>
            </div>
          </div>
          <button
            v-if="unpaidInvoices.length"
            type="button"
            class="tenant-button tenant-button--wide tenant-pay-cta"
            @click="startQuickPayment"
          >
            <span aria-hidden="true">▦</span>
            បង់ប្រាក់តាម KHQR
          </button>
        </section>

        <section v-else-if="activeTab === 'chat'" class="tenant-section">
          <div class="tenant-chat-contact">
            <span class="tenant-chat-contact__avatar" aria-hidden="true">R</span>
            <div>
              <strong>Rental Owner</strong>
              <span>ផ្ញើសារទៅម្ចាស់ផ្ទះ</span>
            </div>
            <button
              type="button"
              class="tenant-page-header__refresh"
              aria-label="ធ្វើបច្ចុប្បន្នភាពសារ"
              :disabled="isLoadingChat"
              @click="loadChat()"
            >
              ↻
            </button>
          </div>
          <p v-if="chatError" class="tenant-alert tenant-alert--error" role="alert">
            {{ chatError }}
          </p>
          <p v-if="chatSuccess" class="tenant-alert tenant-alert--success" role="status">
            {{ chatSuccess }}
          </p>
          <div class="tenant-card tenant-chat">
            <div
              class="tenant-chat__messages"
              aria-live="polite"
              aria-label="ប្រវត្តិសារ"
            >
              <p v-if="isLoadingChat" class="tenant-chat__empty">
                កំពុងផ្ទុកសារ...
              </p>
              <p v-else-if="!chatMessages.length" class="tenant-chat__empty">
                មិនទាន់មានសារ។ អ្នកអាចផ្ញើសារទៅម្ចាស់ផ្ទះនៅទីនេះ។
              </p>
              <article
                v-for="message in chatMessages"
                :key="message.id"
                class="tenant-chat__message"
                :class="{
                  'tenant-chat__message--mine':
                    message.senderRole === 'tenant'
                }"
              >
                <p>{{ message.body }}</p>
                <time :datetime="message.createdAt">
                  {{ formatChatTime(message.createdAt) }}
                </time>
              </article>
            </div>
            <form class="tenant-chat__composer" @submit.prevent="sendChat">
              <label class="visually-hidden" for="tenant-chat-body">
                សារទៅម្ចាស់ផ្ទះ
              </label>
              <textarea
                id="tenant-chat-body"
                v-model="chatBody"
                rows="2"
                maxlength="4000"
                placeholder="សរសេរសាររបស់អ្នក..."
              ></textarea>
              <div class="tenant-chat__composer-footer">
                <small>{{ chatBody.length }}/4000</small>
                <button
                  type="submit"
                  class="tenant-button"
                  :disabled="
                    isSendingChat ||
                    !chatBody.trim() ||
                    chatBody.trim().length > 4000
                  "
                >
                  {{ isSendingChat ? 'កំពុងផ្ញើ...' : 'ផ្ញើសារ' }}
                </button>
              </div>
            </form>
          </div>
        </section>

        <section v-else class="tenant-section">
          <div class="tenant-section-heading">
            <div>
              <p class="tenant-eyebrow">MAINTENANCE REQUESTS</p>
              <span class="tenant-section-note">ដាក់សំណើថ្មី ឬតាមដានសំណើរបស់អ្នក</span>
            </div>
            <span class="tenant-count">{{ tenantData?.maintenanceRequests?.length || 0 }}</span>
          </div>

          <form
            v-if="tenantData?.lease?.status === 'active'"
            class="tenant-card tenant-request-form"
            @submit.prevent="submitMaintenanceRequest"
          >
            <label for="maintenance-description">មានបញ្ហាអ្វីនៅក្នុងបន្ទប់?</label>
            <textarea
              id="maintenance-description"
              v-model="requestDescription"
              rows="3"
              maxlength="4000"
              placeholder="ឧ. ម៉ាស៊ីនត្រជាក់មិនដំណើរការ..."
            ></textarea>
            <div class="tenant-request-form__footer">
              <small>{{ requestDescription.length }}/4000</small>
              <button
                type="submit"
                class="tenant-button"
                :disabled="isSubmittingRequest || requestDescription.trim().length < 3"
              >
                {{ isSubmittingRequest ? 'កំពុងផ្ញើ...' : 'ផ្ញើសំណើ' }}
              </button>
            </div>
          </form>
          <div v-else class="tenant-card tenant-empty">
            <span class="tenant-empty__icon" aria-hidden="true">i</span>
            <div>
              <h3>មិនអាចបង្កើតសំណើថ្មីបានទេ</h3>
              <p>ត្រូវមានកិច្ចសន្យាជួលសកម្ម ដើម្បីស្នើសុំជួសជុល។</p>
            </div>
          </div>

          <div v-if="tenantData?.maintenanceRequests?.length" class="tenant-list tenant-list--spaced">
            <article
              v-for="request in tenantData.maintenanceRequests"
              :key="request.id"
              class="tenant-card tenant-repair"
            >
              <div class="tenant-repair__top">
                <span class="tenant-repair__icon" aria-hidden="true">⚒</span>
                <span
                  class="tenant-status"
                  :class="`tenant-status--${request.status}`"
                >
                  {{ statusLabel(request.status) }}
                </span>
              </div>
              <p>{{ request.description }}</p>
              <div class="tenant-repair__bottom">
                <span>បន្ទប់ {{ request.unitId }} · {{ formatDate(request.createdAt) }}</span>
                <span v-if="request.resolution">{{ request.resolution }}</span>
              </div>
            </article>
          </div>
          <div v-else class="tenant-card tenant-empty tenant-empty--compact">
            <span class="tenant-empty__icon" aria-hidden="true">✓</span>
            <div>
              <h3>មិនមានសំណើកំពុងរង់ចាំ</h3>
              <p>បើមានបញ្ហា សូមផ្ញើសំណើតាមប្រអប់ខាងលើ។</p>
            </div>
          </div>
        </section>

        <footer class="tenant-footer">
          <span class="tenant-footer__mark" aria-hidden="true">R</span>
          <span>សេវាកម្មគ្រប់គ្រងការជួល</span>
        </footer>
      </div>
    </template>

    <div v-if="qrPayment" class="tenant-modal" role="dialog" aria-modal="true" aria-labelledby="qr-title">
      <button
        type="button"
        class="tenant-modal__backdrop"
        aria-label="បិទ"
        @click="qrPayment = null"
      ></button>
      <section class="tenant-modal__card">
        <button
          type="button"
          class="tenant-modal__close"
          aria-label="បិទ QR"
          @click="qrPayment = null"
        >
          ×
        </button>
        <span class="tenant-modal__icon" aria-hidden="true">▦</span>
        <p class="tenant-eyebrow">ABA PAYWAY</p>
        <h2 id="qr-title">ស្កេនដើម្បីបង់ប្រាក់</h2>
        <p class="tenant-modal__amount">
          {{ formatAmount(qrPayment.invoice.amount, qrPayment.invoice.currency) }}
        </p>
        <img
          v-if="qrPayment.payment.qrImage"
          class="tenant-modal__qr"
          :src="qrPayment.payment.qrImage"
          alt="ABA payment QR code"
        >
        <p v-else class="tenant-modal__fallback">
          QR មិនអាចបង្ហាញបានទេ។ សូមបើកតំណបង់ប្រាក់នៅខាងក្រោម។
        </p>
        <a
          v-if="qrPayment.payment.deeplink"
          class="tenant-button tenant-button--wide"
          :href="qrPayment.payment.deeplink"
          target="_blank"
          rel="noopener noreferrer"
          @click="openPaymentLink($event, qrPayment.payment.deeplink)"
        >
          បើក ABA បង់ប្រាក់
        </a>
        <button
          v-if="qrPayment.demoMode"
          type="button"
          class="tenant-button tenant-button--wide"
          :disabled="confirmingDemoPayment"
          @click="confirmDemoPayment"
        >
          {{ confirmingDemoPayment
            ? 'កំពុងបញ្ជាក់ Demo...'
            : '✓ សាកល្បងបានបង់រួច (Demo)' }}
        </button>
        <p class="tenant-modal__hint">
          ពិនិត្យចំនួនទឹកប្រាក់ឲ្យត្រឹមត្រូវ មុនពេលបញ្ជាក់ការបង់។
        </p>
      </section>
    </div>
  </main>
</template>

<style scoped>
.tenant-app {
  --tenant-ink: #17233c;
  --tenant-muted: #8290a8;
  --tenant-line: #e9edf4;
  --tenant-primary: #3258d4;
  --tenant-green: #159b7b;
  min-height: 100vh;
  padding-bottom: max(1.5rem, env(safe-area-inset-bottom));
  color: var(--tenant-ink);
  background:
    radial-gradient(ellipse at 86% 0, rgba(210, 224, 255, 0.48), transparent 25rem),
    #f4f6fb;
}

.tenant-header {
  position: relative;
  overflow: hidden;
  padding: max(1.1rem, env(safe-area-inset-top)) 1.15rem 2.8rem;
  color: white;
  background:
    radial-gradient(circle at 88% 18%, rgba(80, 161, 255, 0.48), transparent 10rem),
    linear-gradient(132deg, #162347 2%, #203c79 54%, #2368a6 100%);
  border-radius: 0 0 30px 30px;
}

.tenant-header::after {
  position: absolute;
  right: -3.2rem;
  bottom: -7rem;
  width: 15rem;
  height: 15rem;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 50%;
  box-shadow: 0 0 0 2rem rgba(255, 255, 255, 0.035), 0 0 0 4rem rgba(255, 255, 255, 0.025);
  content: "";
  pointer-events: none;
}

.tenant-brand,
.tenant-welcome,
.tenant-card__topline,
.tenant-invoice__header,
.tenant-invoice__footer,
.tenant-request-form__footer,
.tenant-repair__top,
.tenant-repair__bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.tenant-brand {
  position: relative;
  z-index: 1;
  justify-content: flex-start;
  gap: 0.55rem;
  font-size: 0.72rem;
  font-weight: 650;
  letter-spacing: 0.13em;
}

.tenant-brand__mark,
.tenant-footer__mark {
  display: grid;
  width: 30px;
  height: 30px;
  place-items: center;
  border: 1px solid rgba(255, 255, 255, 0.28);
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.14);
  font-size: 0.86rem;
  font-weight: 800;
}

.tenant-brand strong {
  font-weight: 850;
}

.tenant-brand__tag {
  display: inline-flex;
  align-items: center;
  margin-left: auto;
  padding: 0.25rem 0.45rem;
  border: 1px solid rgba(255, 255, 255, 0.17);
  border-radius: 999px;
  color: rgba(235, 245, 255, 0.84);
  font-size: 0.5rem;
  letter-spacing: 0.12em;
}

.tenant-welcome {
  position: relative;
  z-index: 1;
  margin-top: 2.15rem;
  align-items: flex-end;
}

.tenant-eyebrow {
  margin: 0 0 0.4rem;
  color: #95a7c7;
  font-size: 0.62rem;
  font-weight: 800;
  letter-spacing: 0.15em;
}

.tenant-welcome .tenant-eyebrow {
  color: #b7c8e8;
  letter-spacing: 0.02em;
}

.tenant-welcome h1 {
  margin: 0;
  color: white;
  font-size: clamp(1.35rem, 6vw, 1.8rem);
  font-weight: 780;
  letter-spacing: -0.035em;
}

.tenant-welcome__note {
  margin: 0.42rem 0 0;
  color: rgba(239, 245, 255, 0.72);
  font-size: 0.8rem;
}

.tenant-avatar {
  display: grid;
  width: 46px;
  height: 46px;
  flex: 0 0 auto;
  place-items: center;
  border: 1px solid rgba(255, 255, 255, 0.32);
  border-radius: 16px;
  background: linear-gradient(145deg, #83b9ff, #4d83df);
  box-shadow: 0 8px 20px rgba(6, 20, 52, 0.23);
  color: white;
  font-size: 1.15rem;
  font-weight: 800;
}

.tenant-content {
  position: relative;
  z-index: 2;
  width: min(100% - 1.5rem, 590px);
  margin: -1.35rem auto 0;
}

.tenant-summary {
  position: relative;
  display: flex;
  min-height: 130px;
  align-items: center;
  justify-content: space-between;
  overflow: hidden;
  padding: 1.2rem 1.3rem;
  border: 1px solid rgba(255, 255, 255, 0.75);
  border-radius: 22px;
  background: linear-gradient(120deg, #fff, #f8fbff);
  box-shadow: 0 12px 30px rgba(30, 52, 96, 0.1);
}

.tenant-summary__copy,
.tenant-lease__details > div {
  display: grid;
  gap: 0.28rem;
}

.tenant-summary__label,
.tenant-summary__hint {
  color: var(--tenant-muted);
  font-size: 0.76rem;
}

.tenant-summary__copy strong {
  color: #1a2a4d;
  font-size: 1.9rem;
  font-weight: 800;
  letter-spacing: -0.045em;
  line-height: 1.1;
}

.tenant-summary__hint {
  color: #71819b;
  font-size: 0.7rem;
}

.tenant-summary__icon {
  position: relative;
  z-index: 1;
  display: grid;
  width: 45px;
  height: 45px;
  place-items: center;
  border-radius: 15px;
  background: #eaf1ff;
  color: #4774dc;
  font-size: 1.45rem;
}

.tenant-summary__glow {
  position: absolute;
  right: 2rem;
  bottom: -3.6rem;
  width: 9rem;
  height: 7rem;
  border-radius: 50%;
  background: rgba(99, 147, 255, 0.08);
  filter: blur(1px);
}

.tenant-tabs {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 0.25rem;
  margin: 0 0 1.65rem;
  padding: 0.45rem;
  border: 1px solid #e8ecf3;
  border-radius: 19px;
  background: rgba(255, 255, 255, 0.98);
  box-shadow: 0 13px 30px rgba(35, 51, 79, 0.12);
}

.tenant-tabs button {
  display: grid;
  min-height: 58px;
  justify-items: center;
  align-content: center;
  gap: 0.12rem;
  padding: 0.35rem 0.15rem;
  border: 0;
  border-radius: 12px;
  background: transparent;
  color: #7e8ba2;
  font-size: 0.66rem;
  font-weight: 650;
  transition: background 160ms ease, color 160ms ease, transform 160ms ease;
}

.tenant-tabs button.is-active {
  background: #eaf0ff;
  color: #3159cc;
}

.tenant-tabs button:active,
.tenant-shortcut:active {
  transform: scale(0.98);
}

.tenant-tabs__icon {
  font-size: 1.05rem;
  line-height: 1;
}

.tenant-section-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 0.4rem 0 0.8rem;
}

.tenant-section-heading h2 {
  margin: 0;
  color: #1b2944;
  font-size: 1.1rem;
  font-weight: 780;
  letter-spacing: -0.025em;
}

.tenant-section-heading__date {
  color: #8995a8;
  font-size: 0.68rem;
}

.tenant-section-heading__actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.tenant-section-heading--compact {
  margin-top: 1.65rem;
}

.tenant-card {
  border: 1px solid #e8edf4;
  border-radius: 19px;
  background: white;
  box-shadow: 0 8px 22px rgba(31, 51, 86, 0.045);
}

.tenant-lease {
  padding: 1rem 1.1rem 1.05rem;
}

.tenant-card__topline {
  margin-bottom: 0.8rem;
}

.tenant-card__icon,
.tenant-shortcut__icon,
.tenant-empty__icon,
.tenant-repair__icon {
  display: grid;
  width: 37px;
  height: 37px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 13px;
  font-size: 1.15rem;
}

.tenant-card__icon svg,
.tenant-empty__icon svg {
  width: 21px;
  height: 21px;
}

.tenant-card__icon--blue {
  background: #edf2ff;
  color: #4a70d2;
}

.tenant-status {
  display: inline-flex;
  align-items: center;
  padding: 0.35rem 0.62rem;
  border-radius: 999px;
  background: #eef1f6;
  color: #67748b;
  font-size: 0.64rem;
  font-weight: 750;
  white-space: nowrap;
}

.tenant-status--active,
.tenant-status--paid,
.tenant-status--resolved {
  background: #e7f7f1;
  color: #138568;
}

.tenant-status--pending,
.tenant-status--open,
.tenant-status--assigned {
  background: #fff5df;
  color: #a87417;
}

.tenant-status--overdue,
.tenant-status--failed,
.tenant-status--cancelled {
  background: #fff0ef;
  color: #c45049;
}

.tenant-status--in_progress {
  background: #edf3ff;
  color: #4268c3;
}

.tenant-card__caption {
  color: #8793a7;
  font-size: 0.69rem;
}

.tenant-lease h3,
.tenant-invoice h3 {
  margin: 0.12rem 0 0;
  color: #1e2b45;
  font-size: 1.07rem;
  font-weight: 790;
}

.tenant-lease__details {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.85rem 0.6rem;
  margin-top: 1.1rem;
  padding-top: 0.9rem;
  border-top: 1px solid #edf0f5;
}

.tenant-lease__details span {
  color: #8a96a9;
  font-size: 0.67rem;
}

.tenant-lease__details strong {
  color: #293752;
  font-size: 0.79rem;
  font-weight: 720;
}

.tenant-shortcuts,
.tenant-list {
  display: grid;
  gap: 0.65rem;
}

.tenant-shortcut {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 0.75rem;
  padding: 0.78rem;
  border: 1px solid #e8edf4;
  border-radius: 17px;
  background: #fff;
  text-align: left;
  transition: transform 160ms ease, box-shadow 160ms ease;
}

.tenant-shortcut:hover {
  box-shadow: 0 8px 20px rgba(31, 51, 86, 0.07);
}

.tenant-shortcut > span:nth-child(2) {
  display: grid;
  gap: 0.12rem;
}

.tenant-shortcut strong {
  color: #293752;
  font-size: 0.79rem;
}

.tenant-shortcut small {
  color: #8793a7;
  font-size: 0.66rem;
}

.tenant-shortcut__icon--amber {
  background: #fff4dc;
  color: #bf861e;
}

.tenant-shortcut__icon--green {
  background: #e8f7f1;
  color: #1a9b79;
}

.tenant-shortcut__arrow {
  margin-left: auto;
  color: #9aa6b8;
  font-size: 1.4rem;
}

.tenant-count {
  display: grid;
  min-width: 29px;
  height: 29px;
  place-items: center;
  border-radius: 10px;
  background: #eaf0ff;
  color: #4168ca;
  font-size: 0.72rem;
  font-weight: 760;
}

.tenant-invoice {
  padding: 0.9rem;
}

.tenant-invoice__header {
  align-items: flex-start;
  gap: 0.6rem;
}

.tenant-invoice__amount {
  display: grid;
  gap: 0.22rem;
  margin: 0.85rem 0 0.75rem;
  padding: 0.75rem 0.8rem;
  border-radius: 13px;
  background: #f7f9fd;
}

.tenant-invoice__amount span,
.tenant-invoice__footer {
  color: #8290a5;
  font-size: 0.67rem;
}

.tenant-invoice__amount strong {
  color: #20345e;
  font-size: 1.14rem;
  font-weight: 800;
}

.tenant-invoice__breakdown {
  display: grid;
  gap: 0.4rem;
  margin: 0.7rem 0 0.8rem;
  padding: 0 0.1rem 0.75rem;
  border-bottom: 1px solid #edf0f5;
}

.tenant-invoice__breakdown > div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.7rem;
  color: #8290a5;
  font-size: 0.66rem;
}

.tenant-invoice__breakdown strong {
  color: #53617a;
  font-size: 0.67rem;
  font-weight: 680;
}

.tenant-invoice__footer {
  gap: 0.5rem;
}

.tenant-invoice__warning {
  margin: 0.6rem 0 0;
  color: #aa7a22;
  font-size: 0.67rem;
}

.tenant-invoice__qr-card {
  display: grid;
  justify-items: center;
  gap: 0.5rem;
  margin-top: 0.9rem;
  padding: 0.8rem;
  border: 1px solid #dfe8ff;
  border-radius: 14px;
  background: #f7f9ff;
  color: #53617a;
  font-size: 0.75rem;
  text-align: center;
}

.tenant-invoice__qr-card strong {
  color: #263d75;
}

.tenant-invoice__qr {
  display: block;
  width: min(58vw, 220px);
  aspect-ratio: 1;
  object-fit: contain;
  padding: 0.4rem;
  border: 1px solid #e8edf4;
  border-radius: 12px;
  background: white;
}

.tenant-button {
  display: inline-flex;
  min-height: 42px;
  align-items: center;
  justify-content: center;
  padding: 0.65rem 1rem;
  border: 0;
  border-radius: 12px;
  background: linear-gradient(135deg, #345bd5, #4779e4);
  box-shadow: 0 7px 15px rgba(53, 91, 213, 0.19);
  color: white;
  font-size: 0.76rem;
  font-weight: 760;
  text-decoration: none;
  transition: transform 150ms ease, opacity 150ms ease;
}

.tenant-button:active {
  transform: translateY(1px);
}

.tenant-button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.tenant-button--small {
  min-height: 34px;
  padding: 0.45rem 0.75rem;
  font-size: 0.67rem;
}

.tenant-button--wide {
  width: 100%;
  margin-top: 0.8rem;
}

.tenant-payment {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  min-height: 82px;
  padding: 0.72rem 0.85rem;
  border-radius: 18px;
}

.tenant-payment__icon {
  display: grid;
  width: 44px;
  height: 44px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 13px;
  background: #e7f7f1;
  color: #169878;
  font-size: 1.25rem;
}

.tenant-payment__icon--pending,
.tenant-payment__icon--processing {
  background: #fff5df;
  color: #d48b32;
}

.tenant-payment__icon--failed,
.tenant-payment__icon--cancelled {
  background: #ffefed;
  color: #c95b51;
}

.tenant-payment__icon--refunded {
  background: #f1ecff;
  color: #755ed4;
}

.tenant-payment__main {
  display: grid;
  min-width: 0;
  flex: 1;
  gap: 0.15rem;
}

.tenant-payment__main strong {
  color: #293752;
  font-size: 0.82rem;
}

.tenant-payment__main span,
.tenant-payment__main small {
  overflow: hidden;
  color: #8793a7;
  font-size: 0.64rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tenant-request-form {
  padding: 1rem;
}

.tenant-request-form label {
  display: block;
  margin-bottom: 0.55rem;
  color: #263650;
  font-size: 0.8rem;
  font-weight: 720;
}

.tenant-request-form textarea {
  width: 100%;
  resize: vertical;
  padding: 0.75rem;
  border: 1px solid #e1e7f0;
  border-radius: 13px;
  outline: 0;
  background: #fafbfd;
  color: #263650;
  font-size: 0.78rem;
  line-height: 1.55;
}

.tenant-request-form textarea:focus {
  border-color: #7897e7;
  box-shadow: 0 0 0 3px rgba(68, 109, 216, 0.1);
}

.tenant-request-form__footer {
  margin-top: 0.65rem;
}

.tenant-request-form__footer small {
  color: #97a2b3;
  font-size: 0.64rem;
}

.tenant-list--spaced {
  margin-top: 1rem;
}

.tenant-repair {
  padding: 0.85rem 0.9rem;
}

.tenant-repair__top {
  margin-bottom: 0.6rem;
}

.tenant-repair__icon {
  background: #eaf1ff;
  color: #4c70ce;
}

.tenant-repair p {
  margin: 0;
  color: #33425d;
  font-size: 0.76rem;
  line-height: 1.55;
  overflow-wrap: anywhere;
}

.tenant-repair__bottom {
  align-items: flex-start;
  gap: 0.6rem;
  margin-top: 0.65rem;
  color: #8995a8;
  font-size: 0.62rem;
}

.tenant-repair__bottom span:last-child {
  color: #25866f;
  text-align: right;
}

.tenant-empty {
  display: flex;
  align-items: center;
  gap: 0.8rem;
  padding: 0.95rem;
}

.tenant-empty--compact {
  margin-top: 0.8rem;
}

.tenant-empty__icon {
  background: #e9f7f2;
  color: #1d9a79;
}

.tenant-empty h3 {
  margin: 0;
  color: #30405d;
  font-size: 0.78rem;
  font-weight: 740;
}

.tenant-empty p {
  margin: 0.22rem 0 0;
  color: #8995a8;
  font-size: 0.67rem;
  line-height: 1.45;
}

.tenant-footer {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  padding: 1.6rem 0 0.5rem;
  color: #9ba6b7;
  font-size: 0.63rem;
}

.tenant-footer__mark {
  width: 22px;
  height: 22px;
  border-color: #dce4f1;
  border-radius: 7px;
  background: #e8edf6;
  color: #61749a;
  font-size: 0.64rem;
}

.tenant-alert {
  display: flex;
  align-items: flex-start;
  gap: 0.55rem;
  margin: 0 0 0.7rem;
  padding: 0.7rem 0.8rem;
  border: 1px solid transparent;
  border-radius: 13px;
  font-size: 0.72rem;
  line-height: 1.45;
}

.tenant-alert > span {
  display: grid;
  width: 19px;
  height: 19px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 7px;
  font-weight: 800;
}

.tenant-alert--error {
  border-color: #f6d8d6;
  background: #fff3f2;
  color: #a94d47;
}

.tenant-alert--error > span {
  background: #fce1df;
}

.tenant-alert--success {
  border-color: #d0eee4;
  background: #effaf6;
  color: #177d63;
}

.tenant-alert--success > span {
  background: #d9f4e9;
}

.tenant-chat {
  display: grid;
  gap: 0.75rem;
  padding: 0.8rem;
}

.tenant-chat__messages {
  display: flex;
  min-height: 280px;
  max-height: 52vh;
  flex-direction: column;
  gap: 0.6rem;
  overflow-y: auto;
  padding: 0.4rem;
}

.tenant-chat__empty {
  margin: auto;
  color: #8995a8;
  font-size: 0.75rem;
  text-align: center;
}

.tenant-chat__message {
  width: fit-content;
  max-width: 86%;
  align-self: flex-start;
  padding: 0.65rem 0.75rem 0.45rem;
  border: 1px solid #e8ecf3;
  border-radius: 14px 14px 14px 4px;
  background: #fff;
  overflow-wrap: anywhere;
}

.tenant-chat__message--mine {
  align-self: flex-end;
  border-color: #d9e5ff;
  border-radius: 14px 14px 4px 14px;
  background: #edf3ff;
}

.tenant-chat__message p {
  margin: 0;
  color: #34425d;
  font-size: 0.78rem;
  line-height: 1.5;
  white-space: pre-wrap;
}

.tenant-chat__message time {
  display: block;
  margin-top: 0.3rem;
  color: #929daf;
  font-size: 0.58rem;
  text-align: right;
}

.tenant-chat__composer {
  padding-top: 0.75rem;
  border-top: 1px solid #edf0f5;
}

.tenant-chat__composer textarea {
  width: 100%;
  resize: vertical;
  padding: 0.7rem;
  border: 1px solid #e1e7f0;
  border-radius: 12px;
  outline: 0;
  background: #fafbfd;
  color: #263650;
  font-size: 0.78rem;
  line-height: 1.5;
}

.tenant-chat__composer textarea:focus {
  border-color: #7897e7;
  box-shadow: 0 0 0 3px rgba(68, 109, 216, 0.1);
}

.tenant-chat__composer-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  margin-top: 0.55rem;
}

.tenant-chat__composer-footer small {
  color: #97a2b3;
  font-size: 0.64rem;
}

.tenant-loading,
.tenant-gate {
  display: grid;
  min-height: 100vh;
  place-content: center;
  justify-items: center;
  padding: 2rem;
  text-align: center;
}

.tenant-loading {
  grid-auto-flow: column;
  gap: 0.7rem;
  color: #65728a;
  font-size: 0.83rem;
}

.tenant-spinner {
  width: 19px;
  height: 19px;
  border: 2px solid #dfe6f2;
  border-top-color: #3e67cf;
  border-radius: 50%;
  animation: tenant-spin 700ms linear infinite;
}

.tenant-gate {
  align-content: center;
}

.tenant-gate__icon {
  display: grid;
  width: 68px;
  height: 68px;
  place-items: center;
  margin-bottom: 1.2rem;
  border: 1px solid #e0e8fa;
  border-radius: 23px;
  background: linear-gradient(145deg, #edf3ff, #fff);
  box-shadow: 0 10px 24px rgba(41, 66, 116, 0.09);
  font-size: 1.7rem;
}

.tenant-gate h1 {
  margin: 0;
  color: #1d2b46;
  font-size: 1.25rem;
  font-weight: 780;
}

.tenant-gate > p:last-child {
  max-width: 340px;
  margin: 0.65rem 0 0;
  color: #7d8aa0;
  font-size: 0.82rem;
  line-height: 1.6;
}

.tenant-modal {
  position: fixed;
  z-index: 30;
  inset: 0;
  display: grid;
  align-items: end;
}

.tenant-modal__backdrop {
  position: absolute;
  inset: 0;
  border: 0;
  background: rgba(15, 26, 48, 0.58);
  backdrop-filter: blur(4px);
}

.tenant-modal__card {
  position: relative;
  width: min(100%, 520px);
  justify-self: center;
  padding: 1.3rem 1.3rem calc(1.5rem + env(safe-area-inset-bottom));
  border-radius: 25px 25px 0 0;
  background: white;
  box-shadow: 0 -12px 40px rgba(11, 25, 52, 0.2);
  text-align: center;
  animation: tenant-sheet-in 180ms ease-out;
}

.tenant-modal__close {
  position: absolute;
  top: 0.75rem;
  right: 0.9rem;
  display: grid;
  width: 32px;
  height: 32px;
  place-items: center;
  border: 0;
  border-radius: 11px;
  background: #f1f3f7;
  color: #6d788c;
  font-size: 1.4rem;
}

.tenant-modal__icon {
  display: grid;
  width: 44px;
  height: 44px;
  place-items: center;
  margin: 0 auto 0.7rem;
  border-radius: 15px;
  background: #eaf1ff;
  color: #416bd3;
  font-size: 1.45rem;
}

.tenant-modal__card h2 {
  margin: 0;
  color: #1b2944;
  font-size: 1.14rem;
  font-weight: 780;
}

.tenant-modal__amount {
  margin: 0.4rem 0 0.75rem;
  color: #53627a;
  font-size: 0.88rem;
  font-weight: 700;
}

.tenant-modal__qr {
  display: block;
  width: min(72vw, 255px);
  aspect-ratio: 1;
  object-fit: contain;
  margin: 0 auto;
  padding: 0.5rem;
  border: 1px solid #e8edf4;
  border-radius: 16px;
  background: white;
}

.tenant-modal__fallback {
  padding: 1rem;
  border-radius: 13px;
  background: #f6f8fc;
  color: #68768e;
  font-size: 0.75rem;
}

.tenant-modal__hint {
  margin: 0.8rem 0 0;
  color: #8692a4;
  font-size: 0.66rem;
}

@keyframes tenant-spin {
  to { transform: rotate(360deg); }
}

@keyframes tenant-sheet-in {
  from { transform: translateY(15px); opacity: 0.75; }
  to { transform: translateY(0); opacity: 1; }
}

@media (min-width: 700px) {
  .tenant-header {
    padding-right: max(calc((100vw - 590px) / 2), 1.25rem);
    padding-left: max(calc((100vw - 590px) / 2), 1.25rem);
  }
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    scroll-behavior: auto !important;
    transition-duration: 0.01ms !important;
  }
}

.tenant-app {
  --tenant-ink: #f2f7ff;
  --tenant-muted: #9aacc0;
  --tenant-line: rgb(164 203 226 / 16%);
  --tenant-primary: #19c8d6;
  --tenant-green: #45d6a5;
  min-height: 100dvh;
  padding-bottom: max(1.5rem, env(safe-area-inset-bottom));
  color: var(--tenant-ink);
  background:
    radial-gradient(ellipse at 100% 10%, rgb(0 178 185 / 20%), transparent 25rem),
    radial-gradient(ellipse at 0 65%, rgb(19 97 157 / 18%), transparent 24rem),
    #08192c;
}

.tenant-header {
  width: min(100%, 590px);
  margin: 0 auto;
  padding: max(1rem, env(safe-area-inset-top)) 1.2rem 1rem;
  border-radius: 0;
  background: transparent;
}

.tenant-profile {
  display: flex;
  align-items: center;
  gap: 0.8rem;
}

.tenant-profile__copy {
  min-width: 0;
  flex: 1;
}

.tenant-profile .tenant-eyebrow {
  margin-bottom: 0.18rem;
  color: #8ca5bc;
  font-size: 0.58rem;
  letter-spacing: 0.08em;
}

.tenant-profile h1 {
  overflow: hidden;
  margin: 0;
  color: #f4f8ff;
  font-size: clamp(1.1rem, 5vw, 1.45rem);
  font-weight: 760;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tenant-profile__unit {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin-top: 0.22rem;
  color: #91a7bb;
  font-size: 0.72rem;
}

.tenant-online-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #47d9a3;
  box-shadow: 0 0 10px rgb(71 217 163 / 55%);
}

.tenant-avatar {
  width: 54px;
  height: 54px;
  border: 2px solid rgb(105 222 229 / 62%);
  border-radius: 50%;
  background: linear-gradient(145deg, #1d7b91, #174365);
  box-shadow: 0 0 0 4px rgb(67 184 197 / 9%);
  color: #e9fcff;
  font-size: 1.25rem;
}

.tenant-header__action,
.tenant-page-header__back,
.tenant-page-header__refresh {
  display: grid;
  width: 42px;
  height: 42px;
  flex: 0 0 auto;
  place-items: center;
  border: 1px solid rgb(166 211 231 / 20%);
  border-radius: 14px;
  background: rgb(123 169 196 / 12%);
  color: #c4deef;
  font-size: 1.25rem;
}

.tenant-header__action {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  font-size: 1.1rem;
}

.tenant-header__action svg {
  width: 19px;
  height: 19px;
}

.tenant-page-header {
  position: sticky;
  z-index: 5;
  top: 0;
  display: grid;
  width: min(100%, 590px);
  grid-template-columns: 42px minmax(0, 1fr) 42px;
  align-items: center;
  gap: 0.75rem;
  margin: 0 auto;
  padding: max(0.65rem, env(safe-area-inset-top)) 1rem 0.65rem;
  border-bottom: 1px solid rgb(157 196 218 / 10%);
  background: rgb(8 25 44 / 88%);
  backdrop-filter: blur(18px);
}

.tenant-page-header h1 {
  overflow: hidden;
  margin: 0;
  color: #f0f7ff;
  font-size: 1.02rem;
  font-weight: 740;
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tenant-page-header__back,
.tenant-page-header__refresh {
  width: 40px;
  height: 40px;
  border-radius: 13px;
  font-size: 1.55rem;
  line-height: 1;
}

.tenant-page-header__refresh {
  font-size: 1.25rem;
}

.tenant-page-header__refresh:disabled {
  opacity: 0.5;
}

.tenant-content {
  width: min(100% - 1.5rem, 510px);
  margin: 0 auto;
  padding-bottom: 1rem;
}

.tenant-summary {
  display: grid;
  min-height: 145px;
  width: 100%;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: 1fr auto;
  padding: 0.8rem 1rem 0;
  border: 1px solid rgb(101 202 220 / 48%);
  border-radius: 17px;
  background:
    linear-gradient(135deg, rgb(41 91 113 / 47%), rgb(24 54 77 / 76%)),
    rgb(18 43 65 / 90%);
  box-shadow: 0 15px 40px rgb(0 0 0 / 19%), inset 0 1px rgb(255 255 255 / 5%);
  backdrop-filter: blur(16px);
}

.tenant-summary__top {
  display: flex;
  width: 100%;
  align-items: flex-start;
  justify-content: space-between;
  min-height: 80px;
  gap: 0.6rem;
}

.tenant-summary__copy {
  display: grid;
  min-width: 0;
  align-content: start;
  gap: 0.12rem;
}

.tenant-summary__label {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  color: #a9bdcf;
  font-size: 0.75rem;
}

.tenant-summary__visibility {
  display: grid;
  width: 20px;
  height: 20px;
  place-items: center;
  padding: 0;
  border: 0;
  background: transparent;
  color: #91a9bd;
}

.tenant-summary__visibility svg {
  width: 17px;
  height: 17px;
}

.tenant-summary__visibility:focus-visible {
  border-radius: 4px;
  outline: 2px solid #6de5e7;
  outline-offset: 2px;
}

.tenant-summary__copy strong {
  color: #f7fbff;
  font-size: clamp(1.9rem, 9vw, 2.45rem);
  font-weight: 780;
  letter-spacing: -0.035em;
  line-height: 1.12;
}

.tenant-summary__unit {
  align-self: flex-start;
  padding: 0.42rem 0.65rem;
  border: 1px solid rgb(83 217 209 / 35%);
  border-radius: 999px;
  background: rgb(49 197 187 / 12%);
  color: #77e2db;
  font-size: 0.68rem;
  white-space: nowrap;
}

.tenant-summary__actions {
  display: grid;
  width: 100%;
  grid-column: 1 / -1;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin: 0 -0.15rem;
  border-top: 1px solid rgb(160 199 219 / 14%);
}

.tenant-summary__actions button {
  display: flex;
  min-width: 0;
  align-items: center;
  justify-content: center;
  gap: 0.38rem;
  padding: 0.68rem 0.2rem;
  border: 0;
  background: transparent;
  color: #e3eef8;
  font-size: 0.67rem;
  font-weight: 660;
}

.tenant-summary__actions button + button {
  border-left: 1px solid rgb(160 199 219 / 14%);
}

.tenant-summary__actions button span {
  display: inline-flex;
  align-items: center;
  color: #60d9dd;
  font-size: 1.1rem;
}

.tenant-summary__actions button:nth-child(2) span {
  color: #ff777e;
}

.tenant-summary__actions button:nth-child(3) span {
  color: #69aef7;
}

.tenant-summary__actions button svg {
  display: block;
  width: 17px;
  height: 17px;
}

.tenant-section-heading {
  margin: 1.35rem 0 0.75rem;
}

.tenant-section-heading h2 {
  color: #f0f6ff;
  font-size: 1rem;
}

.tenant-section-heading .tenant-eyebrow,
.tenant-eyebrow {
  color: #79b5c3;
  font-size: 0.58rem;
  letter-spacing: 0.1em;
}

.tenant-section-heading__date,
.tenant-section-note {
  color: #8fa4b8;
  font-size: 0.68rem;
}

.tenant-section-note {
  display: inline-block;
  margin-top: 0.1rem;
}

.tenant-card {
  border: 1px solid rgb(157 196 218 / 16%);
  border-radius: 20px;
  background: linear-gradient(140deg, rgb(37 62 84 / 82%), rgb(23 43 65 / 94%));
  box-shadow: 0 12px 30px rgb(0 0 0 / 14%), inset 0 1px rgb(255 255 255 / 3%);
  color: var(--tenant-ink);
  backdrop-filter: blur(14px);
}

.tenant-lease,
.tenant-lease--detail {
  padding: 1rem 1.05rem;
}

.tenant-lease h3,
.tenant-lease--detail h2,
.tenant-invoice h3 {
  color: #f2f7ff;
}

.tenant-lease__details {
  border-color: rgb(164 203 226 / 14%);
}

.tenant-lease__details span,
.tenant-invoice__amount span,
.tenant-invoice__footer,
.tenant-invoice__breakdown > div {
  color: #95aabd;
}

.tenant-lease__details strong,
.tenant-invoice__breakdown strong {
  color: #dbe8f3;
}

.tenant-shortcuts {
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.7rem;
}

.tenant-shortcut {
  min-height: 112px;
  flex-direction: column;
  justify-content: center;
  gap: 0.55rem;
  padding: 0.8rem 0.35rem;
  border: 1px solid rgb(164 203 226 / 18%);
  border-radius: 19px;
  background: linear-gradient(145deg, rgb(42 65 88 / 83%), rgb(25 46 68 / 94%));
  box-shadow: 0 10px 24px rgb(0 0 0 / 14%);
  text-align: center;
}

.tenant-shortcut:hover {
  border-color: rgb(91 206 217 / 42%);
  box-shadow: 0 10px 26px rgb(0 0 0 / 19%);
}

.tenant-shortcut__icon {
  width: 48px;
  height: 48px;
  border: 1px solid rgb(120 220 225 / 40%);
  border-radius: 50%;
  background: radial-gradient(circle at 35% 25%, rgb(111 224 224 / 28%), rgb(19 66 91 / 88%));
  box-shadow: inset 0 0 15px rgb(79 210 216 / 13%), 0 0 15px rgb(48 194 207 / 10%);
  color: #8be4e2;
  font-size: 1.25rem;
}

.tenant-shortcut__icon svg {
  display: block;
  width: 23px;
  height: 23px;
}

.tenant-shortcut__icon--amber {
  color: #f2c56c;
}

.tenant-shortcut__icon--green {
  color: #5de0b0;
}

.tenant-shortcut__icon--red {
  color: #ff898a;
}

.tenant-shortcut__icon--blue {
  color: #87c9ff;
}

.tenant-shortcut__icon--cyan {
  color: #6de5e7;
}

.tenant-shortcut__icon--purple {
  color: #c4a0ff;
}

.tenant-shortcut > strong {
  max-width: 100%;
  color: #edf5fd;
  font-size: 0.67rem;
  font-weight: 680;
  line-height: 1.35;
}

.tenant-announcement {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.9rem;
  border-color: rgb(108 203 217 / 25%);
  background: linear-gradient(110deg, rgb(38 80 101 / 75%), rgb(26 56 77 / 86%));
}

.tenant-announcement__icon {
  display: grid;
  width: 44px;
  height: 44px;
  flex: 0 0 auto;
  place-items: center;
  border: 1px solid rgb(111 206 218 / 28%);
  border-radius: 14px;
  background: rgb(75 179 198 / 14%);
  color: #83dfe4;
  font-size: 1.25rem;
}

.tenant-announcement strong {
  color: #eaf5fc;
  font-size: 0.75rem;
}

.tenant-announcement p {
  margin: 0.18rem 0 0;
  color: #9eb4c6;
  font-size: 0.66rem;
  line-height: 1.45;
}

.tenant-status {
  border: 1px solid rgb(164 203 226 / 15%);
  background: rgb(159 184 204 / 10%);
  color: #b6c8d8;
}

.tenant-status--active,
.tenant-status--paid,
.tenant-status--resolved {
  border-color: rgb(68 211 162 / 27%);
  background: rgb(49 186 139 / 15%);
  color: #61dfad;
}

.tenant-status--pending,
.tenant-status--open,
.tenant-status--assigned {
  border-color: rgb(241 190 82 / 27%);
  background: rgb(209 152 39 / 14%);
  color: #f0c46e;
}

.tenant-status--overdue,
.tenant-status--failed,
.tenant-status--cancelled {
  border-color: rgb(255 119 117 / 28%);
  background: rgb(194 73 76 / 16%);
  color: #ff9694;
}

.tenant-status--in_progress,
.tenant-status--processing {
  border-color: rgb(92 168 255 / 26%);
  background: rgb(66 127 202 / 16%);
  color: #8dc4ff;
}

.tenant-status--refunded {
  border-color: rgb(185 145 250 / 28%);
  background: rgb(131 91 191 / 15%);
  color: #c8a9ff;
}

.tenant-count {
  border: 1px solid rgb(74 209 220 / 26%);
  background: rgb(49 173 190 / 13%);
  color: #7ce0e4;
}

.tenant-invoice {
  padding: 1rem;
}

.tenant-invoice__amount {
  border: 1px solid rgb(164 203 226 / 12%);
  background: rgb(9 26 44 / 45%);
}

.tenant-invoice__amount strong {
  color: #f3f8ff;
  font-size: 1.45rem;
}

.tenant-invoice__breakdown {
  border-color: rgb(164 203 226 / 14%);
}

.tenant-invoice__qr-card {
  border-color: rgb(83 196 211 / 25%);
  background: rgb(10 35 55 / 55%);
  color: #adc0d0;
}

.tenant-invoice__qr-card strong {
  color: #e6f3fb;
}

.tenant-invoice__qr {
  border-color: rgb(164 203 226 / 18%);
}

.tenant-button {
  min-height: 46px;
  border: 1px solid rgb(94 229 229 / 38%);
  border-radius: 14px;
  background: linear-gradient(120deg, #1bbbc5, #287bc0);
  box-shadow: 0 8px 22px rgb(16 149 180 / 22%);
  color: #f6feff;
  font-size: 0.78rem;
}

.tenant-button--small {
  min-height: 38px;
}

.tenant-button--wide {
  margin-top: 0.8rem;
}

.tenant-pay-cta {
  gap: 0.55rem;
  margin-bottom: 0.25rem;
}

.tenant-payment {
  min-height: 88px;
  padding: 0.8rem;
}

.tenant-payment__icon {
  border: 1px solid rgb(67 216 166 / 20%);
  border-radius: 50%;
  background: rgb(42 176 135 / 14%);
  color: #62ddb0;
}

.tenant-payment__icon--pending,
.tenant-payment__icon--processing {
  border-color: rgb(241 190 82 / 24%);
  background: rgb(209 152 39 / 12%);
  color: #f0c46e;
}

.tenant-payment__icon--failed,
.tenant-payment__icon--cancelled {
  border-color: rgb(255 119 117 / 24%);
  background: rgb(194 73 76 / 12%);
  color: #ff9694;
}

.tenant-payment__icon--refunded {
  border-color: rgb(185 145 250 / 24%);
  background: rgb(131 91 191 / 12%);
  color: #c8a9ff;
}

.tenant-payment__main strong,
.tenant-payment__main span,
.tenant-payment__main small {
  color: #e4eef8;
}

.tenant-payment__main span,
.tenant-payment__main small {
  color: #98adbf;
}

.tenant-request-form {
  padding: 1rem;
}

.tenant-request-form label {
  color: #e5f0f8;
}

.tenant-request-form textarea,
.tenant-chat__composer textarea {
  border-color: rgb(158 196 219 / 21%);
  background: rgb(8 26 44 / 56%);
  color: #eff7ff;
}

.tenant-request-form textarea::placeholder,
.tenant-chat__composer textarea::placeholder {
  color: #7f96aa;
}

.tenant-request-form textarea:focus,
.tenant-chat__composer textarea:focus {
  border-color: #3ebbc7;
  box-shadow: 0 0 0 3px rgb(54 194 205 / 12%);
}

.tenant-request-form__footer small {
  color: #8ea3b6;
}

.tenant-repair {
  padding: 0.95rem;
}

.tenant-repair__icon {
  border: 1px solid rgb(100 190 216 / 20%);
  background: rgb(61 143 171 / 14%);
  color: #84d9e3;
}

.tenant-repair p {
  color: #e0ebf4;
}

.tenant-repair__bottom {
  color: #91a6b8;
}

.tenant-repair__bottom span:last-child {
  color: #68d4ae;
}

.tenant-chat-contact {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  margin: 0.35rem 0 0.8rem;
  padding: 0.7rem 0.8rem;
  border-bottom: 1px solid rgb(157 196 218 / 12%);
}

.tenant-chat-contact__avatar {
  display: grid;
  width: 44px;
  height: 44px;
  flex: 0 0 auto;
  place-items: center;
  border: 1px solid rgb(99 209 219 / 38%);
  border-radius: 50%;
  background: linear-gradient(145deg, #17637a, #183d5a);
  color: #d9fbff;
  font-weight: 760;
}

.tenant-chat-contact > div {
  display: grid;
  flex: 1;
  gap: 0.12rem;
}

.tenant-chat-contact strong {
  color: #edf6ff;
  font-size: 0.8rem;
}

.tenant-chat-contact > div span {
  color: #8fa6b9;
  font-size: 0.65rem;
}

.tenant-chat {
  min-height: 55vh;
  grid-template-rows: minmax(200px, 1fr) auto;
  gap: 0.6rem;
  padding: 0.75rem;
}

.tenant-chat__messages {
  min-height: 40vh;
  max-height: 58vh;
  padding: 0.35rem;
}

.tenant-chat__empty {
  color: #93aabd;
}

.tenant-chat__message {
  border-color: rgb(165 198 219 / 15%);
  border-radius: 17px 17px 17px 5px;
  background: rgb(71 96 119 / 37%);
}

.tenant-chat__message--mine {
  border-color: rgb(74 202 211 / 32%);
  border-radius: 17px 17px 5px 17px;
  background: linear-gradient(130deg, rgb(23 173 186 / 86%), rgb(36 119 184 / 91%));
}

.tenant-chat__message p {
  color: #eff8ff;
}

.tenant-chat__message time {
  color: #9bb5c7;
}

.tenant-chat__composer {
  border-color: rgb(164 203 226 / 14%);
}

.tenant-chat__composer-footer small {
  color: #8ca2b6;
}

.tenant-empty {
  border-color: rgb(157 196 218 / 16%);
  background: linear-gradient(140deg, rgb(37 62 84 / 82%), rgb(23 43 65 / 94%));
}

.tenant-empty h3 {
  color: #e9f2fb;
}

.tenant-empty p {
  color: #95aabd;
}

.tenant-alert--error {
  border-color: rgb(255 119 117 / 24%);
  background: rgb(194 73 76 / 13%);
  color: #ffaaa7;
}

.tenant-alert--error > span {
  background: rgb(194 73 76 / 25%);
}

.tenant-alert--success {
  border-color: rgb(68 211 162 / 24%);
  background: rgb(49 186 139 / 12%);
  color: #7ce2bd;
}

.tenant-alert--success > span {
  background: rgb(49 186 139 / 22%);
}

.tenant-footer {
  color: #8299ae;
}

.tenant-footer__mark {
  border-color: rgb(157 196 218 / 18%);
  background: rgb(113 153 180 / 12%);
  color: #a6c2d4;
}

.tenant-loading,
.tenant-gate {
  color: #d1e2ef;
  background: #08192c;
}

.tenant-spinner {
  border-color: rgb(153 192 215 / 20%);
  border-top-color: #52d1dc;
}

.tenant-gate h1 {
  color: #eef7ff;
}

.tenant-gate > p:last-child {
  color: #9bb1c4;
}

.tenant-modal {
  align-items: center;
  padding: 1rem;
}

.tenant-modal__backdrop {
  background: rgb(2 10 20 / 78%);
  backdrop-filter: blur(8px);
}

.tenant-modal__card {
  width: min(100%, 400px);
  padding: 1.4rem;
  border: 1px solid rgb(102 211 222 / 25%);
  border-radius: 25px;
  background: linear-gradient(145deg, #17344d, #0d2238);
  box-shadow: 0 24px 70px rgb(0 0 0 / 42%);
}

.tenant-modal__close {
  border: 1px solid rgb(162 198 218 / 15%);
  background: rgb(147 180 201 / 12%);
  color: #c2d6e5;
}

.tenant-modal__icon {
  border: 1px solid rgb(89 211 218 / 28%);
  background: rgb(41 169 186 / 13%);
  color: #70dce3;
}

.tenant-modal__card h2 {
  color: #f2f8ff;
}

.tenant-modal__amount {
  color: #c2d5e4;
}

.tenant-modal__fallback {
  background: rgb(8 26 44 / 55%);
  color: #b1c3d1;
}

.tenant-modal__hint {
  color: #91a9bb;
}

@media (max-width: 370px) {
  .tenant-content {
    width: calc(100% - 1.1rem);
  }

  .tenant-shortcuts {
    gap: 0.5rem;
  }

  .tenant-shortcut {
    min-height: 102px;
  }

  .tenant-shortcut__icon {
    width: 43px;
    height: 43px;
  }

  .tenant-shortcut > strong {
    font-size: 0.62rem;
  }
}

@media print {
  @page {
    margin: 16mm;
  }

  .tenant-app.is-printing-invoice {
    min-height: 0;
    padding: 0;
    background: white;
    color: #18212f;
  }

  .tenant-app.is-printing-invoice .tenant-header,
  .tenant-app.is-printing-invoice .tenant-page-header,
  .tenant-app.is-printing-invoice .tenant-alert,
  .tenant-app.is-printing-invoice .tenant-footer,
  .tenant-app.is-printing-invoice .tenant-section-heading,
  .tenant-app.is-printing-invoice .tenant-invoice:not(.is-print-target),
  .tenant-app.is-printing-invoice .tenant-invoice__qr-card,
  .tenant-app.is-printing-invoice .tenant-invoice__print-button,
  .tenant-app.is-printing-invoice .tenant-invoice .tenant-button {
    display: none !important;
  }

  .tenant-app.is-printing-invoice .tenant-content {
    width: 100%;
    margin: 0;
    padding: 0;
  }

  .tenant-app.is-printing-invoice .tenant-invoice.is-print-target {
    border: 0;
    background: white;
    box-shadow: none;
    color: #18212f;
  }

  .tenant-app.is-printing-invoice .tenant-invoice h3,
  .tenant-app.is-printing-invoice .tenant-invoice .tenant-invoice__amount strong,
  .tenant-app.is-printing-invoice .tenant-invoice .tenant-invoice__breakdown strong {
    color: #18212f;
  }

  .tenant-app.is-printing-invoice .tenant-invoice .tenant-invoice__amount {
    border: 1px solid #d5dce5;
    background: #f5f7fa;
  }

  .tenant-app.is-printing-invoice .tenant-invoice .tenant-invoice__amount span,
  .tenant-app.is-printing-invoice .tenant-invoice .tenant-invoice__footer,
  .tenant-app.is-printing-invoice .tenant-invoice .tenant-invoice__breakdown > div {
    color: #546273;
  }
}
</style>
