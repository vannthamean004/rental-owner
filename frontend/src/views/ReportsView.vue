<script setup>
import { onMounted, ref } from 'vue';
import PageHeading from '../components/PageHeading.vue';
import {
  getDashboard,
  getIncomeReport
} from '../services/report-api.js';

const dashboard = ref(null);
const report = ref(null);
const startDate = ref('');
const endDate = ref('');
const isLoading = ref(true);
const errorMessage = ref('');

async function loadDashboard() {
  isLoading.value = true;
  errorMessage.value = '';
  try {
    dashboard.value = await getDashboard();
  } catch (error) {
    errorMessage.value =
      error.message || 'Unable to load dashboard';
  } finally {
    isLoading.value = false;
  }
}

async function loadReport() {
  if (!startDate.value || !endDate.value) {
    errorMessage.value =
      'Start date and end date are required';
    return;
  }
  errorMessage.value = '';
  try {
    report.value =
      await getIncomeReport(
        startDate.value,
        endDate.value
      );
  } catch (error) {
    report.value = null;
    errorMessage.value =
      error.message || 'Unable to load income report';
  }
}

onMounted(loadDashboard);
</script>

<template>
  <main class="container py-5">
    <PageHeading
      eyebrow="INSIGHTS"
      title="Reports"
      description="Review occupancy, invoice status, maintenance, and rental income."
    />
    <p v-if="errorMessage" class="alert alert-danger" role="alert">
      {{ errorMessage }}
    </p>
    <p v-if="isLoading" class="text-secondary">Loading dashboard...</p>
    <div v-else-if="dashboard" class="row g-3 mb-4 report-stat-grid">
      <div class="col-md-4">
        <div class="card card-body report-stat-card report-stat-card--units">
          <h2 class="h6">Units</h2>
          <strong>{{ dashboard.units.occupied }}</strong>
          <p class="mb-0">Occupied</p>
          <small>
            {{ dashboard.units.vacant }} vacant
            <span aria-hidden="true">·</span>
            {{ dashboard.units.inactive }} inactive
          </small>
        </div>
      </div>
      <div class="col-md-4">
        <div class="card card-body report-stat-card report-stat-card--invoices">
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
        <p>Choose a date range to calculate payment totals.</p>
      </div>
      <div class="row g-3">
        <div class="col-md-5">
          <label class="form-label" for="income-start">Start date</label>
          <input
            id="income-start"
            v-model="startDate"
            type="date"
            class="form-control"
          >
        </div>
        <div class="col-md-5">
          <label class="form-label" for="income-end">End date</label>
          <input
            id="income-end"
            v-model="endDate"
            type="date"
            class="form-control"
          >
        </div>
        <div class="col-md-2 d-flex align-items-end">
          <button class="btn btn-primary w-100" type="submit">
            Generate
          </button>
        </div>
      </div>
      <p v-if="report" class="income-report-result mt-3 mb-0">
        <span>
          <small>Total income</small>
          <strong>{{ report.incomeCents }} cents</strong>
        </span>
        <span>
          <small>Payments received</small>
          <strong>{{ report.paymentCount }}</strong>
        </span>
      </p>
    </form>
  </main>
</template>
