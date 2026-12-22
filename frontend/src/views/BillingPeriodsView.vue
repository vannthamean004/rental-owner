<script setup>
import { computed, onMounted, ref } from 'vue';
import PageHeading from '../components/PageHeading.vue';
import StatusBadge from '../components/StatusBadge.vue';
import {
  createBillingPeriod,
  listBillingPeriods,
  updateBillingPeriod
} from '../services/billing-period-api.js';
import { listLeases } from '../services/lease-api.js';

const billingPeriods = ref([]);
const leases = ref([]);
const isLoading = ref(true);
const isSubmitting = ref(false);
const errorMessage = ref('');
const editingId = ref(null);
const searchQuery = ref('');
const statusFilter = ref('all');
const form = ref({
  leaseId: '',
  periodStart: '',
  periodEnd: '',
  dueDate: '',
  status: 'draft'
});

const filteredBillingPeriods = computed(() => {
  const query = searchQuery.value.trim().toLowerCase();
  return billingPeriods.value.filter((period) => {
    const lease = leases.value.find(
      (item) => item.id === period.leaseId
    );
    const matchesStatus = statusFilter.value === 'all' ||
      period.status === statusFilter.value;
    const searchableText = [
      lease ? `Lease ${lease.id}` : '',
      lease ? `Unit ${lease.unitId}` : ''
    ].join(' ').toLowerCase();
    return matchesStatus &&
      (!query || searchableText.includes(query));
  });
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
  editingId.value = null;
  form.value = {
    leaseId: leases.value[0]?.id ?? '',
    periodStart: '',
    periodEnd: '',
    dueDate: '',
    status: 'draft'
  };
}

function startEdit(period) {
  editingId.value = period.id;
  form.value = {
    leaseId: period.leaseId,
    periodStart: period.periodStart,
    periodEnd: period.periodEnd,
    dueDate: period.dueDate,
    status: period.status
  };
}

async function submit() {
  isSubmitting.value = true;
  errorMessage.value = '';

  try {
    const input = {
      leaseId: Number(form.value.leaseId),
      periodStart: form.value.periodStart,
      periodEnd: form.value.periodEnd,
      dueDate: form.value.dueDate,
      status: form.value.status
    };
    if (editingId.value) {
      await updateBillingPeriod(editingId.value, input);
    } else {
      await createBillingPeriod(input);
    }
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

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(date);
}

function unitLabel(leaseId) {
  const lease = leases.value.find((item) => item.id === leaseId);
  return lease ? `Unit ${lease.unitId}` : `Lease ${leaseId}`;
}

function titleCase(value) {
  return String(value || '').replace(/(^|_)([a-z])/g, (_, separator, letter) =>
    `${separator ? ' ' : ''}${letter.toUpperCase()}`
  );
}
</script>

<template>
  <main class="container py-5 billing-periods-page">
    <PageHeading
      eyebrow="BILLING"
      title="Billing periods"
      description="Set rental billing cycles and track important due dates."
    />

    <p v-if="errorMessage" class="alert alert-danger" role="alert">
      {{ errorMessage }}
    </p>

    <form class="card card-body billing-form-card" @submit.prevent="submit" novalidate>
      <h2 class="billing-section-title">
        {{ editingId ? 'Edit billing period' : 'Create billing period' }}
      </h2>
      <div class="billing-form-grid">
        <div class="billing-field">
          <label class="form-label" for="billing-lease">Lease</label>
          <select
            id="billing-lease"
            v-model="form.leaseId"
            class="form-select"
            :disabled="Boolean(editingId)"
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
        <div class="billing-field">
          <label class="form-label" for="billing-period-start">Period start</label>
          <input
            id="billing-period-start"
            v-model="form.periodStart"
            type="date"
            class="form-control"
            required
          >
        </div>
        <div class="billing-field">
          <label class="form-label" for="billing-period-end">Period end</label>
          <input
            id="billing-period-end"
            v-model="form.periodEnd"
            type="date"
            class="form-control"
            required
          >
        </div>
        <div class="billing-field">
          <label class="form-label" for="billing-due-date">Due date</label>
          <input
            id="billing-due-date"
            v-model="form.dueDate"
            type="date"
            class="form-control"
            required
          >
        </div>
        <div class="billing-field">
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
        <div class="billing-form-actions">
          <button class="btn btn-primary" type="submit" :disabled="isSubmitting">
            <svg v-if="!editingId" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d="M10 4v12M4 10h12" />
            </svg>
            {{ isSubmitting ? 'Saving...' : (editingId ? 'Save changes' : 'Create billing period') }}
          </button>
          <button
            v-if="editingId"
            class="btn btn-outline-secondary"
            type="button"
            @click="resetForm"
          >
            Cancel
          </button>
        </div>
      </div>
    </form>

    <p v-if="isLoading" class="text-secondary">Loading billing periods...</p>
    <section v-else class="card billing-list-card">
      <div class="billing-list-toolbar">
        <div class="billing-list-filters">
          <label class="billing-search">
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <circle cx="8.8" cy="8.8" r="5.6" />
              <path d="m13 13 4 4" />
            </svg>
            <span class="visually-hidden">Search lease or unit</span>
            <input
              v-model="searchQuery"
              type="search"
              placeholder="Search lease or unit..."
            >
          </label>
          <label class="billing-filter">
            <span class="visually-hidden">Filter by status</span>
            <select v-model="statusFilter">
              <option value="all">Status: All</option>
              <option value="draft">Draft</option>
              <option value="open">Open</option>
              <option value="closed">Closed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </label>
        </div>
        <span class="billing-record-count">
          {{ filteredBillingPeriods.length }}
          {{ filteredBillingPeriods.length === 1 ? 'record' : 'records' }}
        </span>
      </div>
      <div
        v-if="filteredBillingPeriods.length"
        class="table-responsive billing-table-wrap"
      >
        <table class="table align-middle billing-table">
          <thead>
            <tr>
              <th>Lease</th>
              <th>Period start</th>
              <th>Period end</th>
              <th>Due date</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="period in filteredBillingPeriods" :key="period.id">
              <td>
                <span class="billing-unit">{{ unitLabel(period.leaseId) }}</span>
                <small>Lease {{ period.leaseId }}</small>
              </td>
              <td>{{ formatDate(period.periodStart) }}</td>
              <td>{{ formatDate(period.periodEnd) }}</td>
              <td>{{ formatDate(period.dueDate) }}</td>
              <td>
                <span class="billing-status" :class="`billing-status--${period.status}`">
                  <StatusBadge :status="titleCase(period.status)" />
                </span>
              </td>
              <td>
                <button
                  class="btn btn-sm btn-outline-primary billing-edit-button"
                  type="button"
                  @click="startEdit(period)"
                >
                  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <path d="m11.5 4.5 4 4M4 16l3.5-.8L16 6.7a1.8 1.8 0 0 0-2.5-2.5L5 12.8 4 16Z" />
                    <path d="M11 16h5" />
                  </svg>
                  Edit
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="billing-empty">
        {{ billingPeriods.length ? 'No billing periods match your filters.' : 'No billing periods found.' }}
      </p>
    </section>
  </main>
</template>

<style scoped>
.billing-periods-page {
  max-width: 1120px;
}

.billing-form-card,
.billing-list-card {
  border: 1px solid #e5e8ef;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 3px 12px rgba(27, 38, 74, 0.035);
}

.billing-form-card {
  gap: 0;
  margin-bottom: 1rem;
  padding: var(--workspace-card-inset) !important;
}

.billing-section-title {
  margin: 0;
  color: #20283a;
  font-size: 1rem;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.billing-form-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 1rem;
  margin-top: 1rem;
}

.billing-field {
  min-width: 0;
}

.billing-field .form-label {
  margin-bottom: 0.38rem;
  color: #465064;
  font-size: 0.72rem;
  font-weight: 600;
}

.billing-field .form-control,
.billing-field .form-select {
  min-height: 38px;
  border-color: #dce1e9;
  border-radius: 7px;
  font-size: 0.78rem;
}

.billing-form-actions {
  display: flex;
  align-self: end;
  gap: 0.5rem;
}

.billing-form-actions .btn {
  display: inline-flex;
  min-height: 34px;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  padding: 0.38rem 0.7rem;
  border-radius: 7px;
  font-size: 0.73rem;
}

.billing-form-actions svg,
.billing-edit-button svg {
  width: 14px;
  height: 14px;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.5;
}

.billing-list-card {
  overflow: hidden;
}

.billing-list-toolbar {
  display: flex;
  min-height: 70px;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.85rem var(--workspace-card-inset);
}

.billing-list-filters {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}

.billing-search,
.billing-filter {
  display: flex;
  min-height: 36px;
  align-items: center;
  gap: 0.45rem;
  padding: 0 0.6rem;
  border: 1px solid #dce1e9;
  border-radius: 7px;
  color: #778198;
  background: #fff;
  font-size: 0.75rem;
}

.billing-search {
  width: 248px;
}

.billing-search svg {
  width: 14px;
  height: 14px;
  flex: 0 0 auto;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-width: 1.5;
}

.billing-search input,
.billing-filter select {
  width: 100%;
  min-width: 0;
  border: 0;
  outline: 0;
  color: #354056;
  background: transparent;
  font-size: 0.74rem;
}

.billing-filter {
  width: 120px;
}

.billing-record-count {
  color: #778198;
  font-size: 0.7rem;
}

.billing-table-wrap {
  margin-top: 0 !important;
  padding: 0 !important;
  overflow-x: auto;
  border: 0 !important;
  border-top: 1px solid #eaedf2 !important;
  border-radius: 0 !important;
  box-shadow: none !important;
}

.billing-table {
  width: 100%;
  min-width: 700px !important;
  table-layout: fixed;
  font-size: 0.75rem !important;
}

.billing-table thead th {
  padding: 0.7rem var(--workspace-card-inset) !important;
  font-size: 0.6rem !important;
  letter-spacing: 0.04em !important;
}

.billing-table tbody td {
  padding: 0.78rem var(--workspace-card-inset) !important;
  white-space: nowrap;
}

.billing-table th:last-child,
.billing-table td:last-child {
  text-align: right;
}

.billing-unit,
.billing-table td small {
  display: block;
}

.billing-table td small {
  margin-top: 0.15rem;
  color: #858da0;
  font-size: 0.63rem;
}

.billing-status :deep(.status-badge) {
  font-size: 0.65rem;
  text-transform: capitalize;
}

.billing-status--draft :deep(.status-badge) {
  color: #596273;
  background: #edf0f4;
}

.billing-status--open :deep(.status-badge) {
  color: #18734c;
  background: #d8f7e9;
}

.billing-edit-button {
  display: inline-flex;
  min-width: 58px;
  align-items: center;
  justify-content: center;
  gap: 0.3rem;
  border-color: #dfe3eb !important;
  color: #424b5e !important;
  background: #fff !important;
  font-size: 0.68rem;
}

.billing-empty {
  margin: 0;
  padding: 1.25rem;
  color: #778198;
  font-size: 0.82rem;
}

@media (max-width: 900px) {
  .billing-form-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 560px) {
  .billing-periods-page {
    padding-right: 0.8rem !important;
    padding-left: 0.8rem !important;
  }

  .billing-form-card {
    padding: 1rem;
  }

  .billing-form-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 0.8rem;
  }

  .billing-form-actions .btn {
    flex: 1;
  }

  .billing-list-toolbar {
    align-items: stretch;
    flex-direction: column;
  }

  .billing-list-filters {
    flex-wrap: wrap;
  }

  .billing-search {
    flex: 1;
    width: auto;
  }
}
</style>
