<script setup>
import { onMounted, ref } from 'vue';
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
    <div class="d-flex align-items-center justify-content-between mb-4">
      <h1 class="h3 mb-0">Dashboard & Reports</h1>
      <RouterLink class="btn btn-outline-secondary" to="/dashboard">
        Dashboard
      </RouterLink>
    </div>
    <p v-if="errorMessage" class="alert alert-danger" role="alert">
      {{ errorMessage }}
    </p>
    <p v-if="isLoading" class="text-secondary">Loading dashboard...</p>
    <div v-else-if="dashboard" class="row g-3 mb-4">
      <div class="col-md-4">
        <div class="card card-body">
          <h2 class="h6">Units</h2>
          <p class="mb-0">
            Occupied: {{ dashboard.units.occupied }} |
            Vacant: {{ dashboard.units.vacant }} |
            Inactive: {{ dashboard.units.inactive }}
          </p>
        </div>
      </div>
      <div class="col-md-4">
        <div class="card card-body">
          <h2 class="h6">Invoices</h2>
          <p class="mb-0">
            Paid: {{ dashboard.invoices.paid }} |
            Pending: {{ dashboard.invoices.pending }} |
            Overdue: {{ dashboard.invoices.overdue }}
          </p>
        </div>
      </div>
      <div class="col-md-4">
        <div class="card card-body">
          <h2 class="h6">Maintenance</h2>
          <p class="mb-0">
            Open: {{ dashboard.maintenance.open }} |
            Assigned: {{ dashboard.maintenance.assigned }} |
            In progress: {{ dashboard.maintenance.inProgress }}
          </p>
        </div>
      </div>
    </div>

    <form class="card card-body" @submit.prevent="loadReport">
      <h2 class="h5">Income report</h2>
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
      <p v-if="report" class="mt-3 mb-0">
        Income: {{ report.incomeCents }} cents |
        Payments: {{ report.paymentCount }}
      </p>
    </form>
  </main>
</template>
