<script setup>
import { computed, onMounted, ref } from 'vue';
import PageHeading from '../components/PageHeading.vue';
import StatusBadge from '../components/StatusBadge.vue';
import {
  createPayment,
  confirmPayment,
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
const sendingQrPaymentId = ref(null);
const errorMessage = ref('');
const successMessage = ref('');
const createdPayment = ref(null);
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

async function loadData() {
  isLoading.value = true;
  errorMessage.value = '';
  successMessage.value = '';

  try {
    const [paymentList, invoiceList] = await Promise.all([
      listPayments(),
      listInvoices()
    ]);
    payments.value = paymentList;
    invoices.value = invoiceList;
    const unpaid =
      invoiceList.find((invoice) =>
        invoice.status !== 'paid'
      );
    if (!form.value.invoiceId && unpaid) {
      form.value.invoiceId = unpaid.id;
      form.value.amount = unpaid.totalAmount;
      form.value.currency = unpaid.currency || '';
    }
  } catch (error) {
    errorMessage.value =
      error.message || 'Unable to load payments';
  } finally {
    isLoading.value = false;
  }
}

function updateAmountFromInvoice() {
  const invoice = invoices.value.find((item) =>
    item.id === Number(form.value.invoiceId)
  );
  if (invoice) {
    form.value.amount = invoice.totalAmount;
    form.value.currency = invoice.currency || '';
  }
}

function formatAmount(amount, currency) {
  if (currency === 'USD') {
    return `USD $${(Number(amount) / 100).toFixed(2)}`;
  }
  if (currency === 'KHR') {
    return `KHR ${Number(amount).toLocaleString()}៛`;
  }
  return `${Number(amount).toLocaleString()} (currency required)`;
}

function isQrActive(payment) {
  return payment.status === 'pending' &&
    payment.qrImage &&
    (!payment.qrExpiresAt ||
      new Date(payment.qrExpiresAt).getTime() > Date.now());
}

async function submit() {
  isSubmitting.value = true;
  errorMessage.value = '';
  successMessage.value = '';
  createdPayment.value = null;

  try {
    const invoice = invoices.value.find((item) =>
      item.id === Number(form.value.invoiceId)
    );
    if (!invoice) {
      throw new Error('Select a valid invoice');
    }
    if (!invoice.currency) {
      if (!form.value.currency) {
        throw new Error('Choose USD or KHR for this invoice before payment');
      }
      await updateInvoiceCurrency(invoice.id, form.value.currency);
    }
    const result = await createPayment({
      invoiceId: Number(form.value.invoiceId),
      amount: Number(form.value.amount)
    });
    createdPayment.value = result;
    successMessage.value =
      `Payment created: ${result.providerReference}`;
    await loadData();
  } catch (error) {
    errorMessage.value =
      error.message || 'Unable to create payment';
  } finally {
    isSubmitting.value = false;
  }
}

async function confirm(payment) {
  const evidence =
    window.prompt(
      `Enter payment evidence for payment ${payment.id}:`
    );
  if (!evidence || !evidence.trim()) {
    return;
  }

  confirmingPaymentId.value = payment.id;
  errorMessage.value = '';
  successMessage.value = '';
  try {
    await confirmPayment(payment.id, evidence.trim());
    successMessage.value =
      `Payment ${payment.id} confirmed manually`;
    await loadData();
  } catch (error) {
    errorMessage.value =
      error.message || 'Unable to confirm payment';
  } finally {
    confirmingPaymentId.value = null;
  }
}

async function sendQr(payment) {
  sendingQrPaymentId.value = payment.id;
  errorMessage.value = '';
  successMessage.value = '';
  try {
    await sendPaymentQrToTenant(payment.id);
    await loadData();
    successMessage.value =
      `Payment QR sent to the tenant for invoice ${payment.invoiceId}`;
  } catch (error) {
    errorMessage.value =
      error.message || 'Unable to send payment QR to tenant';
  } finally {
    sendingQrPaymentId.value = null;
  }
}

onMounted(loadData);
</script>

<template>
  <main class="container py-5">
    <PageHeading
      eyebrow="BILLING"
      title="Payments"
      description="Create ABA PayWay QR payments and review payment activity."
    />

    <p v-if="errorMessage" class="alert alert-danger" role="alert">
      {{ errorMessage }}
    </p>
    <p v-if="successMessage" class="alert alert-success" role="status">
      {{ successMessage }}
    </p>

    <form class="card card-body mb-4" @submit.prevent="submit" novalidate>
      <h2 class="h5">Create ABA PayWay payment</h2>
      <div class="row g-3">
        <div class="col-md-6">
          <label class="form-label" for="payment-invoice">Invoice</label>
          <select
            id="payment-invoice"
            v-model="form.invoiceId"
            class="form-select"
            @change="updateAmountFromInvoice"
          >
            <option value="" disabled>Select invoice</option>
            <option
              v-for="invoice in invoices"
              :key="invoice.id"
              :value="invoice.id"
              :disabled="invoice.status === 'paid'"
            >
              {{ invoice.invoiceNumber }} -
              {{ formatAmount(invoice.totalAmount, invoice.currency) }}
            </option>
          </select>
        </div>
        <div v-if="selectedInvoice && !selectedInvoice.currency" class="col-md-6">
          <label class="form-label" for="payment-currency">Invoice currency</label>
          <select
            id="payment-currency"
            v-model="form.currency"
            class="form-select"
            required
          >
            <option value="" disabled>Choose invoice currency</option>
            <option value="USD">USD</option>
            <option value="KHR">KHR</option>
          </select>
        </div>
        <div class="col-md-6">
          <label class="form-label" for="payment-amount">
            Amount ({{ effectiveCurrency === 'USD' ? 'USD cents' : 'KHR riel' }})
          </label>
          <input
            id="payment-amount"
            v-model="form.amount"
            type="number"
            min="1"
            step="1"
            class="form-control"
          >
        </div>
      </div>
      <div class="mt-3">
        <button
          class="btn btn-primary"
          type="submit"
          :disabled="isSubmitting"
        >
          {{ isSubmitting ? 'Creating...' : 'Create payment' }}
        </button>
      </div>
    </form>

    <section
      v-if="createdPayment?.qrImage"
      class="card card-body mb-4 align-items-center text-center"
      aria-live="polite"
    >
      <h2 class="h5">Scan to pay</h2>
      <img
        :src="createdPayment.qrImage"
        alt="ABA PayWay payment QR code"
        class="img-fluid mb-3"
        style="max-width: 320px"
      >
      <p class="mb-1">
        {{ formatAmount(createdPayment.payment?.amount, createdPayment.payment?.currency) }}
      </p>
      <p class="small text-muted">Reference: {{ createdPayment.providerReference }}</p>
      <a
        v-if="createdPayment.deeplink"
        class="btn btn-outline-primary"
        :href="createdPayment.deeplink"
      >
        Open ABA mobile app
      </a>
    </section>

    <p v-if="isLoading" class="text-secondary">Loading payments...</p>
    <div v-else-if="payments.length" class="table-responsive">
      <table class="table align-middle">
        <thead>
          <tr>
            <th>Invoice ID</th>
            <th>Amount</th>
            <th>Provider</th>
            <th>Reference</th>
            <th>QR</th>
            <th>Status</th>
            <th>Receipt</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="payment in payments" :key="payment.id">
            <td>{{ payment.invoiceId }}</td>
            <td>{{ formatAmount(payment.amount, payment.currency) }}</td>
            <td>{{ payment.provider }}</td>
            <td>{{ payment.providerReference || '-' }}</td>
            <td>
              <img
                v-if="isQrActive(payment)"
                :src="payment.qrImage"
                alt="ABA PayWay payment QR code"
                width="120"
              >
              <span v-else>-</span>
            </td>
            <td>
              <StatusBadge :status="payment.status" />
            </td>
            <td>{{ payment.receiptNumber || '-' }}</td>
            <td>
              <button
                v-if="isQrActive(payment)"
                type="button"
                class="btn btn-sm btn-outline-success me-2"
                :disabled="sendingQrPaymentId === payment.id"
                @click="sendQr(payment)"
              >
                {{
                  sendingQrPaymentId === payment.id
                    ? 'Sending...'
                    : payment.qrSentAt
                      ? 'Resend QR'
                      : 'Send QR to tenant'
                }}
              </button>
              <button
                v-if="payment.status !== 'paid'"
                type="button"
                class="btn btn-sm btn-outline-primary"
                :disabled="confirmingPaymentId === payment.id"
                @click="confirm(payment)"
              >
                {{
                  confirmingPaymentId === payment.id
                    ? 'Confirming...'
                    : 'Confirm manually'
                }}
              </button>
              <span v-else class="text-muted">Confirmed</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="text-muted">No payments found.</p>
  </main>
</template>
