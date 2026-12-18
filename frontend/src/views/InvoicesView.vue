<script setup>
import { computed, nextTick, onMounted, ref } from 'vue';
import PageHeading from '../components/PageHeading.vue';
import StatusBadge from '../components/StatusBadge.vue';
import InvoicePrintout from '../components/InvoicePrintout.vue';
import {
  createInvoice,
  listInvoices
} from '../services/invoice-api.js';
import { listLeases } from '../services/lease-api.js';
import {
  listBillingPeriods
} from '../services/billing-period-api.js';
import { listTenants } from '../services/tenant-api.js';
import { listProperties } from '../services/property-api.js';
import { listBuildings } from '../services/building-api.js';
import { listUnits } from '../services/unit-api.js';
import { listMeterReadings } from '../services/meter-reading-api.js';
import { getCurrentOwner } from '../services/auth-api.js';
import { createPayment, listPayments } from '../services/payment-api.js';

const invoices = ref([]);
const leases = ref([]);
const billingPeriods = ref([]);
const isLoading = ref(true);
const isSubmitting = ref(false);
const printingInvoiceId = ref(null);
const errorMessage = ref('');
const printout = ref(null);
const form = ref({
  leaseId: '',
  billingPeriodId: '',
  invoiceNumber: '',
  currency: 'USD',
  rentAmount: '',
  waterAmount: '',
  electricityAmount: '',
  otherAmount: '',
  status: 'pending',
  dueDate: ''
});

const totalPreview = computed(() =>
  Number(form.value.rentAmount || 0) +
  Number(form.value.waterAmount || 0) +
  Number(form.value.electricityAmount || 0) +
  Number(form.value.otherAmount || 0)
);

async function loadData() {
  isLoading.value = true;
  errorMessage.value = '';

  try {
    const [invoiceList, leaseList, periodList] =
      await Promise.all([
        listInvoices(),
        listLeases(),
        listBillingPeriods()
      ]);
    invoices.value = invoiceList;
    leases.value = leaseList;
    billingPeriods.value = periodList;

    if (!form.value.leaseId && leaseList.length) {
      form.value.leaseId = leaseList[0].id;
    }
    if (
      !form.value.billingPeriodId &&
      periodList.length
    ) {
      form.value.billingPeriodId = periodList[0].id;
    }
  } catch (error) {
    errorMessage.value =
      error.message || 'Unable to load invoices';
  } finally {
    isLoading.value = false;
  }
}

function resetForm() {
  form.value = {
    leaseId: leases.value[0]?.id ?? '',
    billingPeriodId: billingPeriods.value[0]?.id ?? '',
    invoiceNumber: '',
    currency: 'USD',
    rentAmount: '',
    waterAmount: '',
    electricityAmount: '',
    otherAmount: '',
    status: 'pending',
    dueDate: ''
  };
}

async function submit() {
  isSubmitting.value = true;
  errorMessage.value = '';

  try {
    await createInvoice({
      leaseId: Number(form.value.leaseId),
      billingPeriodId:
        Number(form.value.billingPeriodId),
      invoiceNumber: form.value.invoiceNumber,
      currency: form.value.currency,
      rentAmount: Number(form.value.rentAmount || 0),
      waterAmount: Number(form.value.waterAmount || 0),
      electricityAmount:
        Number(form.value.electricityAmount || 0),
      otherAmount: Number(form.value.otherAmount || 0),
      status: form.value.status,
      dueDate: form.value.dueDate
    });
    resetForm();
    await loadData();
  } catch (error) {
    errorMessage.value =
      error.message || 'Unable to create invoice';
  } finally {
    isSubmitting.value = false;
  }
}

onMounted(loadData);

function formatAmount(amount, currency) {
  if (currency === 'USD') {
    return `USD $${(Number(amount) / 100).toFixed(2)}`;
  }
  if (currency === 'KHR') {
    return `KHR ${Number(amount).toLocaleString()}៛`;
  }
  return `${Number(amount).toLocaleString()} (currency required)`;
}

async function printInvoice(invoice) {
  printingInvoiceId.value = invoice.id;
  errorMessage.value = '';
  try {
    const lease = leases.value.find((item) => item.id === invoice.leaseId);
    const billingPeriod = billingPeriods.value.find(
      (item) => item.id === invoice.billingPeriodId
    );
    if (!lease || !billingPeriod) {
      throw new Error(
        'The lease or billing period for this invoice could not be found'
      );
    }

    const [
      tenantList,
      propertyList,
      buildingList,
      unitList,
      meterReadings,
      ownerResponse,
      payments
    ] = await Promise.all([
      listTenants(),
      listProperties(),
      listBuildings(),
      listUnits(),
      listMeterReadings(),
      getCurrentOwner(),
      listPayments()
    ]);
    const unit = unitList.find((item) => item.id === lease.unitId);
    const building = unit
      ? buildingList.find((item) => item.id === unit.buildingId)
      : null;
    const property = building
      ? propertyList.find((item) => item.id === building.propertyId)
      : null;

    const activePayment = payments.find((payment) =>
      payment.invoiceId === invoice.id &&
      payment.status === 'pending' &&
      payment.qrImage &&
      (!payment.qrExpiresAt ||
        new Date(payment.qrExpiresAt).getTime() > Date.now())
    );
    let payment = activePayment || null;
    if (
      !payment &&
      ['pending', 'overdue'].includes(invoice.status)
    ) {
      const created = await createPayment({
        invoiceId: invoice.id,
        amount: invoice.totalAmount
      });
      payment = created.payment;
      if (!payment?.qrImage) {
        throw new Error(
          'Payment QR was not returned. Check ABA PayWay settings and try again.'
        );
      }
    }

    printout.value = {
      invoice,
      tenant: tenantList.find((item) => item.id === lease.tenantId) || null,
      property: property || null,
      unitNumber: unit?.unitNumber || '',
      unitId: lease.unitId,
      billingPeriod,
      owner: ownerResponse?.owner || null,
      meterReadings,
      payment
    };
    await nextTick();
    window.print();
  } catch (error) {
    errorMessage.value =
      error.message || 'Unable to prepare invoice for printing';
  } finally {
    printingInvoiceId.value = null;
  }
}
</script>

<template>
  <main class="container py-5">
    <PageHeading
      eyebrow="BILLING"
      title="Invoices"
      description="Create rent and utility invoices in USD or KHR, then track their status."
    />

    <p v-if="errorMessage" class="alert alert-danger" role="alert">
      {{ errorMessage }}
    </p>

    <form class="card card-body mb-4" @submit.prevent="submit" novalidate>
      <h2 class="h5">Create invoice</h2>
      <div class="row g-3">
        <div class="col-md-3">
          <label class="form-label" for="invoice-lease">Lease</label>
          <select
            id="invoice-lease"
            v-model="form.leaseId"
            class="form-select"
            required
          >
            <option value="" disabled>Select lease</option>
            <option
              v-for="lease in leases"
              :key="lease.id"
              :value="lease.id"
            >
              Lease {{ lease.id }} - Unit {{ lease.unitId }}
            </option>
          </select>
        </div>
        <div class="col-md-3">
          <label class="form-label" for="invoice-period">Billing period</label>
          <select
            id="invoice-period"
            v-model="form.billingPeriodId"
            class="form-select"
            required
          >
            <option value="" disabled>Select period</option>
            <option
              v-for="period in billingPeriods"
              :key="period.id"
              :value="period.id"
            >
              Period {{ period.id }} - {{ period.periodStart }}
            </option>
          </select>
        </div>
        <div class="col-md-3">
          <label class="form-label" for="invoice-currency">Currency</label>
          <select
            id="invoice-currency"
            v-model="form.currency"
            class="form-select"
            required
          >
            <option value="USD">USD</option>
            <option value="KHR">KHR</option>
          </select>
        </div>
        <div class="col-md-3">
          <label class="form-label" for="invoice-number">Invoice number</label>
          <input
            id="invoice-number"
            v-model="form.invoiceNumber"
            type="text"
            class="form-control"
            minlength="3"
            required
          >
        </div>
        <div class="col-md-3">
          <label class="form-label" for="invoice-due-date">Due date</label>
          <input
            id="invoice-due-date"
            v-model="form.dueDate"
            type="date"
            class="form-control"
            required
          >
        </div>
        <div class="col-md-3">
          <label class="form-label" for="invoice-rent">
            Rent amount ({{ form.currency === 'USD' ? 'USD cents' : 'KHR riel' }})
          </label>
          <input
            id="invoice-rent"
            v-model="form.rentAmount"
            type="number"
            min="0"
            step="1"
            class="form-control"
          >
        </div>
        <div class="col-md-3">
          <label class="form-label" for="invoice-water">
            Water amount ({{ form.currency === 'USD' ? 'USD cents' : 'KHR riel' }})
          </label>
          <input
            id="invoice-water"
            v-model="form.waterAmount"
            type="number"
            min="0"
            step="1"
            class="form-control"
          >
        </div>
        <div class="col-md-3">
          <label class="form-label" for="invoice-electricity">
            Electricity amount ({{ form.currency === 'USD' ? 'USD cents' : 'KHR riel' }})
          </label>
          <input
            id="invoice-electricity"
            v-model="form.electricityAmount"
            type="number"
            min="0"
            step="1"
            class="form-control"
          >
        </div>
        <div class="col-md-3">
          <label class="form-label" for="invoice-other">
            Other amount ({{ form.currency === 'USD' ? 'USD cents' : 'KHR riel' }})
          </label>
          <input
            id="invoice-other"
            v-model="form.otherAmount"
            type="number"
            min="0"
            step="1"
            class="form-control"
          >
        </div>
        <div class="col-md-3">
          <label class="form-label" for="invoice-status">Status</label>
          <select id="invoice-status" v-model="form.status" class="form-select">
            <option value="pending">Pending</option>
            <option value="paid">Paid</option>
            <option value="overdue">Overdue</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
      </div>

      <div class="alert alert-secondary mt-3 mb-0">
        <strong>Preview total:</strong>
        {{ formatAmount(totalPreview, form.currency) }}
      </div>

      <div class="mt-3">
        <button
          class="btn btn-primary"
          type="submit"
          :disabled="isSubmitting"
        >
          {{ isSubmitting ? 'Saving...' : 'Create invoice' }}
        </button>
      </div>
    </form>

    <p v-if="isLoading" class="text-secondary">Loading invoices...</p>
    <div v-else-if="invoices.length" class="table-responsive">
      <table class="table align-middle">
        <thead>
          <tr>
            <th>Invoice number</th>
            <th>Lease ID</th>
            <th>Billing period</th>
            <th>Rent</th>
            <th>Water</th>
            <th>Electricity</th>
            <th>Other</th>
            <th>Total</th>
            <th>Status</th>
            <th>Due date</th>
            <th>Print</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="invoice in invoices" :key="invoice.id">
            <td>{{ invoice.invoiceNumber }}</td>
            <td>{{ invoice.leaseId }}</td>
            <td>{{ invoice.billingPeriodId }}</td>
            <td>{{ formatAmount(invoice.rentAmount, invoice.currency) }}</td>
            <td>{{ formatAmount(invoice.waterAmount, invoice.currency) }}</td>
            <td>{{ formatAmount(invoice.electricityAmount, invoice.currency) }}</td>
            <td>{{ formatAmount(invoice.otherAmount, invoice.currency) }}</td>
            <td>{{ formatAmount(invoice.totalAmount, invoice.currency) }}</td>
            <td><StatusBadge :status="invoice.status" /></td>
            <td>{{ invoice.dueDate }}</td>
            <td>
              <button
                type="button"
                class="btn btn-sm btn-outline-primary"
                :disabled="printingInvoiceId === invoice.id"
                @click="printInvoice(invoice)"
              >
                {{ printingInvoiceId === invoice.id ? 'Preparing...' : 'Print' }}
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="text-muted">No invoices found.</p>
    <InvoicePrintout
      v-if="printout"
      :invoice="printout.invoice"
      :tenant="printout.tenant"
      :property="printout.property"
      :unit-number="printout.unitNumber"
      :unit-id="printout.unitId"
      :billing-period="printout.billingPeriod"
      :owner="printout.owner"
      :meter-readings="printout.meterReadings"
      :payment="printout.payment"
    />
  </main>
</template>
