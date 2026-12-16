<script setup>
import { onMounted, ref } from 'vue';
import PageHeading from '../components/PageHeading.vue';
import StatusBadge from '../components/StatusBadge.vue';
import {
  createBillingPeriod,
  listBillingPeriods
} from '../services/billing-period-api.js';
import { listLeases } from '../services/lease-api.js';

const billingPeriods = ref([]);
const leases = ref([]);
const isLoading = ref(true);
const isSubmitting = ref(false);
const errorMessage = ref('');
const form = ref({
  leaseId: '',
  periodStart: '',
  periodEnd: '',
  dueDate: '',
  status: 'draft'
});

async function loadData() {
  isLoading.value = true;
  errorMessage.value = '';

  try {
    const [periodList, leaseList] = await Promise.all([
      listBillingPeriods(),
      listLeases()
    ]);
    billingPeriods.value = periodList;
    leases.value = leaseList;
    if (!form.value.leaseId && leaseList.length) {
      form.value.leaseId = leaseList[0].id;
    }
  } catch (error) {
    errorMessage.value =
      error.message || 'Unable to load billing periods';
  } finally {
    isLoading.value = false;
  }
}

function resetForm() {
  form.value = {
    leaseId: leases.value[0]?.id ?? '',
    periodStart: '',
    periodEnd: '',
    dueDate: '',
    status: 'draft'
  };
}

async function submit() {
  isSubmitting.value = true;
  errorMessage.value = '';

  try {
    await createBillingPeriod({
      leaseId: Number(form.value.leaseId),
      periodStart: form.value.periodStart,
      periodEnd: form.value.periodEnd,
      dueDate: form.value.dueDate,
      status: form.value.status
    });
    resetForm();
    await loadData();
  } catch (error) {
    errorMessage.value =
      error.message || 'Unable to create billing period';
  } finally {
    isSubmitting.value = false;
  }
}

onMounted(loadData);
</script>

<template>
  <main class="container py-5">
    <PageHeading
      eyebrow="BILLING"
      title="Billing periods"
      description="Set rental billing cycles and track important due dates."
    />

    <p v-if="errorMessage" class="alert alert-danger" role="alert">
      {{ errorMessage }}
    </p>

    <form class="card card-body mb-4" @submit.prevent="submit" novalidate>
      <h2 class="h5">Create billing period</h2>
      <div class="row g-3">
        <div class="col-md-3">
          <label class="form-label" for="billing-lease">Lease</label>
          <select
            id="billing-lease"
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
          <label class="form-label" for="billing-period-start">Period start</label>
          <input
            id="billing-period-start"
            v-model="form.periodStart"
            type="date"
            class="form-control"
            required
          >
        </div>
        <div class="col-md-3">
          <label class="form-label" for="billing-period-end">Period end</label>
          <input
            id="billing-period-end"
            v-model="form.periodEnd"
            type="date"
            class="form-control"
            required
          >
        </div>
        <div class="col-md-3">
          <label class="form-label" for="billing-due-date">Due date</label>
          <input
            id="billing-due-date"
            v-model="form.dueDate"
            type="date"
            class="form-control"
            required
          >
        </div>
        <div class="col-md-3">
          <label class="form-label" for="billing-period-status">Status</label>
          <select
            id="billing-period-status"
            v-model="form.status"
            class="form-select"
          >
            <option value="draft">Draft</option>
            <option value="open">Open</option>
            <option value="closed">Closed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
      </div>
      <div class="mt-3">
        <button
          class="btn btn-primary"
          type="submit"
          :disabled="isSubmitting"
        >
          {{ isSubmitting ? 'Saving...' : 'Create billing period' }}
        </button>
      </div>
    </form>

    <p v-if="isLoading" class="text-secondary">Loading billing periods...</p>
    <div v-else-if="billingPeriods.length" class="table-responsive">
      <table class="table align-middle">
        <thead>
          <tr>
            <th>Lease ID</th>
            <th>Period start</th>
            <th>Period end</th>
            <th>Due date</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="period in billingPeriods" :key="period.id">
            <td>{{ period.leaseId }}</td>
            <td>{{ period.periodStart }}</td>
            <td>{{ period.periodEnd }}</td>
            <td>{{ period.dueDate }}</td>
            <td><StatusBadge :status="period.status" /></td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="text-muted">No billing periods found.</p>
  </main>
</template>
