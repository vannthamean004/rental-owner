<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import PageHeading from '../components/PageHeading.vue';
import StyledSelect from '../components/StyledSelect.vue';
import {
  checkPaymentStatus,
  createPayment,
  confirmPayment,
  refundPayment,
  listPayments,
  sendPaymentQrToTenant
} from '../services/payment-api.js';
import {
  listInvoices,
  updateInvoiceCurrency
} from '../services/invoice-api.js';

const payments = ref([]);
const invoices = ref([]);
const isLoading = ref(true);
const isSubmitting = ref(false);
const confirmingPaymentId = ref(null);
const checkingPaymentId = ref(null);
const refundingPaymentId = ref(null);
const sendingQrPaymentId = ref(null);
const errorMessage = ref('');
const errorTitle = ref('Something went wrong');
const errorType = ref('error');
const successMessage = ref('');
const createdPayment = ref(null);
const selectedQrPayment = ref(null);
const searchQuery = ref('');
const statusFilter = ref('all');
const statusMenuOpen = ref(false);
const currentPage = ref(1);
const pageSize = 10;
let refreshTimer = null;
const form = ref({
  invoiceId: '',
  amount: '',
  currency: ''
});

const selectedInvoice = computed(() =>
  invoices.value.find((invoice) =>
    invoice.id === Number(form.value.invoiceId)
  )
);

const effectiveCurrency = computed(() =>
  selectedInvoice.value?.currency || form.value.currency
);

const invoiceSelectOptions = computed(() =>
  invoices.value.map((invoice) => ({
    value: invoice.id,
    label: invoiceLabel(invoice),
    disabled: invoice.status === 'paid'
  }))
);

const currencySelectOptions = [
  { value: 'USD', label: 'USD - US Dollar' },
  { value: 'KHR', label: 'KHR - Cambodian Riel' }
];

const collectedByCurrency = computed(() => {
  const totals = new Map();
  for (const payment of payments.value) {
    if (payment.status !== 'paid') continue;
    const currency =
      payment.currency ||
      invoices.value.find((invoice) => invoice.id === payment.invoiceId)?.currency ||
      null;
    const key = currency || 'UNKNOWN';
    totals.set(key, (totals.get(key) || 0) + Number(payment.amount || 0));
  }
  return [...totals.entries()].map(([currency, total]) => ({
    currency: currency === 'UNKNOWN' ? null : currency,
    total
  }));
});

const pendingCount = computed(() =>
  payments.value.filter((payment) =>
    ['pending', 'processing'].includes(payment.status)
  ).length
);

const confirmedCount = computed(() =>
  payments.value.filter((payment) => payment.status === 'paid').length
);

const filteredPayments = computed(() => {
  const query = searchQuery.value.trim().toLowerCase();
  return payments.value.filter((payment) => {
    if (
      statusFilter.value !== 'all' &&
      payment.status !== statusFilter.value
    ) {
      return false;
    }
    if (!query) return true;
    const invoice = invoices.value.find(
      (item) => item.id === payment.invoiceId
    );
    return [
      invoice?.invoiceNumber,
      payment.invoiceId,
      payment.provider,
      payment.providerReference,
      payment.receiptNumber,
      payment.status
    ].some((value) => String(value || '').toLowerCase().includes(query));
  });
});

const pageCount = computed(() =>
  Math.max(1, Math.ceil(filteredPayments.value.length / pageSize))
);

const paginatedPayments = computed(() => {
  const start = (currentPage.value - 1) * pageSize;
  return filteredPayments.value.slice(start, start + pageSize);
});

const pageStart = computed(() =>
  filteredPayments.value.length
    ? (currentPage.value - 1) * pageSize + 1
    : 0
);

const pageEnd = computed(() =>
  Math.min(currentPage.value * pageSize, filteredPayments.value.length)
);

watch([searchQuery, statusFilter], () => {
  currentPage.value = 1;
});

const statusOptions = [
  { value: 'all', label: 'All', color: '#7256df' },
  { value: 'pending', label: 'Pending', color: '#d18a16' },
  { value: 'processing', label: 'Processing', color: '#4f78c9' },
  { value: 'paid', label: 'Confirmed', color: '#269b78' },
  { value: 'failed', label: 'Failed', color: '#df5b67' },
  { value: 'cancelled', label: 'Cancelled', color: '#87909f' },
  { value: 'refunded', label: 'Refunded', color: '#7256df' }
];

const selectedStatusOption = computed(() =>
  statusOptions.find((option) => option.value === statusFilter.value)
    || statusOptions[0]
);

function selectStatus(value) {
  statusFilter.value = value;
  statusMenuOpen.value = false;
}

watch(pageCount, (count) => {
  if (currentPage.value > count) currentPage.value = count;
});

function stopRefreshPolling() {
  if (!refreshTimer) return;
  window.clearInterval(refreshTimer);
  refreshTimer = null;
}

async function loadData({ quiet = false } = {}) {
  if (!quiet) isLoading.value = true;
  clearError();
  try {
    const [paymentList, invoiceList] = await Promise.all([
      listPayments(),
      listInvoices()
    ]);
    payments.value = paymentList;
    invoices.value = invoiceList;
    const unpaid = invoiceList.find((invoice) =>
      invoice.status !== 'paid'
    );
    if (!form.value.invoiceId && unpaid) {
      form.value.invoiceId = unpaid.id;
      form.value.amount = displayInvoiceAmount(
        unpaid.totalAmount,
        unpaid.currency
      );
      form.value.currency = unpaid.currency || '';
    }
  } catch (error) {
    errorMessage.value = error.message || 'Unable to load payments';
    if (error.status === 401 || error.code === 'AUTH_REQUIRED') {
      stopRefreshPolling();
    }
  } finally {
    if (!quiet) isLoading.value = false;
  }
}

function displayInvoiceAmount(amount, currency) {
  return currency === 'USD'
    ? (Number(amount) / 100).toFixed(2)
    : String(Number(amount || 0));
}

function updateAmountFromInvoice() {
  const invoice = invoices.value.find((item) =>
    item.id === Number(form.value.invoiceId)
  );
  if (!invoice) return;
  form.value.amount = displayInvoiceAmount(
    invoice.totalAmount,
    invoice.currency || form.value.currency
  );
  if (invoice.currency) form.value.currency = invoice.currency;
}

function formatAmount(amount, currency) {
  if (currency === 'USD') {
    return `USD ${new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD'
    }).format(Number(amount) / 100)}`;
  }
  if (currency === 'KHR') {
    return `KHR ${new Intl.NumberFormat('en-US', {
      maximumFractionDigits: 0
    }).format(Number(amount))}៛`;
  }
  return `${Number(amount).toLocaleString()} (currency required)`;
}

function invoiceForPayment(payment) {
  return invoices.value.find((invoice) =>
    invoice.id === payment.invoiceId
  );
}

function invoiceLabel(invoice) {
  if (!invoice) return 'Invoice';
  return `${invoice.invoiceNumber} - ${formatAmount(
    invoice.totalAmount,
    invoice.currency
  )}`;
}

function paymentCurrency(payment) {
  return payment.currency || invoiceForPayment(payment)?.currency || null;
}

function isQrActive(payment) {
  return payment.status === 'pending' &&
    payment.qrImage &&
    (!payment.qrExpiresAt ||
      new Date(payment.qrExpiresAt).getTime() > Date.now());
}

function statusLabel(status) {
  const labels = {
    pending: 'Pending',
    processing: 'Processing',
    paid: 'Confirmed',
    failed: 'Failed',
    cancelled: 'Cancelled',
    refunded: 'Refunded'
  };
  return labels[status] || status;
}

function statusClass(status) {
  return `is-${status}`;
}

function providerLabel(provider) {
  return provider === 'aba-payway'
    ? 'ABA PayWay'
    : provider || '—';
}

function amountToMinorUnits(amount, currency) {
  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    throw new Error('Enter a valid payment amount');
  }
  return currency === 'USD'
    ? Math.round(numericAmount * 100)
    : Math.round(numericAmount);
}

async function submit() {
  isSubmitting.value = true;
  clearError();
  successMessage.value = '';
  createdPayment.value = null;

  try {
    const invoice = invoices.value.find((item) =>
      item.id === Number(form.value.invoiceId)
    );
    if (!invoice) {
      throw new Error('Select a valid invoice');
    }
    const currency = invoice.currency || form.value.currency;
    if (!currency) {
      throw new Error('Choose USD or KHR for this invoice before payment');
    }
    const amount = amountToMinorUnits(form.value.amount, currency);
    if (!invoice.currency) {
      await updateInvoiceCurrency(invoice.id, currency);
      invoice.currency = currency;
    }
    const result = await createPayment({
      invoiceId: Number(form.value.invoiceId),
      amount
    });
    createdPayment.value = result;
    successMessage.value =
      `Payment created: ${result.providerReference}`;
    await loadData({ quiet: true });
  } catch (error) {
    errorMessage.value = error.message || 'Unable to create payment';
  } finally {
    isSubmitting.value = false;
  }
}

async function confirm(payment) {
  const evidence = window.prompt(
    `Enter payment evidence for payment ${payment.id}:`
  );
  if (!evidence || !evidence.trim()) return;

  confirmingPaymentId.value = payment.id;
  clearError();
  successMessage.value = '';
  try {
    await confirmPayment(payment.id, evidence.trim());
    successMessage.value = `Payment ${payment.id} confirmed manually`;
    await loadData({ quiet: true });
  } catch (error) {
    errorMessage.value = error.message || 'Unable to confirm payment';
  } finally {
    confirmingPaymentId.value = null;
  }
}

async function checkStatus(payment) {
  checkingPaymentId.value = payment.id;
  clearError();
  successMessage.value = '';
  try {
    const result = await checkPaymentStatus(payment.id);
    await loadData({ quiet: true });
    const providerStatus = result.providerStatus;
    if (providerStatus === 'APPROVED') {
      successMessage.value =
        'PayWay confirmed this payment. The invoice is now paid.';
    } else if (providerStatus === 'PENDING') {
      successMessage.value =
        'PayWay returned Pending. The payment is not confirmed yet.';
    } else {
      successMessage.value =
        `PayWay returned ${providerStatus}.`;
    }
  } catch (error) {
    errorTitle.value = 'Payment status unavailable';
    errorType.value = 'warning';
    errorMessage.value =
      "We couldn't verify this payment with PayWay. Its status has not been changed. Please try again later.";
  } finally {
    checkingPaymentId.value = null;
  }
}

function clearError() {
  errorMessage.value = '';
  errorTitle.value = 'Something went wrong';
  errorType.value = 'error';
}

function dismissError() {
  clearError();
}

async function refund(payment) {
  const evidence = window.prompt(
    `Enter refund/reversal evidence for payment ${payment.id}:`
  );
  if (!evidence || !evidence.trim()) return;
  refundingPaymentId.value = payment.id;
  clearError();
  successMessage.value = '';
  try {
    await refundPayment(payment.id, evidence.trim());
    successMessage.value =
      'Payment reversed as Refunded. It will no longer count as collected.';
    await loadData({ quiet: true });
  } catch (error) {
    errorMessage.value =
      error.message || 'Unable to reverse payment';
  } finally {
    refundingPaymentId.value = null;
  }
}

async function sendQr(payment) {
  sendingQrPaymentId.value = payment.id;
  clearError();
  successMessage.value = '';
  try {
    await sendPaymentQrToTenant(payment.id);
    await loadData({ quiet: true });
    selectedQrPayment.value =
      payments.value.find((item) => item.id === payment.id) || payment;
    successMessage.value =
      `Payment QR sent to the tenant for invoice ${payment.invoiceId}`;
  } catch (error) {
    errorMessage.value =
      error.message || 'Unable to send payment QR to tenant';
  } finally {
    sendingQrPaymentId.value = null;
  }
}

onMounted(() => {
  void loadData();
  refreshTimer = window.setInterval(
    () => void loadData({ quiet: true }),
    30000
  );
});

onUnmounted(() => {
  stopRefreshPolling();
});
</script>

<template>
  <main class="container py-5 payments-page">
    <PageHeading
      eyebrow="BILLING"
      title="Payments"
      description="Create ABA PayWay QR payments and review payment activity."
    />

    <aside
      v-if="errorMessage"
      class="payments-notification"
      :class="`is-${errorType}`"
      role="alert"
      aria-live="assertive"
    >
      <span class="payments-notification__icon" aria-hidden="true">
        !
      </span>
      <div class="payments-notification__content">
        <strong>{{ errorTitle }}</strong>
        <p>{{ errorMessage }}</p>
      </div>
      <button
        type="button"
        aria-label="Dismiss notification"
        @click="dismissError"
      >
        ×
      </button>
    </aside>
    <p v-if="successMessage" class="alert alert-success" role="status">
      {{ successMessage }}
    </p>

    <section v-if="!isLoading" class="payments-summary" aria-label="Payment summary">
      <article class="payments-summary__card is-collected">
        <span class="payments-summary__icon" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="9" />
            <path d="M15 8.5c-.7-.6-1.6-.9-2.7-.9-1.5 0-2.5.7-2.5 1.8 0 2.8 5.4 1.1 5.4 4 0 1.2-1.1 2-2.8 2-1.1 0-2.1-.3-3-.9M12 5.7v12.6" />
          </svg>
        </span>
        <div class="payments-summary__copy">
          <span>Total Collected</span>
          <div class="payments-summary__collected">
            <strong
              v-for="item in collectedByCurrency"
              :key="item.currency || 'unknown'"
            >
              {{ item.currency ? formatAmount(item.total, item.currency) : formatAmount(item.total, null) }}
            </strong>
            <strong v-if="!collectedByCurrency.length">$0.00</strong>
          </div>
          <small>Confirmed payment total</small>
        </div>
        <span class="payments-summary__badge" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d="m4 15 5-5 4 3 7-7M15 6h5v5" />
          </svg>
        </span>
      </article>
      <article class="payments-summary__card is-pending">
        <span class="payments-summary__icon" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
          </svg>
        </span>
        <div class="payments-summary__copy">
          <span>Pending Payments</span>
          <strong>{{ pendingCount }} Pending</strong>
          <small>Awaiting confirmation</small>
        </div>
        <span class="payments-summary__count is-pending">{{ pendingCount }} Pending</span>
      </article>
      <article class="payments-summary__card is-confirmed">
        <span class="payments-summary__icon" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d="M12 3 20 6v5c0 5-3.4 8.3-8 10-4.6-1.7-8-5-8-10V6l8-3Z" />
            <path d="m8.5 12 2.2 2.2 4.8-4.8" />
          </svg>
        </span>
        <div class="payments-summary__copy">
          <span>Confirmed</span>
          <strong>{{ confirmedCount }} Payments</strong>
          <small>Successfully collected</small>
        </div>
        <span class="payments-summary__count is-confirmed">
          {{ confirmedCount }} Payments
        </span>
      </article>
    </section>

    <p v-if="isLoading" class="text-secondary">Loading payments...</p>

    <form
      v-else
      class="payments-create-card"
      @submit.prevent="submit"
    >
      <h2>Create ABA PayWay payment</h2>
      <div
        class="payments-create-fields"
        :class="{
          'has-currency': selectedInvoice && !selectedInvoice.currency
        }"
      >
        <label
          class="payments-field payments-field--invoice"
          for="payment-invoice"
        >
          <span>Invoice</span>
          <StyledSelect
            id="payment-invoice"
            v-model="form.invoiceId"
            label="Invoice"
            :placeholder="invoices.length ? 'Select invoice' : 'No invoices available'"
            :options="[
              { value: '', label: 'Select invoice', disabled: true },
              ...invoiceSelectOptions
            ]"
            @change="updateAmountFromInvoice"
          />
        </label>

        <label
          v-if="selectedInvoice && !selectedInvoice.currency"
          class="payments-field payments-field--currency"
          for="payment-currency"
        >
          <span>Currency</span>
          <StyledSelect
            id="payment-currency"
            v-model="form.currency"
            label="Currency"
            placeholder="Choose currency"
            :options="[
              { value: '', label: 'Choose currency', disabled: true },
              ...currencySelectOptions
            ]"
            @change="updateAmountFromInvoice"
          />
        </label>

        <label class="payments-field payments-field--amount" for="payment-amount">
          <span>Amount ({{ effectiveCurrency || 'USD / KHR' }})</span>
          <span class="payments-amount-input">
            <span>{{ effectiveCurrency === 'KHR' ? '៛' : '$' }}</span>
            <input
              id="payment-amount"
              v-model="form.amount"
              type="number"
              min="0.01"
              :step="effectiveCurrency === 'KHR' ? '1' : '0.01'"
              required
            >
          </span>
        </label>

        <button
          class="payments-primary-button payments-create-fields__submit"
          type="submit"
          :disabled="isSubmitting || !invoices.some((invoice) => invoice.status !== 'paid')"
        >
          {{ isSubmitting ? 'Creating...' : 'Create payment' }}
        </button>
      </div>
    </form>

    <section
      v-if="createdPayment?.qrImage"
      class="payments-created-qr"
      aria-live="polite"
    >
      <div>
        <p class="page-heading__eyebrow">PAYMENT READY</p>
        <h2>Scan to pay</h2>
        <p>
          {{ formatAmount(createdPayment.payment?.amount, createdPayment.payment?.currency) }}
        </p>
        <small>Reference: {{ createdPayment.providerReference }}</small>
        <a
          v-if="createdPayment.deeplink"
          class="payments-created-qr__link"
          :href="createdPayment.deeplink"
        >
          Open ABA mobile app
        </a>
      </div>
      <img
        :src="createdPayment.qrImage"
        alt="ABA PayWay payment QR code"
      >
    </section>

    <section v-if="!isLoading" class="payments-table-card">
      <div class="payments-table-heading">
        <h2>Payments</h2>
        <div class="payments-toolbar">
          <label class="payments-search">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="10.8" cy="10.8" r="6.8" />
              <path d="m16 16 4 4" />
            </svg>
            <span class="visually-hidden">Search payments</span>
            <input
              v-model="searchQuery"
              aria-label="Search payments"
              type="search"
              placeholder="Search reference or invoice..."
            >
          </label>
          <div class="payments-status-filter">
            <span>Status:</span>
            <div class="payments-status-select">
              <button
                type="button"
                class="payments-status-select__trigger"
                aria-label="Filter payments by status"
                aria-haspopup="listbox"
                :aria-expanded="statusMenuOpen"
                @click="statusMenuOpen = !statusMenuOpen"
              >
                <span
                  class="payments-status-select__dot"
                  :style="{ backgroundColor: selectedStatusOption.color }"
                  aria-hidden="true"
                ></span>
                <span>{{ selectedStatusOption.label }}</span>
                <svg
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  :class="{ 'is-open': statusMenuOpen }"
                >
                  <path d="m7 10 5 5 5-5" />
                </svg>
              </button>
              <div
                v-if="statusMenuOpen"
                class="payments-status-select__menu"
                role="listbox"
                aria-label="Payment status"
              >
                <button
                  v-for="option in statusOptions"
                  :key="option.value"
                  type="button"
                  role="option"
                  :aria-selected="statusFilter === option.value"
                  class="payments-status-select__option"
                  :class="{ 'is-selected': statusFilter === option.value }"
                  @click="selectStatus(option.value)"
                >
                  <span
                    class="payments-status-select__dot"
                    :style="{ backgroundColor: option.color }"
                    aria-hidden="true"
                  ></span>
                  <span>{{ option.label }}</span>
                  <svg
                    v-if="statusFilter === option.value"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path d="m5 12 4 4 10-10" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div v-if="paginatedPayments.length" class="payments-table-wrap">
        <table class="payments-table">
          <thead>
            <tr>
              <th scope="col">Invoice</th>
              <th scope="col">Amount</th>
              <th scope="col">Provider</th>
              <th scope="col">Reference</th>
              <th scope="col">QR</th>
              <th scope="col">Status</th>
              <th scope="col">Receipt</th>
              <th scope="col">Action</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="payment in paginatedPayments" :key="payment.id">
              <td class="payments-invoice-cell">
                {{ invoiceForPayment(payment)?.invoiceNumber || `INV-${payment.invoiceId}` }}
              </td>
              <td>{{ formatAmount(payment.amount, paymentCurrency(payment)) }}</td>
              <td>
                <span class="payments-provider">
                  {{ providerLabel(payment.provider) }}
                </span>
              </td>
              <td class="payments-reference">
                {{ payment.providerReference || '—' }}
              </td>
              <td>
                <button
                  v-if="payment.qrImage"
                  class="payments-qr-button"
                  type="button"
                  @click="selectedQrPayment = payment"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <rect x="3" y="3" width="7" height="7" rx="1" />
                    <rect x="14" y="3" width="7" height="7" rx="1" />
                    <rect x="3" y="14" width="7" height="7" rx="1" />
                    <path d="M14 14h3v3h-3zm5 0h2v2m-7 3h3m2-2v4h3" />
                  </svg>
                  View QR
                </button>
                <span v-else class="payments-muted">—</span>
              </td>
              <td>
                <span
                  class="payments-status"
                  :class="statusClass(payment.status)"
                >
                  {{ statusLabel(payment.status) }}
                </span>
              </td>
              <td>
                <span v-if="payment.receiptNumber" class="payments-receipt">
                  {{ payment.receiptNumber }}
                </span>
                <span v-else class="payments-muted">—</span>
              </td>
              <td>
                <div v-if="payment.status !== 'paid'" class="payments-actions">
                  <button
                    class="payments-confirm-button"
                    type="button"
                    :disabled="checkingPaymentId === payment.id"
                    @click="checkStatus(payment)"
                  >
                    {{ checkingPaymentId === payment.id
                      ? 'Checking...'
                      : 'Check PayWay' }}
                  </button>
                  <button
                    class="payments-confirm-button"
                    type="button"
                    :disabled="confirmingPaymentId === payment.id"
                    @click="confirm(payment)"
                  >
                    {{
                      confirmingPaymentId === payment.id
                        ? 'Confirming...'
                        : 'Confirm manually'
                    }}
                  </button>
                </div>
                <button
                  v-else
                  class="payments-confirm-button"
                  type="button"
                  :disabled="refundingPaymentId === payment.id"
                  @click="refund(payment)"
                >
                  {{
                    refundingPaymentId === payment.id
                      ? 'Reversing...'
                      : 'Refund / Reversal'
                  }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="payments-empty">
        <strong>{{ payments.length ? 'No matching payments' : 'No payments found' }}</strong>
        <span>
          {{ payments.length ? 'Try another search or status filter.' : 'Payments will appear here after they are created.' }}
        </span>
      </div>

      <footer class="payments-table-footer">
        <span>
          Showing {{ pageStart }}–{{ pageEnd }} of
          {{ filteredPayments.length }} payments
        </span>
        <nav class="payments-pagination" aria-label="Payments pages">
          <button
            type="button"
            aria-label="Previous page"
            :disabled="currentPage <= 1"
            @click="currentPage -= 1"
          >
            ‹
          </button>
          <span>{{ currentPage }} of {{ pageCount }}</span>
          <button
            type="button"
            aria-label="Next page"
            :disabled="currentPage >= pageCount"
            @click="currentPage += 1"
          >
            ›
          </button>
        </nav>
      </footer>
    </section>

    <div
      v-if="selectedQrPayment"
      class="payments-modal-backdrop"
      @click.self="selectedQrPayment = null"
    >
      <section
        class="payments-qr-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="payment-qr-title"
      >
        <header class="payments-qr-modal__header">
          <div>
            <p class="page-heading__eyebrow">PAYMENT QR</p>
            <h2 id="payment-qr-title">
              {{ invoiceForPayment(selectedQrPayment)?.invoiceNumber || `Invoice ${selectedQrPayment.invoiceId}` }}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close QR"
            @click="selectedQrPayment = null"
          >
            ×
          </button>
        </header>
        <p v-if="successMessage" class="payments-modal-message is-success" role="status">
          {{ successMessage }}
        </p>
        <img
          :src="selectedQrPayment.qrImage"
          alt="ABA PayWay payment QR code"
        >
        <strong>
          {{ formatAmount(selectedQrPayment.amount, paymentCurrency(selectedQrPayment)) }}
        </strong>
        <span class="payments-qr-modal__reference">
          Reference: {{ selectedQrPayment.providerReference || '—' }}
        </span>
        <p v-if="!isQrActive(selectedQrPayment)" class="payments-qr-modal__expired">
          This QR is expired or no longer active.
        </p>
        <a
          v-if="selectedQrPayment.deeplink"
          class="payments-created-qr__link"
          :href="selectedQrPayment.deeplink"
        >
          Open ABA mobile app
        </a>
        <button
          v-if="isQrActive(selectedQrPayment)"
          class="payments-confirm-button"
          type="button"
          :disabled="sendingQrPaymentId === selectedQrPayment.id"
          @click="sendQr(selectedQrPayment)"
        >
          {{
            sendingQrPaymentId === selectedQrPayment.id
              ? 'Sending...'
              : selectedQrPayment.qrSentAt
                ? 'Resend QR to tenant'
                : 'Send QR to tenant'
          }}
        </button>
      </section>
    </div>
  </main>
</template>

<style scoped>
.payments-page {
  color: #20283a;
}

.payments-notification {
  position: fixed;
  z-index: 120;
  top: 1.25rem;
  right: 1.25rem;
  display: grid;
  width: min(420px, calc(100vw - 2.5rem));
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: start;
  gap: 0.75rem;
  padding: 1rem;
  border: 1px solid #f1d89a;
  border-radius: 12px;
  background: #fffaf0;
  color: #674b13;
  box-shadow: 0 12px 36px rgb(34 43 74 / 18%);
}

.payments-notification.is-error {
  border-color: #f0c4c1;
  background: #fff7f6;
  color: #853b37;
}

.payments-notification__icon {
  display: grid;
  width: 25px;
  height: 25px;
  place-items: center;
  border-radius: 50%;
  background: #f7e8bf;
  font-size: 0.85rem;
  font-weight: 750;
}

.payments-notification.is-error .payments-notification__icon {
  background: #fbe2df;
}

.payments-notification__content {
  display: grid;
  gap: 0.25rem;
  padding-top: 0.1rem;
}

.payments-notification__content strong {
  font-size: 0.86rem;
}

.payments-notification__content p {
  margin: 0;
  color: #626d7d;
  font-size: 0.78rem;
  line-height: 1.5;
}

.payments-notification > button {
  display: grid;
  width: 27px;
  height: 27px;
  place-items: center;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #667085;
  font-size: 1.25rem;
  line-height: 1;
}

.payments-notification > button:hover {
  background: rgb(32 40 58 / 7%);
}

.payments-summary {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1rem;
  margin-bottom: 1.15rem;
}

.payments-summary__card {
  display: flex;
  min-height: 82px;
  align-items: center;
  gap: 0.75rem;
  padding: 0.9rem 1rem;
  border: 1px solid #e3e7ed;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 5px 16px rgb(34 43 74 / 4%);
}

.payments-summary__icon {
  display: grid;
  width: 38px;
  height: 38px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 10px;
}

.payments-summary__icon svg,
.payments-summary__badge svg {
  width: 20px;
  height: 20px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.7;
}

.is-collected .payments-summary__icon {
  color: #218c69;
  background: #ddf7e9;
}

.is-pending .payments-summary__icon {
  color: #a87520;
  background: #fff1c8;
}

.is-confirmed .payments-summary__icon {
  color: #356ba7;
  background: #e2efff;
}

.payments-summary__copy {
  display: grid;
  min-width: 0;
  flex: 1;
  gap: 0.18rem;
}

.payments-summary__copy > span {
  color: #697386;
  font-size: 0.72rem;
}

.payments-summary__copy > strong,
.payments-summary__collected strong {
  color: #171d2a;
  font-size: 1.05rem;
  font-weight: 720;
  line-height: 1.2;
}

.payments-summary__copy > small {
  color: #8992a1;
  font-size: 0.64rem;
}

.payments-summary__collected {
  display: grid;
  gap: 0.12rem;
}

.payments-summary__collected strong {
  font-size: 0.93rem;
}

.payments-summary__badge,
.payments-summary__count {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  padding: 0.3rem 0.5rem;
  border: 1px solid #e5e8ed;
  border-radius: 999px;
  color: #697386;
  background: #f8f9fb;
  font-size: 0.61rem;
  white-space: nowrap;
}

.payments-summary__badge svg {
  width: 15px;
  height: 15px;
}

.payments-summary__count.is-pending {
  border-color: #f5e5ad;
  color: #8c6115;
  background: #fff8df;
}

.payments-summary__count.is-confirmed {
  border-color: #d3e2f4;
  color: #416ca7;
  background: #f0f6ff;
}

.payments-create-card,
.payments-table-card,
.payments-created-qr {
  border: 1px solid #e1e6ed;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 6px 20px rgb(34 43 74 / 4%);
}

.payments-create-card {
  margin-bottom: 1.15rem;
  padding: 1rem var(--workspace-card-inset) 1.1rem;
}

.payments-create-card h2,
.payments-table-heading h2 {
  margin: 0;
  color: #20283a;
  font-size: 0.95rem;
  font-weight: 700;
}

.payments-create-fields {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 0.9fr) auto;
  grid-template-areas: "invoice amount submit";
  align-items: end;
  gap: 0.7rem;
  margin-top: 0.8rem;
}

.payments-create-fields.has-currency {
  grid-template-columns:
    minmax(0, 1.2fr)
    minmax(105px, 0.55fr)
    minmax(0, 0.9fr)
    auto;
  grid-template-areas: "invoice currency amount submit";
}

.payments-field {
  display: grid;
  min-width: 0;
  gap: 0.35rem;
}

.payments-field--invoice {
  grid-area: invoice;
}

.payments-field--currency {
  grid-area: currency;
}

.payments-field--amount {
  grid-area: amount;
}

.payments-create-fields__submit {
  grid-area: submit;
}

.payments-field > span:first-child {
  color: #4a5568;
  font-size: 0.69rem;
  font-weight: 600;
}

.payments-field :deep(.styled-select__trigger) {
  height: 36px;
  min-height: 36px;
  padding-top: 0;
  padding-bottom: 0;
  border-color: #d6dce5;
  border-radius: 7px;
  font-size: 0.72rem;
}

.payments-field select,
.payments-amount-input {
  width: 100%;
  height: 36px;
  border: 1px solid #d6dce5;
  border-radius: 7px;
  background: #fff;
  color: #30394a;
  font-size: 0.72rem;
}

.payments-field select {
  min-width: 0;
  padding: 0 0.65rem;
}

.payments-amount-input {
  display: flex;
  align-items: center;
  overflow: hidden;
}

.payments-amount-input > span {
  display: grid;
  height: 100%;
  min-width: 32px;
  place-items: center;
  border-right: 1px solid #d6dce5;
  background: #f8f9fb;
  color: #6a7485;
}

.payments-amount-input input {
  width: 100%;
  min-width: 0;
  height: 100%;
  padding: 0 0.6rem;
  border: 0;
  outline: 0;
  color: #30394a;
  font-size: 0.72rem;
}

.payments-primary-button {
  display: inline-flex;
  min-height: 36px;
  align-items: center;
  justify-content: center;
  padding: 0.45rem 0.85rem;
  border: 1px solid #5b5fe8;
  border-radius: 7px;
  background: #5b5fe8;
  color: #fff;
  font-size: 0.7rem;
  font-weight: 650;
  white-space: nowrap;
}

.payments-primary-button:hover:not(:disabled) {
  border-color: #484cd0;
  background: #484cd0;
}

.payments-primary-button:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.payments-created-qr {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1.15rem;
  padding: 1rem var(--workspace-card-inset);
}

.payments-created-qr h2 {
  margin: 0 0 0.45rem;
  font-size: 1rem;
}

.payments-created-qr p {
  margin: 0 0 0.3rem;
  color: #414c60;
  font-size: 0.82rem;
}

.payments-created-qr small {
  color: #788397;
  font-size: 0.68rem;
}

.payments-created-qr > img {
  width: 120px;
  height: 120px;
  object-fit: contain;
}

.payments-created-qr__link {
  display: inline-flex;
  width: fit-content;
  margin-top: 0.65rem;
  color: #565bd7;
  font-size: 0.72rem;
  font-weight: 650;
  text-decoration: none;
}

.payments-created-qr__link:hover {
  text-decoration: underline;
}

.payments-table-card {
  overflow: hidden;
}

.payments-table-heading {
  display: flex;
  min-height: 76px;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.8rem var(--workspace-card-inset);
}

.payments-toolbar {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}

.payments-search,
.payments-status-filter {
  display: flex;
  height: 33px;
  align-items: center;
  gap: 0.4rem;
  padding: 0 0.6rem;
  border: 1px solid #d9dee7;
  border-radius: 7px;
  background: #fff;
  color: #697386;
  font-size: 0.68rem;
}

.payments-search {
  width: 225px;
}

.payments-search svg {
  width: 15px;
  height: 15px;
  flex: 0 0 auto;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.7;
}

.payments-search input {
  width: 100%;
  min-width: 0;
  border: 0;
  outline: 0;
  color: #30394a;
  font-size: 0.68rem;
}

.payments-status-filter select {
  display: none;
}

.payments-status-select {
  position: relative;
  min-width: 118px;
}

.payments-status-select__trigger {
  display: flex;
  width: 100%;
  height: 31px;
  align-items: center;
  gap: 0.42rem;
  border: 0;
  outline: 0;
  background: transparent;
  color: #30394a;
  font-size: 0.68rem;
  text-align: left;
  cursor: pointer;
}

.payments-status-select__trigger > svg {
  width: 13px;
  height: 13px;
  margin-left: auto;
  fill: none;
  stroke: #667185;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.8;
  transition: transform 0.16s ease;
}

.payments-status-select__trigger > svg.is-open {
  transform: rotate(180deg);
}

.payments-status-select__dot {
  width: 9px;
  height: 9px;
  flex: 0 0 9px;
  border-radius: 50%;
  box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.8);
}

.payments-status-select__menu {
  position: absolute;
  z-index: 30;
  top: calc(100% + 9px);
  right: 0;
  width: 210px;
  overflow: hidden;
  padding: 0.35rem;
  border: 1px solid #e2e5ec;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 14px 34px rgba(55, 64, 85, 0.18);
}

.payments-status-select__option {
  display: grid;
  width: 100%;
  min-height: 42px;
  grid-template-columns: 10px 1fr 16px;
  align-items: center;
  gap: 0.72rem;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #30394a;
  font-size: 0.82rem;
  text-align: left;
  cursor: pointer;
}

.payments-status-select__option:hover,
.payments-status-select__option.is-selected {
  background: #f6f7fb;
}

.payments-status-select__option > svg {
  width: 15px;
  height: 15px;
  fill: none;
  stroke: #7256df;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 2.2;
}

.payments-table-wrap {
  width: 100%;
  overflow-x: auto;
}

.payments-table {
  width: 100%;
  min-width: 900px;
  border-collapse: separate;
  border-spacing: 0;
  color: #30394a;
  font-size: 0.68rem;
}

.payments-table th {
  height: 34px;
  padding: 0.5rem var(--workspace-card-inset);
  border-top: 1px solid #e8ebf0;
  border-bottom: 1px solid #e4e8ee;
  background: #fafbfc;
  color: #596273;
  font-size: 0.61rem;
  font-weight: 650;
  text-align: left;
  text-transform: uppercase;
  white-space: nowrap;
}

.payments-table td {
  min-height: 49px;
  padding: 0.55rem var(--workspace-card-inset);
  border-bottom: 1px solid #e9ecf1;
  vertical-align: middle;
}

.payments-table tbody tr:last-child td {
  border-bottom: 0;
}

.payments-invoice-cell {
  font-weight: 600;
  white-space: nowrap;
}

.payments-provider {
  display: inline-flex;
  padding: 0.2rem 0.45rem;
  border: 1px solid #e2e6ec;
  border-radius: 999px;
  background: #f9fafb;
  color: #475266;
  font-size: 0.61rem;
  white-space: nowrap;
}

.payments-reference {
  max-width: 225px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.payments-qr-button,
.payments-confirm-button {
  display: inline-flex;
  min-height: 27px;
  align-items: center;
  justify-content: center;
  gap: 0.28rem;
  padding: 0.28rem 0.48rem;
  border: 1px solid #d8dee8;
  border-radius: 6px;
  background: #fff;
  color: #30394a;
  font-size: 0.62rem;
  white-space: nowrap;
}

.payments-qr-button:hover,
.payments-confirm-button:hover:not(:disabled) {
  border-color: #c1c3ed;
  background: #fafaff;
}

.payments-qr-button svg {
  width: 13px;
  height: 13px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.5;
}

.payments-status {
  display: inline-flex;
  align-items: center;
  padding: 0.24rem 0.5rem;
  border-radius: 999px;
  background: #f1f3f6;
  color: #5e6878;
  font-size: 0.61rem;
  white-space: nowrap;
}

.payments-status.is-pending {
  background: #fff3d3;
  color: #8e651b;
}

.payments-status.is-processing {
  background: #eaf1ff;
  color: #416ca7;
}

.payments-status.is-paid {
  background: #def6e8;
  color: #267c52;
}

.payments-status.is-failed,
.payments-status.is-cancelled {
  background: #fde9e8;
  color: #a94843;
}

.payments-status.is-refunded {
  background: #f0eafa;
  color: #7653a7;
}

.payments-receipt {
  color: #4f5b6d;
  white-space: nowrap;
}

.payments-muted,
.payments-confirmed-label {
  color: #8a93a2;
}

.payments-confirmed-label {
  font-size: 0.66rem;
}

.payments-confirm-button {
  border-color: #d5dbe5;
  font-weight: 600;
}

.payments-actions {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.payments-confirm-button:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.payments-empty {
  display: grid;
  min-height: 150px;
  align-content: center;
  justify-items: center;
  gap: 0.35rem;
  color: #778198;
  font-size: 0.76rem;
}

.payments-empty strong {
  color: #30394a;
  font-size: 0.85rem;
}

.payments-table-footer {
  display: flex;
  min-height: 48px;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.6rem var(--workspace-card-inset);
  border-top: 1px solid #e9ecf1;
  color: #707a8a;
  font-size: 0.67rem;
}

.payments-pagination {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  color: #30394a;
}

.payments-pagination button {
  display: grid;
  width: 26px;
  height: 26px;
  place-items: center;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: #616d7e;
  font-size: 1.2rem;
}

.payments-pagination button:disabled {
  color: #c0c5ce;
  cursor: not-allowed;
}

.payments-modal-backdrop {
  position: fixed;
  z-index: 100;
  inset: 0;
  display: grid;
  overflow-y: auto;
  padding: 1rem;
  place-items: center;
  background: rgb(17 24 39 / 46%);
}

.payments-qr-modal {
  display: grid;
  width: min(100%, 380px);
  justify-items: center;
  gap: 0.55rem;
  padding: 1.25rem;
  border: 1px solid #e7eaf0;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 24px 70px rgb(17 24 39 / 24%);
}

.payments-qr-modal__header {
  display: flex;
  width: 100%;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
}

.payments-qr-modal__header .page-heading__eyebrow {
  margin: 0 0 0.3rem;
  color: #5b5fe8;
  font-size: 0.6rem;
  font-weight: 750;
  letter-spacing: 0.1em;
}

.payments-qr-modal__header h2 {
  margin: 0;
  color: #20283a;
  font-size: 0.95rem;
}

.payments-qr-modal__header > button {
  width: 29px;
  height: 29px;
  border: 0;
  border-radius: 7px;
  background: #f1f3f7;
  color: #556174;
  font-size: 1.15rem;
}

.payments-qr-modal > img {
  width: 240px;
  max-width: 100%;
  aspect-ratio: 1;
  object-fit: contain;
}

.payments-qr-modal > strong {
  color: #20283a;
  font-size: 0.9rem;
}

.payments-qr-modal__reference {
  color: #768195;
  font-size: 0.68rem;
  overflow-wrap: anywhere;
  text-align: center;
}

.payments-qr-modal__expired {
  margin: 0.25rem 0;
  color: #a94843;
  font-size: 0.69rem;
}

.payments-modal-message {
  width: 100%;
  margin: 0.2rem 0;
  padding: 0.55rem 0.7rem;
  border-radius: 7px;
  font-size: 0.69rem;
}

.payments-modal-message.is-error {
  background: #fff0ef;
  color: #a33f39;
}

.payments-modal-message.is-success {
  background: #eaf8ef;
  color: #267c52;
}

@media (max-width: 900px) {
  .payments-summary {
    grid-template-columns: 1fr;
  }

  .payments-summary__card {
    min-height: 72px;
  }

  .payments-create-fields {
    grid-template-columns: minmax(0, 1fr) minmax(120px, 0.7fr);
    grid-template-areas:
      "invoice amount"
      "submit submit";
  }

  .payments-create-fields.has-currency {
    grid-template-areas:
      "invoice invoice"
      "currency amount"
      "submit submit";
  }
}

@media (max-width: 600px) {
  .payments-summary__count {
    display: none;
  }

  .payments-create-fields {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas:
      "invoice"
      "currency"
      "amount"
      "submit";
  }

  .payments-table-heading {
    align-items: flex-start;
    flex-direction: column;
    padding: 0.9rem var(--workspace-card-inset);
  }

  .payments-toolbar {
    width: 100%;
    flex-wrap: wrap;
  }

  .payments-search {
    width: 100%;
  }

  .payments-status-filter {
    width: fit-content;
  }

  .payments-table-footer {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
