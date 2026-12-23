<script setup>
import {
  computed,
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

const tabs = [
  { id: 'home', label: 'ទំព័រដើម', icon: '⌂' },
  { id: 'invoices', label: 'វិក្កយបត្រ', icon: '▤' },
  { id: 'payments', label: 'បង់ប្រាក់', icon: '◉' },
  { id: 'chat', label: 'ជជែកទូទៅ', icon: '✉' },
  { id: 'repairs', label: 'សំណើជួសជុល', icon: '⚒' }
];
const activeTab = ref('home');
const tenantData = ref(null);
const isLoading = ref(true);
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
  document.title = 'Rental Owner | អ្នកជួល';
  webApp?.ready?.();
  webApp?.expand?.();
  webApp?.setHeaderColor?.('#f4f6fb');
  webApp?.setBackgroundColor?.('#f4f6fb');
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
  <main class="tenant-app">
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
      <div class="tenant-app-bar" aria-label="ជំនួយការ Rental Owner">
        <strong>ជំនួយការ Rental Owner</strong>
        <div class="tenant-app-bar__actions" aria-hidden="true">
          <span>•••</span>
          <button type="button" tabindex="-1">×</button>
        </div>
      </div>
      <header class="tenant-header">
        <div class="tenant-brand">
          <span class="tenant-brand__mark" aria-hidden="true">R</span>
          <span>អង្គភាព <strong>គ្រប់គ្រងការជួល</strong></span>
          <span class="tenant-brand__tag">អ្នកជួល</span>
        </div>
        <div class="tenant-welcome">
          <div>
            <p class="tenant-eyebrow">ផ្ទាំងព័ត៌មានអ្នកជួល</p>
            <h1>សួស្តី, {{ displayName }}</h1>
            <p class="tenant-welcome__note">ព័ត៌មានបន្ទប់ និងការបង់ប្រាក់របស់អ្នក</p>
          </div>
          <span class="tenant-avatar" aria-hidden="true">
            {{ displayName.slice(0, 1) }}
          </span>
        </div>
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

        <nav class="tenant-tabs" aria-label="មុខងារ">
          <button
            v-for="tab in tabs"
            :key="tab.id"
            type="button"
            :class="{ 'is-active': activeTab === tab.id }"
            :aria-current="activeTab === tab.id ? 'page' : undefined"
            @click="activeTab = tab.id"
          >
            <span class="tenant-tabs__icon" aria-hidden="true">{{ tab.icon }}</span>
            <span>{{ tab.label }}</span>
          </button>
        </nav>

        <section v-if="activeTab === 'home'" class="tenant-section">
          <div class="tenant-summary">
            <div class="tenant-summary__copy">
              <span class="tenant-summary__label">សរុបត្រូវបង់</span>
              <strong>
                {{ totalDueCurrency
                  ? formatAmount(totalDue, totalDueCurrency)
                  : unpaidInvoices.length
                    ? 'ច្រើនរូបិយប័ណ្ណ'
                    : formatAmount(0, 'USD') }}
              </strong>
              <span class="tenant-summary__hint">
                {{ unpaidInvoices.length
                  ? `${unpaidInvoices.length} វិក្កយបត្រមិនទាន់បង់`
                  : 'អ្នកមិនមានវិក្កយបត្រមិនទាន់បង់ទេ' }}
              </span>
            </div>
            <span class="tenant-summary__icon" aria-hidden="true">✦</span>
            <div class="tenant-summary__glow"></div>
          </div>

          <div class="tenant-section-heading">
            <div>
              <p class="tenant-eyebrow">ទិដ្ឋភាពទូទៅ</p>
              <h2>ព័ត៌មានសំខាន់ៗ</h2>
            </div>
            <span class="tenant-section-heading__date">{{ formatDate(new Date()) }}</span>
          </div>

          <article v-if="tenantData?.lease" class="tenant-card tenant-lease">
            <div class="tenant-card__topline">
              <span class="tenant-card__icon tenant-card__icon--blue" aria-hidden="true">⌂</span>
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
            <span class="tenant-empty__icon" aria-hidden="true">⌂</span>
            <div>
              <h3>មិនទាន់មានកិច្ចសន្យាជួល</h3>
              <p>សូមទាក់ទងម្ចាស់ផ្ទះដើម្បីពិនិត្យព័ត៌មានកិច្ចសន្យា។</p>
            </div>
          </article>

          <div class="tenant-section-heading tenant-section-heading--compact">
            <div>
              <p class="tenant-eyebrow">ចូលប្រើរហ័ស</p>
              <h2>សេវាកម្មរហ័ស</h2>
            </div>
          </div>
          <div class="tenant-shortcuts">
            <button type="button" class="tenant-shortcut" @click="activeTab = 'invoices'">
              <span class="tenant-shortcut__icon tenant-shortcut__icon--amber" aria-hidden="true">▤</span>
              <span><strong>វិក្កយបត្រ</strong><small>ពិនិត្យនិងទូទាត់</small></span>
              <span class="tenant-shortcut__arrow" aria-hidden="true">›</span>
            </button>
            <button type="button" class="tenant-shortcut" @click="activeTab = 'repairs'">
              <span class="tenant-shortcut__icon tenant-shortcut__icon--green" aria-hidden="true">⚒</span>
              <span><strong>សំណើជួសជុល</strong><small>តាមដានបញ្ហាបន្ទប់</small></span>
              <span class="tenant-shortcut__arrow" aria-hidden="true">›</span>
            </button>
          </div>
        </section>

        <section v-else-if="activeTab === 'invoices'" class="tenant-section">
          <div class="tenant-section-heading">
            <div>
              <p class="tenant-eyebrow">វិក្កយបត្ររបស់អ្នក</p>
              <h2>វិក្កយបត្រ</h2>
            </div>
            <div class="tenant-section-heading__actions">
              <button
                type="button"
                class="tenant-button tenant-button--small"
                :disabled="isLoading"
                @click="loadData"
              >
                ធ្វើបច្ចុប្បន្នភាព
              </button>
              <span class="tenant-count">{{ tenantData?.invoices?.length || 0 }}</span>
            </div>
          </div>
          <div v-if="tenantData?.invoices?.length" class="tenant-list">
            <article
              v-for="invoice in tenantData.invoices"
              :key="invoice.id"
              class="tenant-card tenant-invoice"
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
              <p class="tenant-eyebrow">ប្រវត្តិបង់ប្រាក់</p>
              <h2>ប្រវត្តិបង់ប្រាក់</h2>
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
        </section>

        <section v-else-if="activeTab === 'chat'" class="tenant-section">
          <div class="tenant-section-heading">
            <div>
              <p class="tenant-eyebrow">ជជែកទូទៅ</p>
              <h2>ជជែកទូទៅជាមួយម្ចាស់ផ្ទះ</h2>
            </div>
            <button
              type="button"
              class="tenant-button tenant-button--small"
              :disabled="isLoadingChat"
              @click="loadChat()"
            >
              ធ្វើបច្ចុប្បន្នភាព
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
              <p class="tenant-eyebrow">MAINTENANCE REQUEST</p>
              <h2>ដាក់សំណើជួសជុល</h2>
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

.tenant-app-bar {
  position: relative;
  z-index: 5;
  display: flex;
  height: 58px;
  align-items: center;
  justify-content: space-between;
  padding: 0 0.95rem;
  border-bottom: 1px solid #edf0f5;
  background: rgba(255, 255, 255, 0.98);
  color: #1d2940;
}

.tenant-app-bar strong {
  font-size: 1.12rem;
  font-weight: 790;
  letter-spacing: -0.025em;
}

.tenant-app-bar__actions {
  display: flex;
  align-items: center;
  gap: 0.8rem;
  color: #7a8497;
  font-size: 1rem;
  letter-spacing: 0.05em;
}

.tenant-app-bar__actions button {
  width: 28px;
  height: 28px;
  border: 0;
  background: transparent;
  color: #7a8497;
  font-size: 1.55rem;
  line-height: 1;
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
</style>
