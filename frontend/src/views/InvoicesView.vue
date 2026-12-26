<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import PageHeading from '../components/PageHeading.vue';
import StatusBadge from '../components/StatusBadge.vue';
import InvoicePrintout from '../components/InvoicePrintout.vue';
import StyledSelect from '../components/StyledSelect.vue';
import DatePicker from '../components/DatePicker.vue';
import CurrencyFlag from '../components/CurrencyFlag.vue';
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
import { formatRoomLabel } from '../utils/room-label.js';

const invoices = ref([]);
const leases = ref([]);
const rooms = ref([]);
const billingPeriods = ref([]);
const meterReadings = ref([]);
const exchangeRateKhrPerUsd = ref(null);
const isLoading = ref(true);
const isSubmitting = ref(false);
const printingInvoiceId = ref(null);
const errorMessage = ref('');
const printout = ref(null);
const searchQuery = ref('');
const statusFilter = ref('all');
const invoiceStatusFilterOptions = [
  { value: 'all', label: 'All', color: '#6558dc' },
  { value: 'pending', label: 'Pending', color: '#e9a11b' },
  { value: 'paid', label: 'Paid', color: '#20ad82' },
  { value: 'overdue', label: 'Overdue', color: '#e45459' },
  { value: 'cancelled', label: 'Cancelled', color: '#98a3b3' }
];
const invoiceStatusOptions = invoiceStatusFilterOptions.filter(
  (option) => option.value !== 'all'
);
const leaseOptions = computed(() =>
  leases.value.map((lease) => ({
    value: lease.id,
    label: `Lease ${lease.id} - ${roomLabel(lease.unitId)}`
  }))
);
const billingPeriodOptions = computed(() =>
  billingPeriods.value
    .filter((period) =>
      String(period.leaseId) === String(form.value.leaseId)
    )
    .map((period) => ({
      value: period.id,
      label: formatBillingPeriod(period.id)
    }))
);
const currencyOptions = [
  {
    value: 'USD',
    label: 'USD ($)',
    description: 'United States Dollar'
  },
  {
    value: 'KHR',
    label: 'KHR (៛)',
    description: 'Cambodian Riel'
  }
];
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
const formattedExchangeRate = computed(() => {
  const rate = Number(exchangeRateKhrPerUsd.value);
  return rate > 0
    ? rate.toLocaleString('en-US', { maximumFractionDigits: 4 })
    : '';
});

const filteredInvoices = computed(() => {
  const query = searchQuery.value.trim().toLowerCase();
  return invoices.value.filter((invoice) => {
    const lease = leases.value.find(
      (item) => item.id === invoice.leaseId
    );
    const matchesStatus = statusFilter.value === 'all' ||
      invoice.status === statusFilter.value;
    const searchableText = [
      invoice.invoiceNumber,
      lease?.id,
      lease ? roomLabel(lease.unitId) : ''
    ].join(' ').toLowerCase();
    return matchesStatus &&
      (!query || searchableText.includes(query));
  });
});

const missingUtilityReadings = computed(() => {
  const { lease, period } = selectedLeaseAndPeriod();
  if (!lease || !period) {
    return [];
  }
  return ['water', 'electricity'].filter(
    (utilityType) => !findMeterReading(lease, period, utilityType)
  );
});

async function loadData() {
  isLoading.value = true;
  errorMessage.value = '';

  try {
    const [
      invoiceList,
      leaseList,
      periodList,
      roomList,
      readingList,
      ownerResponse
    ] =
      await Promise.all([
        listInvoices(),
        listLeases(),
        listBillingPeriods(),
        listUnits(),
        listMeterReadings(),
        getCurrentOwner()
      ]);
    invoices.value = invoiceList;
    leases.value = leaseList;
    billingPeriods.value = periodList;
    rooms.value = roomList;
    meterReadings.value = readingList;
    exchangeRateKhrPerUsd.value =
      ownerResponse?.owner?.exchangeRateKhrPerUsd ?? null;

    if (!form.value.leaseId && leaseList.length) {
      form.value.leaseId = leaseList[0].id;
    }
    const leasePeriods = periodList.filter(
      (period) =>
        String(period.leaseId) === String(form.value.leaseId)
    );
    if (!leasePeriods.some(
      (period) =>
        String(period.id) === String(form.value.billingPeriodId)
    )) {
      form.value.billingPeriodId = leasePeriods[0]?.id ?? '';
    }
    fillInvoiceDefaults();
  } catch (error) {
    errorMessage.value =
      error.message || 'Unable to load invoices';
  } finally {
    isLoading.value = false;
  }
}

function selectedLeaseAndPeriod() {
  const lease = leases.value.find(
    (item) => String(item.id) === String(form.value.leaseId)
  );
  const period = billingPeriods.value.find(
    (item) =>
      String(item.id) === String(form.value.billingPeriodId) &&
      String(item.leaseId) === String(form.value.leaseId)
  );
  return { lease, period };
}

function fillInvoiceDefaults() {
  const { lease, period } = selectedLeaseAndPeriod();
  if (!lease || !period) {
    form.value.invoiceNumber = '';
    form.value.dueDate = '';
    form.value.rentAmount = '';
    form.value.waterAmount = '';
    form.value.electricityAmount = '';
    return;
  }

  const periodStart = String(period.periodStart || '').slice(0, 10);
  const periodKey = periodStart
    ? `${periodStart.slice(0, 7)}-P${period.id}`
    : `P${period.id}`;
  form.value.invoiceNumber =
    `INV-${periodKey}`;
  form.value.dueDate = period.dueDate
    ? String(period.dueDate).slice(0, 10)
    : '';
  fillInvoiceAmounts(lease, period);
}

function fillInvoiceAmounts(
  lease = selectedLeaseAndPeriod().lease,
  period = selectedLeaseAndPeriod().period
) {
  if (!lease || !period) {
    form.value.rentAmount = '';
    form.value.waterAmount = '';
    form.value.electricityAmount = '';
    return;
  }

  const fromUsdCents = (amountInUsdCents) => {
    if (amountInUsdCents == null) {
      return '';
    }
    const amountInUsd = Number(amountInUsdCents) / 100;
    if (form.value.currency === 'USD') {
      return amountInUsd.toFixed(2);
    }
    const rate = Number(exchangeRateKhrPerUsd.value);
    return rate > 0
      ? String(Math.round(amountInUsd * rate))
      : '';
  };
  form.value.rentAmount = fromUsdCents(lease.monthlyRent);
  const utilityAmount = (utilityType) => {
    const reading = findMeterReading(lease, period, utilityType);
    return reading
      ? fromUsdCents(reading.amount)
      : '';
  };
  form.value.waterAmount = utilityAmount('water');
  form.value.electricityAmount = utilityAmount('electricity');
}

function findMeterReading(lease, period, utilityType) {
  const periodStart = String(period.periodStart || '').slice(0, 10);
  const periodEnd = String(period.periodEnd || '').slice(0, 10);
  return meterReadings.value.find((reading) =>
    String(reading.unitId) === String(lease.unitId) &&
    reading.utilityType === utilityType &&
    String(reading.periodStart).slice(0, 10) === periodStart &&
    String(reading.periodEnd).slice(0, 10) === periodEnd
  );
}

watch(
  () => form.value.leaseId,
  (leaseId) => {
    const leasePeriods = billingPeriods.value.filter(
      (period) => String(period.leaseId) === String(leaseId)
    );
    if (!leasePeriods.some(
      (period) =>
        String(period.id) === String(form.value.billingPeriodId)
    )) {
      form.value.billingPeriodId = leasePeriods[0]?.id ?? '';
    }
  }
);

watch(
  () => [form.value.leaseId, form.value.billingPeriodId],
  fillInvoiceDefaults
);

watch(
  () => form.value.currency,
  (currency, previousCurrency) => {
    if (!previousCurrency) {
      fillInvoiceAmounts();
      return;
    }
    const rate = Number(exchangeRateKhrPerUsd.value);
    for (const field of [
      'rentAmount',
      'waterAmount',
      'electricityAmount',
      'otherAmount'
    ]) {
      form.value[field] = convertAmount(
        form.value[field],
        previousCurrency,
        currency,
        rate
      );
    }
  }
);

function convertAmount(value, fromCurrency, toCurrency, exchangeRate) {
  if (value === '' || value == null) {
    return '';
  }
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || exchangeRate <= 0) {
    return '';
  }
  if (fromCurrency === 'USD' && toCurrency === 'KHR') {
    return String(Math.round(amount * exchangeRate));
  }
  if (fromCurrency === 'KHR' && toCurrency === 'USD') {
    return (amount / exchangeRate).toFixed(2);
  }
  return String(value);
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
      rentAmount: toStoredAmount(form.value.rentAmount),
      waterAmount: toStoredAmount(form.value.waterAmount),
      electricityAmount: toStoredAmount(form.value.electricityAmount),
      otherAmount: toStoredAmount(form.value.otherAmount),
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
    return `$${(Number(amount) / 100).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    })}`;
  }
  if (currency === 'KHR') {
    return `KHR ${Number(amount).toLocaleString('en-US')}៛`;
  }
  return `${Number(amount).toLocaleString()} (currency required)`;
}

function toStoredAmount(value) {
  const amount = Number(value || 0);
  return form.value.currency === 'USD'
    ? Math.round(amount * 100)
    : amount;
}

function formatBillingPeriod(periodId) {
  const period = billingPeriods.value.find(
    (item) => item.id === periodId
  );
  const periodStart = period?.periodStart;
  if (!periodStart) return `Period ${periodId}`;

  const date = new Date(`${String(periodStart).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return `Period ${periodId}`;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(date);
}

function formatDueDate(value) {
  if (!value) return '—';
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(date);
}

function titleCase(value) {
  return String(value || '').replace(/(^|_)([a-z])/g, (_, separator, letter) =>
    `${separator ? ' ' : ''}${letter.toUpperCase()}`
  );
}

function roomLabel(unitId) {
  const room = rooms.value.find((item) => item.id === unitId);
  return formatRoomLabel(room?.unitNumber || unitId);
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
  <main class="container py-5 invoices-page">
    <PageHeading
      eyebrow="BILLING"
      title="Invoices"
      description="Create rent and utility invoices in USD or KHR, then track their status."
    />

    <p v-if="errorMessage" class="alert alert-danger" role="alert">
      {{ errorMessage }}
    </p>

    <form class="card card-body invoice-form-card" @submit.prevent="submit" novalidate>
      <h2 class="invoice-section-title">Create invoice</h2>
      <div class="invoice-form-grid">
        <div class="invoice-field">
          <label class="form-label" for="invoice-lease">Lease</label>
          <StyledSelect
            id="invoice-lease"
            v-model="form.leaseId"
            class="invoice-form-select"
            label="Lease"
            placeholder="Select lease"
            :options="leaseOptions"
          />
        </div>
        <div class="invoice-field">
          <label class="form-label" for="invoice-period">Billing period</label>
          <StyledSelect
            id="invoice-period"
            v-model="form.billingPeriodId"
            class="invoice-form-select"
            label="Billing period"
            placeholder="Select period"
            :options="billingPeriodOptions"
          />
        </div>
        <div class="invoice-field">
          <label class="form-label" for="invoice-currency">Currency</label>
          <StyledSelect
            id="invoice-currency"
            v-model="form.currency"
            class="invoice-form-select invoice-currency-select"
            label="Currency"
            :options="currencyOptions"
          >
            <template #selected="{ option }">
              <span class="invoice-currency__value">
                <CurrencyFlag :currency="option?.value || 'USD'" />
                <span>{{ option?.label || 'USD ($)' }}</span>
              </span>
            </template>
            <template #option="{ option }">
              <span class="invoice-currency__option">
                <CurrencyFlag :currency="option.value" />
                <span>
                  <strong>{{ option.label }}</strong>
                  <small>{{ option.description }}</small>
                </span>
              </span>
            </template>
          </StyledSelect>
        </div>
        <div class="invoice-field">
          <label class="form-label" for="invoice-number">Invoice number</label>
          <input
            id="invoice-number"
            v-model="form.invoiceNumber"
            type="text"
            class="form-control"
            minlength="3"
            required
            placeholder="e.g. INV-2026-003"
          >
        </div>
        <div class="invoice-field">
          <label class="form-label" for="invoice-due-date">Due date</label>
          <DatePicker
            id="invoice-due-date"
            v-model="form.dueDate"
            label="Due date"
          />
        </div>
        <div class="invoice-field">
          <label class="form-label" for="invoice-rent">Rent amount ({{ form.currency }})</label>
          <div class="input-group">
            <span class="input-group-text">{{ form.currency === 'USD' ? '$' : '៛' }}</span>
            <input
              id="invoice-rent"
              v-model="form.rentAmount"
              type="number"
              min="0"
              :step="form.currency === 'USD' ? '0.01' : '1'"
              class="form-control"
              placeholder="0.00"
            >
          </div>
        </div>
        <div class="invoice-field">
          <label class="form-label" for="invoice-water">Water amount ({{ form.currency }})</label>
          <div class="input-group">
            <span class="input-group-text">{{ form.currency === 'USD' ? '$' : '៛' }}</span>
            <input
              id="invoice-water"
              v-model="form.waterAmount"
              type="number"
              min="0"
              :step="form.currency === 'USD' ? '0.01' : '1'"
              class="form-control"
              placeholder="0.00"
            >
          </div>
        </div>
        <div class="invoice-field">
          <label class="form-label" for="invoice-electricity">Electricity amount ({{ form.currency }})</label>
          <div class="input-group">
            <span class="input-group-text">{{ form.currency === 'USD' ? '$' : '៛' }}</span>
            <input
              id="invoice-electricity"
              v-model="form.electricityAmount"
              type="number"
              min="0"
              :step="form.currency === 'USD' ? '0.01' : '1'"
              class="form-control"
              placeholder="0.00"
            >
          </div>
        </div>
        <div class="invoice-field">
          <label class="form-label" for="invoice-other">Other amount ({{ form.currency }})</label>
          <div class="input-group">
            <span class="input-group-text">{{ form.currency === 'USD' ? '$' : '៛' }}</span>
            <input
              id="invoice-other"
              v-model="form.otherAmount"
              type="number"
              min="0"
              :step="form.currency === 'USD' ? '0.01' : '1'"
              class="form-control"
              placeholder="0.00"
            >
          </div>
        </div>
        <div class="invoice-field">
          <label class="form-label" for="invoice-status">Status</label>
          <StyledSelect
            id="invoice-status"
            v-model="form.status"
            class="invoice-form-select"
            label="Invoice status"
            :options="invoiceStatusOptions"
            dots
          />
        </div>
      </div>

      <p v-if="form.currency === 'KHR' && !formattedExchangeRate" class="invoice-form-note invoice-form-note--warning">
        Set the exchange rate in Owner account to convert USD lease and meter amounts. You can still enter KHR amounts manually.
      </p>
      <p v-else-if="form.currency === 'KHR'" class="invoice-form-note">
        Exchange rate: 1 USD = {{ formattedExchangeRate }} KHR. Amounts convert in either direction when you change currency.
      </p>
      <p v-else class="invoice-form-note">
        Rent and utility charges fill from the lease and matching meter readings. The Owner account exchange rate converts amounts between USD and KHR.
      </p>
      <p
        v-if="missingUtilityReadings.length"
        class="invoice-form-note invoice-form-note--warning"
      >
        Meter readings missing for this billing period: {{ missingUtilityReadings.join(' and ') }}. Add readings or enter charges manually.
      </p>

      <div class="invoice-form-footer">
        <strong>
          Preview total: {{ formatAmount(toStoredAmount(totalPreview), form.currency) }}
        </strong>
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
    <section v-else class="card invoice-list-card">
      <div class="invoice-list-heading">
        <h2 class="invoice-section-title">Invoices list</h2>
        <div class="invoice-list-filters">
          <label class="invoice-search">
            <svg aria-hidden="true" viewBox="0 0 20 20">
              <circle cx="8.8" cy="8.8" r="5.6" />
              <path d="m13 13 4 4" />
            </svg>
            <span class="visually-hidden">Search invoices</span>
            <input
              v-model="searchQuery"
              type="search"
              placeholder="Search invoice number..."
            >
          </label>
          <StyledSelect
            id="invoice-status-filter"
            v-model="statusFilter"
            class="invoice-status-filter"
            label="Filter by status"
            :options="invoiceStatusFilterOptions"
          >
            <template #selected="{ option }">
              <span class="invoice-status-filter__selected">
                <svg aria-hidden="true" viewBox="0 0 20 20">
                  <path d="M3 4h14l-5.5 6.3v4.2l-3 1.5v-5.7L3 4Z" />
                </svg>
                <span>Status: {{ option?.label || 'All' }}</span>
              </span>
            </template>
            <template #option="{ option }">
              <span class="invoice-status-filter__option">
                <span
                  class="invoice-status-filter__dot"
                  :style="{ backgroundColor: option.color }"
                  aria-hidden="true"
                ></span>
                <span>{{ option.label }}</span>
              </span>
            </template>
          </StyledSelect>
        </div>
      </div>
      <div v-if="filteredInvoices.length" class="table-responsive invoice-table-wrap">
        <table class="table align-middle invoice-table">
          <thead>
            <tr>
              <th>Invoice number</th>
              <th>Room / Lease</th>
              <th>Billing period</th>
              <th>Rent</th>
              <th>Water</th>
              <th>Electricity</th>
              <th>Other</th>
              <th>Total</th>
              <th>Status</th>
              <th>Due date</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="invoice in filteredInvoices" :key="invoice.id">
              <td><strong>{{ invoice.invoiceNumber }}</strong></td>
              <td>
                <span class="invoice-unit">{{ roomLabel(leases.find((item) => item.id === invoice.leaseId)?.unitId ?? '—') }}</span>
                <small>Lease {{ invoice.leaseId }}</small>
              </td>
              <td>{{ formatBillingPeriod(invoice.billingPeriodId) }}</td>
              <td>{{ formatAmount(invoice.rentAmount, invoice.currency) }}</td>
              <td>{{ formatAmount(invoice.waterAmount, invoice.currency) }}</td>
              <td>{{ formatAmount(invoice.electricityAmount, invoice.currency) }}</td>
              <td>{{ formatAmount(invoice.otherAmount, invoice.currency) }}</td>
              <td><strong>{{ formatAmount(invoice.totalAmount, invoice.currency) }}</strong></td>
              <td><StatusBadge :status="titleCase(invoice.status)" /></td>
              <td>{{ formatDueDate(invoice.dueDate) }}</td>
              <td>
                <button
                  type="button"
                  class="btn btn-sm btn-outline-primary invoice-print-button"
                  :disabled="printingInvoiceId === invoice.id"
                  @click="printInvoice(invoice)"
                >
                  <svg aria-hidden="true" viewBox="0 0 20 20">
                    <path d="M6 7V3h8v4M5 14H3V8h14v6h-2M6 11h8v6H6z" />
                    <path d="M14 9h1" />
                  </svg>
                  {{ printingInvoiceId === invoice.id ? 'Preparing...' : 'Print' }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="invoice-empty">
        {{ invoices.length ? 'No invoices match your search.' : 'No invoices found.' }}
      </p>
    </section>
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

<style scoped>
.invoices-page {
  max-width: 1120px;
}

.invoice-form-card,
.invoice-list-card {
  border: 1px solid #e5e8ef;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 3px 12px rgba(27, 38, 74, 0.035);
}

.invoice-form-card {
  gap: 0;
  margin-bottom: 1rem;
  overflow: visible;
  padding: var(--workspace-card-inset) !important;
  position: relative;
  z-index: 2;
}

.invoice-section-title {
  margin: 0;
  color: #20283a;
  font-size: 1rem;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.invoice-form-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 1rem;
  margin-top: 1rem;
}

.invoice-form-note {
  margin: 0.75rem 0 0;
  color: #647086;
  font-size: 0.72rem;
}

.invoice-form-note--warning {
  color: #9c6a16;
}

.invoice-field {
  min-width: 0;
}

.invoice-field .form-label {
  margin-bottom: 0.38rem;
  color: #465064;
  font-size: 0.72rem;
  font-weight: 600;
}

.invoice-field .form-control,
.invoice-field .form-select,
.invoice-field .input-group-text {
  min-height: 38px;
  border-color: #dce1e9;
  border-radius: 7px;
  font-size: 0.78rem;
}

.invoice-form-select :deep(.styled-select__trigger) {
  min-height: 38px;
  padding: 0.5rem 0.65rem;
  border-color: #dce1e9;
  border-radius: 7px;
  font-size: 0.78rem;
}

.invoice-form-select :deep(.styled-select__option) {
  min-height: 40px;
  padding: 0.55rem 0.65rem;
  font-size: 0.8rem;
}

.invoice-form-select :deep(.styled-select__option.is-selected) {
  background: #eef0ff;
  color: #5646b8;
}

.invoice-field :deep(.date-picker__trigger) {
  min-height: 38px;
  padding: 0.5rem 0.65rem;
  border-radius: 7px;
  font-size: 0.78rem;
}

.invoice-field :deep(.date-picker__trigger > svg) {
  width: 16px;
  height: 16px;
  flex-basis: 16px;
}

.invoice-field :deep(.date-picker__popover) {
  right: auto;
  left: 0;
}

.invoice-currency__value,
.invoice-currency__option {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  text-align: left;
}

.invoice-currency__option > span:last-child {
  display: grid;
  gap: 0.12rem;
}

.invoice-currency__option strong {
  color: #30394a;
  font-size: 0.78rem;
  font-weight: 500;
}

.invoice-currency__option small {
  color: #858da0;
  font-size: 0.64rem;
}

.invoice-currency-select :deep(.currency-flag) {
  width: 24px;
  height: 16px;
  flex-basis: 24px;
}

.invoice-field .input-group-text {
  color: #657086;
  background: #f8f9fb;
}

.invoice-field .input-group .input-group-text {
  border-top-right-radius: 0;
  border-bottom-right-radius: 0;
}

.invoice-field .input-group .form-control {
  border-top-left-radius: 0;
  border-bottom-left-radius: 0;
}

.invoice-form-footer {
  display: flex;
  min-height: 54px;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-top: 1rem;
  padding: 0.55rem 0.7rem;
  border: 1px solid #e6e9ef;
  border-radius: 8px;
  background: #fafbfc;
  color: #252d3e;
  font-size: 0.78rem;
}

.invoice-form-footer .btn {
  min-width: 126px;
  padding: 0.48rem 0.8rem;
  border-radius: 7px;
  font-size: 0.75rem;
}

.invoice-list-card {
  overflow: visible;
  position: relative;
  z-index: 1;
}

.invoice-list-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 1.05rem var(--workspace-card-inset) 0.85rem;
}

.invoice-list-filters {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}

.invoice-search {
  display: flex;
  min-height: 36px;
  align-items: center;
  gap: 0.45rem;
  padding: 0 0.6rem;
  border: 1px solid #dce1e9;
  border-radius: 7px;
  color: #778198;
  background: #fff;
  font-size: 0.78rem;
}

.invoice-search svg,
.invoice-status-filter__selected > svg,
.invoice-print-button svg {
  width: 14px;
  height: 14px;
  flex: 0 0 auto;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.5;
}

.invoice-search input,
.invoice-status-filter :deep(.styled-select__trigger) {
  width: 100%;
  min-width: 0;
  min-height: 36px;
  outline: 0;
  color: #354056;
  background: transparent;
  font-size: 0.75rem;
}

.invoice-search input {
  border: 0;
}

.invoice-search {
  width: 220px;
}

.invoice-status-filter {
  width: 180px;
}

.invoice-status-filter :deep(.styled-select__trigger) {
  padding: 0 0.6rem;
  border: 1px solid #dce1e9;
  border-radius: 7px;
}

.invoice-status-filter__selected {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 0.45rem;
}

.invoice-status-filter__selected > svg {
  width: 14px;
  height: 14px;
  flex: 0 0 14px;
}

.invoice-status-filter__option {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}

.invoice-status-filter__dot {
  width: 9px;
  height: 9px;
  flex: 0 0 9px;
  border-radius: 50%;
}

.invoice-table-wrap {
  margin-top: 0 !important;
  padding: 0 !important;
  border: 0 !important;
  border-top: 1px solid #eaedf2 !important;
  border-radius: 0 !important;
  box-shadow: none !important;
}

.invoice-table {
  min-width: 980px !important;
  font-size: 0.72rem !important;
}

.invoice-table thead th {
  padding: 0.7rem var(--workspace-card-inset) !important;
  font-size: 0.58rem !important;
  letter-spacing: 0.04em !important;
}

.invoice-table tbody td {
  padding: 0.7rem var(--workspace-card-inset) !important;
  white-space: nowrap;
}

.invoice-table tbody td:first-child {
  color: #273147;
}

.invoice-unit,
.invoice-table td small {
  display: block;
}

.invoice-table td small {
  margin-top: 0.15rem;
  color: #858da0;
  font-size: 0.62rem;
}

.invoice-table :deep(.status-badge) {
  font-size: 0.62rem;
  text-transform: capitalize;
}

.invoice-print-button {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.32rem 0.55rem;
  border-color: #dfe3eb !important;
  color: #424b5e !important;
  background: #fff !important;
  font-size: 0.68rem;
}

.invoice-empty {
  margin: 0;
  padding: 1.25rem;
  color: #778198;
  font-size: 0.82rem;
}

@media (max-width: 900px) {
  .invoice-form-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 560px) {
  .invoices-page {
    padding-right: 0.8rem !important;
    padding-left: 0.8rem !important;
  }

  .invoice-form-card {
    padding: 1rem;
  }

  .invoice-form-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 0.8rem;
  }

  .invoice-form-footer {
    align-items: stretch;
    flex-direction: column;
  }

  .invoice-form-footer .btn {
    width: 100%;
  }

  .invoice-list-heading {
    align-items: stretch;
    flex-direction: column;
  }

  .invoice-list-filters {
    width: 100%;
  }

  .invoice-search {
    flex: 1;
    width: auto;
  }

  .invoice-status-filter {
    flex: 1;
    width: auto;
  }
}
</style>
