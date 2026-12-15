<script setup>
import { onMounted, ref } from 'vue';
import {
  createPayment,
  confirmPayment,
  listPayments
} from '../services/payment-api.js';
import { listInvoices } from '../services/invoice-api.js';

const payments = ref([]);
const invoices = ref([]);
const isLoading = ref(true);
const isSubmitting = ref(false);
const confirmingPaymentId = ref(null);
const errorMessage = ref('');
const successMessage = ref('');
const form = ref({
  invoiceId: '',
  amount: ''
});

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
  }
}

async function submit() {
  isSubmitting.value = true;
  errorMessage.value = '';
  successMessage.value = '';

  try {
    const result = await createPayment({
      invoiceId: Number(form.value.invoiceId),
      amount: Number(form.value.amount)
    });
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

onMounted(loadData);
</script>

<template>
  <main class="container py-5">
    <div class="d-flex align-items-center justify-content-between mb-4">
      <h1 class="h3 mb-0">Payments</h1>
      <RouterLink class="btn btn-outline-secondary" to="/dashboard">
        Dashboard
      </RouterLink>
    </div>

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
              {{ invoice.invoiceNumber }} - {{ invoice.totalAmount }} cents
            </option>
          </select>
        </div>
        <div class="col-md-6">
          <label class="form-label" for="payment-amount">Amount (cents)</label>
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

    <p v-if="isLoading" class="text-secondary">Loading payments...</p>
    <div v-else-if="payments.length" class="table-responsive">
      <table class="table align-middle">
        <thead>
          <tr>
            <th>Invoice ID</th>
            <th>Amount</th>
            <th>Provider</th>
            <th>Reference</th>
            <th>Status</th>
            <th>Receipt</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="payment in payments" :key="payment.id">
            <td>{{ payment.invoiceId }}</td>
            <td>{{ payment.amount }}</td>
            <td>{{ payment.provider }}</td>
            <td>{{ payment.providerReference || '-' }}</td>
            <td>
              <span class="badge"
                :class="{
                  'text-bg-warning':
                    payment.status === 'pending' ||
                    payment.status === 'processing',
                  'text-bg-success': payment.status === 'paid',
                  'text-bg-danger':
                    payment.status === 'failed' ||
                    payment.status === 'cancelled'
                }"
              >
                {{ payment.status }}
              </span>
            </td>
            <td>{{ payment.receiptNumber || '-' }}</td>
            <td>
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
