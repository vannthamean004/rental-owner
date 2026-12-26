<script setup>
import { computed, onMounted, ref } from 'vue';
import PageHeading from '../components/PageHeading.vue';
import DatePicker from '../components/DatePicker.vue';
import {
  getDashboard,
  getIncomeReport,
  getMonthlyIncome
} from '../services/report-api.js';

const dashboard = ref(null);
const monthlyIncome = ref([]);
const report = ref(null);
const startDate = ref('');
const endDate = ref('');
const selectedCurrency = ref('');
const selectedPreset = ref('');
const isLoading = ref(true);
const isGenerating = ref(false);
const errorMessage = ref('');

const availableCurrencies = computed(() => [
  ...new Set(
    monthlyIncome.value
      .map((item) => item.currency)
      .filter((currency) => currency === 'USD' || currency === 'KHR')
  )
]);

const chartData = computed(() => {
  const now = new Date();
  const months = [];

  for (let offset = 5; offset >= 0; offset -= 1) {
    const date = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    const entry = monthlyIncome.value.find(
      (item) =>
        item.month === key && item.currency === selectedCurrency.value
    );
    const storedAmount = Number(entry?.totalAmount || 0);

    months.push({
      key,
      label: new Intl.DateTimeFormat('en', {
        month: 'long',
        year: 'numeric'
      }).format(date),
      shortLabel: new Intl.DateTimeFormat('en', {
        month: 'short'
      }).format(date),
      amount: selectedCurrency.value === 'USD'
        ? storedAmount / 100
        : storedAmount
    });
  }
  return months;
});

const chartMaximum = computed(() =>
  Math.max(...chartData.value.map((month) => month.amount), 0)
);

const chartTicks = computed(() => {
  const maximum = chartMaximum.value;
  return [0, 1, 2, 3, 4].map((index) => ({
    index,
    value: maximum * (1 - index / 4),
    y: 24 + index * 42.5
  }));
});

const hasChartIncome = computed(() =>
  chartData.value.some((month) => month.amount > 0)
);

const occupancyItems = computed(() => {
  if (!dashboard.value) return [];
  return [
    { label: 'Occupied', value: dashboard.value.units.occupied, color: '#5965df' },
    { label: 'Vacant', value: dashboard.value.units.vacant, color: '#37a27c' },
    { label: 'Inactive', value: dashboard.value.units.inactive, color: '#e5a545' }
  ];
});

const occupancyTotal = computed(() =>
  occupancyItems.value.reduce((total, item) => total + item.value, 0)
);

const occupancySegments = computed(() => {
  const circumference = 2 * Math.PI * 66;
  let offset = 0;

  return occupancyItems.value.map((item) => {
    const length = occupancyTotal.value
      ? (item.value / occupancyTotal.value) * circumference
      : 0;
    const segment = {
      ...item,
      dashArray: `${length} ${circumference - length}`,
      dashOffset: -offset
    };
    offset += length;
    return segment;
  });
});

const reportCurrencyTotals = computed(() =>
  Array.isArray(report.value?.incomeByCurrency)
    ? report.value.incomeByCurrency
    : []
);

function formatCurrencyAmount(amount, currency) {
  const value = Number(amount || 0);
  if (currency === 'USD') {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD'
    }).format(value / 100);
  }
  if (currency === 'KHR') {
    return `${new Intl.NumberFormat('en-US', {
      maximumFractionDigits: 0
    }).format(value)} ៛`;
  }
  return `${new Intl.NumberFormat('en-US').format(value)} (currency not set)`;
}

function formatAxisAmount(amount) {
  const formatted = new Intl.NumberFormat('en-US', {
    notation: 'compact',
    maximumFractionDigits: 1
  }).format(amount);
  return selectedCurrency.value === 'USD' ? `$${formatted}` : formatted;
}

function barHeight(amount) {
  if (!chartMaximum.value || !amount) return 0;
  return Math.max((amount / chartMaximum.value) * 170, 3);
}

function dateInputValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function applyDatePreset(preset) {
  const now = new Date();
  let start;
  let end = now;

  if (preset === 'last-month') {
    start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    end = new Date(now.getFullYear(), now.getMonth(), 0);
  } else if (preset === 'this-year') {
    start = new Date(now.getFullYear(), 0, 1);
  } else {
    start = new Date(now.getFullYear(), now.getMonth(), 1);
  }

  startDate.value = dateInputValue(start);
  endDate.value = dateInputValue(end);
  selectedPreset.value = preset;
  report.value = null;
}

function clearGeneratedReport() {
  report.value = null;
}

async function loadOverview() {
  isLoading.value = true;
  errorMessage.value = '';
  const [dashboardResult, incomeResult] = await Promise.allSettled([
    getDashboard(),
    getMonthlyIncome(6)
  ]);
  const errors = [];

  if (dashboardResult.status === 'fulfilled') {
    dashboard.value = dashboardResult.value;
  } else {
    errors.push(dashboardResult.reason?.message || 'Unable to load report summary');
  }

  if (incomeResult.status === 'fulfilled') {
    monthlyIncome.value = incomeResult.value;
    if (!availableCurrencies.value.includes(selectedCurrency.value)) {
      selectedCurrency.value = availableCurrencies.value[0] || '';
    }
  } else {
    errors.push(incomeResult.reason?.message || 'Unable to load income chart');
  }

  errorMessage.value = errors.join('. ');
  isLoading.value = false;
}

async function loadReport() {
  if (!startDate.value || !endDate.value) {
    errorMessage.value = 'Start date and end date are required';
    return;
  }

  errorMessage.value = '';
  isGenerating.value = true;
  try {
    report.value = await getIncomeReport(startDate.value, endDate.value);
  } catch (error) {
    report.value = null;
    errorMessage.value = error.message || 'Unable to load income report';
  } finally {
    isGenerating.value = false;
  }
}

function exportCsv() {
  if (!report.value) return;

  const rows = [
    ['Currency', 'Income amount', 'Payment count'],
    ...reportCurrencyTotals.value.map((item) => {
      let amount = String(Number(item.totalAmount || 0));
      if (item.currency === 'USD') {
        amount = (Number(item.totalAmount || 0) / 100).toFixed(2);
      } else if (item.currency === 'KHR') {
        amount = String(Math.round(Number(item.totalAmount || 0)));
      }
      return [
        item.currency || 'Not specified',
        amount,
        String(item.paymentCount)
      ];
    })
  ];
  const csv = rows
    .map((row) =>
      row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(',')
    )
    .join('\r\n');
  const url = URL.createObjectURL(
    new Blob([csv], { type: 'text/csv;charset=utf-8' })
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = `income-report-${startDate.value}-${endDate.value}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

onMounted(loadOverview);
</script>

<template>
  <main class="container py-5 reports-page">
    <PageHeading
      eyebrow="INSIGHTS"
      title="Reports"
      description="Review occupancy, invoice status, maintenance, and rental income."
    />

    <p v-if="errorMessage" class="alert alert-danger" role="alert">
      {{ errorMessage }}
    </p>

    <p v-if="isLoading" class="text-secondary">Loading reports...</p>
    <div v-else-if="dashboard" class="row g-3 mb-4 report-stat-grid">
      <div class="col-md-4">
        <div class="card card-body report-stat-card report-stat-card--units">
          <span class="report-stat-card__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M4 20h16M6 20V5h8v15m0-9h4v9M9 8h2m-2 3h2m-2 3h2m6 0h1" />
            </svg>
          </span>
          <h2 class="h6">Rooms</h2>
          <strong>{{ dashboard.units.occupied }}</strong>
          <p class="mb-0">Occupied</p>
          <small>
            {{ dashboard.units.vacant }} vacant rooms
            <span aria-hidden="true">·</span>
            {{ dashboard.units.inactive }} inactive
          </small>
        </div>
      </div>
      <div class="col-md-4">
        <div class="card card-body report-stat-card report-stat-card--invoices">
          <span class="report-stat-card__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M6 3.5h12v17l-3-1.5-3 1.5-3-1.5-3 1.5v-17Z" />
              <path d="M9 8h6m-6 4h6m-6 4h3" />
            </svg>
          </span>
          <h2 class="h6">Invoices</h2>
          <strong>{{ dashboard.invoices.paid }}</strong>
          <p class="mb-0">Paid</p>
          <small>
            {{ dashboard.invoices.pending }} pending
            <span aria-hidden="true">·</span>
            {{ dashboard.invoices.overdue }} overdue
          </small>
        </div>
      </div>
      <div class="col-md-4">
        <div class="card card-body report-stat-card report-stat-card--maintenance">
          <span class="report-stat-card__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M14.7 6.3a5 5 0 0 0-6.5 6.5L3.5 17.5a2.1 2.1 0 1 0 3 3l4.7-4.7a5 5 0 0 0 6.5-6.5l-3.5 3.5-3-3 3.5-3.5Z" />
            </svg>
          </span>
          <h2 class="h6">Maintenance</h2>
          <strong>{{ dashboard.maintenance.open }}</strong>
          <p class="mb-0">Open requests</p>
          <small>
            {{ dashboard.maintenance.assigned }} assigned
            <span aria-hidden="true">·</span>
            {{ dashboard.maintenance.inProgress }} in progress
          </small>
        </div>
      </div>
    </div>

    <form class="card card-body income-report-card" @submit.prevent="loadReport">
      <div class="income-report-card__heading">
        <div>
          <p class="page-heading__eyebrow">CUSTOM RANGE</p>
          <h2 class="h5">Income report</h2>
        </div>
        <button
          class="btn btn-outline-primary btn-sm report-export-button"
          type="button"
          :disabled="!report || isGenerating"
          @click="exportCsv"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3.5" y="4" width="17" height="16" rx="2" />
            <path d="M3.5 9h17M3.5 14h17M9 4v16m6-16v16" />
          </svg>
          Export CSV
        </button>
      </div>
      <div class="report-date-presets" aria-label="Date range presets">
        <button
          class="btn btn-sm"
          :class="selectedPreset === 'this-month' ? 'btn-primary' : 'btn-outline-secondary'"
          type="button"
          @click="applyDatePreset('this-month')"
        >
          This month
        </button>
        <button
          class="btn btn-sm"
          :class="selectedPreset === 'last-month' ? 'btn-primary' : 'btn-outline-secondary'"
          type="button"
          @click="applyDatePreset('last-month')"
        >
          Last month
        </button>
        <button
          class="btn btn-sm"
          :class="selectedPreset === 'this-year' ? 'btn-primary' : 'btn-outline-secondary'"
          type="button"
          @click="applyDatePreset('this-year')"
        >
          This year
        </button>
      </div>
      <div class="row g-3 align-items-end">
        <div class="col-md-5">
          <label class="form-label" for="income-start">Start date</label>
          <DatePicker
            id="income-start"
            v-model="startDate"
            label="Start date"
            @update:model-value="clearGeneratedReport"
          />
        </div>
        <div class="col-md-5">
          <label class="form-label" for="income-end">End date</label>
          <DatePicker
            id="income-end"
            v-model="endDate"
            label="End date"
            @update:model-value="clearGeneratedReport"
          />
        </div>
        <div class="col-md-2">
          <button
            class="btn btn-primary w-100"
            type="submit"
            :disabled="isGenerating"
          >
            {{ isGenerating ? 'Generating...' : 'Generate' }}
          </button>
        </div>
      </div>
      <div v-if="report" class="income-report-result mt-3">
        <span
          v-for="item in reportCurrencyTotals"
          :key="item.currency || 'unspecified'"
        >
          <small>{{ item.currency || 'Currency not specified' }}</small>
          <strong>{{ formatCurrencyAmount(item.totalAmount, item.currency) }}</strong>
          <small>{{ item.paymentCount }} payments</small>
        </span>
        <p v-if="!reportCurrencyTotals.length" class="mb-0">
          No payments were received during this date range.
        </p>
      </div>
    </form>

    <div class="report-chart-grid">
      <section class="card card-body report-chart-card report-income-chart">
        <div class="report-chart-card__heading">
          <div>
            <p class="page-heading__eyebrow">INCOME TREND</p>
            <h2 class="h5">Monthly rental income</h2>
            <p class="report-chart-card__subtitle">Confirmed payments over the last 6 months</p>
          </div>
          <label v-if="availableCurrencies.length > 1" class="report-currency-select">
            <span class="visually-hidden">Chart currency</span>
            <select v-model="selectedCurrency" class="form-select form-select-sm">
              <option
                v-for="currency in availableCurrencies"
                :key="currency"
                :value="currency"
              >
                {{ currency }}
              </option>
            </select>
          </label>
          <span v-else-if="selectedCurrency" class="report-currency-badge">
            {{ selectedCurrency }}
          </span>
          <span class="report-income-legend">
            <i aria-hidden="true"></i>
            Total
          </span>
        </div>

        <p v-if="!hasChartIncome" class="report-chart-empty">
          No confirmed rental income for this period.
        </p>
        <svg
          v-else
          class="report-income-svg"
          viewBox="0 0 640 270"
          role="img"
          :aria-label="`Monthly rental income in ${selectedCurrency}`"
        >
          <g v-for="tick in chartTicks" :key="tick.index">
            <line
              x1="66"
              :y1="tick.y"
              x2="620"
              :y2="tick.y"
              class="report-chart-gridline"
            />
            <text
              x="57"
              :y="tick.y + 4"
              text-anchor="end"
              class="report-chart-axis-label"
            >
              {{ formatAxisAmount(tick.value) }}
            </text>
          </g>
          <g v-for="(month, index) in chartData" :key="month.key">
            <rect
              :x="89 + index * 88"
              :y="215 - barHeight(month.amount)"
              width="42"
              :height="barHeight(month.amount)"
              rx="5"
              class="report-income-bar"
            >
              <title>
                {{ month.label }}:
                {{ formatCurrencyAmount(month.amount * (selectedCurrency === 'USD' ? 100 : 1), selectedCurrency) }}
              </title>
            </rect>
            <text
              :x="110 + index * 88"
              y="247"
              text-anchor="middle"
              class="report-chart-month-label"
            >
              {{ month.shortLabel }}
            </text>
          </g>
        </svg>
      </section>

      <section class="card card-body report-chart-card report-occupancy-chart">
        <div class="report-chart-card__heading">
          <div>
            <p class="page-heading__eyebrow">UNIT STATUS</p>
            <h2 class="h5">Room occupancy</h2>
          </div>
        </div>
        <div class="report-occupancy-content">
          <svg
            class="report-occupancy-svg"
            viewBox="0 0 200 200"
            role="img"
            :aria-label="`Room status across ${occupancyTotal} rooms`"
          >
            <circle
              cx="100"
              cy="100"
              r="66"
              class="report-occupancy-track"
            />
            <circle
              v-for="segment in occupancySegments"
              :key="segment.label"
              cx="100"
              cy="100"
              r="66"
              fill="none"
              :stroke="segment.color"
              :stroke-dasharray="segment.dashArray"
              :stroke-dashoffset="segment.dashOffset"
              class="report-occupancy-segment"
            />
            <text
              x="100"
              y="96"
              text-anchor="middle"
              class="report-occupancy-total"
            >
              {{ occupancyTotal }}
            </text>
            <text
              x="100"
              y="116"
              text-anchor="middle"
              class="report-occupancy-caption"
            >
              total rooms
            </text>
          </svg>
          <ul class="report-occupancy-legend">
            <li v-for="item in occupancyItems" :key="item.label">
              <span class="report-legend-label">
                <i :style="{ backgroundColor: item.color }" aria-hidden="true" />
                {{ item.label }}
              </span>
              <strong>{{ item.value }}</strong>
            </li>
          </ul>
        </div>
      </section>
    </div>
  </main>
</template>

<style scoped>
.reports-page {
  color: #263248;
}

.report-chart-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.65fr) minmax(300px, 1fr);
  gap: 1.15rem;
  margin-top: 1.25rem;
  margin-bottom: 1.4rem;
}

.report-chart-card {
  min-width: 0;
  min-height: 340px;
  padding: 1.4rem;
  border: 1px solid #e8ebf2;
  border-radius: 16px;
  box-shadow: 0 8px 26px rgb(31 47 77 / 5%);
}

.report-chart-card__heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1rem;
}

.report-chart-card__heading .page-heading__eyebrow {
  margin-bottom: 0.35rem;
  color: #788198;
  font-size: 0.68rem;
  font-weight: 750;
  letter-spacing: 0.1em;
}

.report-chart-card__heading h2 {
  margin: 0;
  color: #273148;
  font-weight: 700;
}

.report-chart-card__subtitle {
  margin: 0.35rem 0 0;
  color: #8790a3;
  font-size: 0.78rem;
}

.report-currency-select {
  width: 92px;
}

.report-currency-badge {
  padding: 0.35rem 0.65rem;
  border-radius: 8px;
  background: #f0f2ff;
  color: #5965df;
  font-size: 0.76rem;
  font-weight: 700;
}

.report-income-svg {
  display: block;
  width: 100%;
  overflow: visible;
}

.report-chart-gridline {
  stroke: #edf0f5;
  stroke-dasharray: 4 5;
  stroke-width: 1;
}

.report-chart-axis-label,
.report-chart-month-label {
  fill: #9098a9;
  font-family: inherit;
  font-size: 11px;
}

.report-income-bar {
  fill: #626de3;
  transition: opacity 150ms ease;
}

.report-income-bar:hover {
  opacity: 0.78;
}

.report-chart-empty {
  display: grid;
  min-height: 225px;
  margin: 0;
  place-items: center;
  color: #8790a3;
  font-size: 0.9rem;
}

.report-occupancy-content {
  display: flex;
  min-height: 235px;
  align-items: center;
  justify-content: center;
  gap: 1.3rem;
}

.report-occupancy-svg {
  width: min(52%, 210px);
  flex: 0 1 210px;
  overflow: visible;
}

.report-occupancy-track,
.report-occupancy-segment {
  fill: none;
  stroke-width: 20;
}

.report-occupancy-track {
  stroke: #f0f2f6;
}

.report-occupancy-segment {
  transform: rotate(-90deg);
  transform-origin: 100px 100px;
}

.report-occupancy-total {
  fill: #273148;
  font-size: 28px;
  font-weight: 750;
}

.report-occupancy-caption {
  fill: #8790a3;
  font-size: 10px;
}

.report-occupancy-legend {
  display: grid;
  min-width: 115px;
  gap: 0.9rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.report-occupancy-legend li,
.report-legend-label {
  display: flex;
  align-items: center;
}

.report-occupancy-legend li {
  justify-content: space-between;
  gap: 1rem;
  color: #4a556b;
  font-size: 0.8rem;
}

.report-occupancy-legend strong {
  color: #273148;
}

.report-legend-label {
  gap: 0.45rem;
}

.report-legend-label i {
  width: 9px;
  height: 9px;
  border-radius: 50%;
}

.income-report-card {
  overflow: visible;
  margin-top: 0;
  position: relative;
  z-index: 1;
}

.income-report-card :deep(.date-picker__trigger) {
  min-height: 48px;
}

.income-report-card :deep(.date-picker__popover) {
  z-index: 80;
}

.report-date-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 0.55rem;
  margin-bottom: 1rem;
}

.report-export-button {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  white-space: nowrap;
}

.report-export-button svg {
  width: 15px;
  height: 15px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.7;
}

.report-income-legend {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  color: #647087;
  font-size: 0.76rem;
}

.report-income-legend i {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #626de3;
}

.income-report-result > span {
  min-width: 145px;
}

.income-report-result > p {
  color: #788198;
}

@media (max-width: 900px) {
  .report-chart-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .report-chart-card {
    min-height: 310px;
  }
}

@media (max-width: 560px) {
  .report-chart-card {
    min-height: auto;
    padding: 1rem;
  }

  .report-income-svg {
    min-height: 190px;
  }

  .report-occupancy-content {
    min-height: 190px;
    gap: 0.8rem;
  }

  .report-occupancy-svg {
    width: 48%;
  }
}
</style>
