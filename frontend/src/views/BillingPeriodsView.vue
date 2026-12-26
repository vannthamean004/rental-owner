<script setup>
import { computed, onMounted, ref } from 'vue';
import PageHeading from '../components/PageHeading.vue';
import StatusBadge from '../components/StatusBadge.vue';
import StyledSelect from '../components/StyledSelect.vue';
import DatePicker from '../components/DatePicker.vue';
import {
  createBillingPeriod,
  listBillingPeriods,
  updateBillingPeriod
} from '../services/billing-period-api.js';
import { listLeases } from '../services/lease-api.js';
import { listUnits } from '../services/unit-api.js';
import { formatRoomLabel } from '../utils/room-label.js';

const billingPeriods = ref([]);
const leases = ref([]);
const rooms = ref([]);
const isLoading = ref(true);
const isSubmitting = ref(false);
const errorMessage = ref('');
const editingId = ref(null);
const searchQuery = ref('');
const statusFilter = ref('all');
const statusFilterOptions = [
  { value: 'all', label: 'All', color: '#6558dc' },
  { value: 'draft', label: 'Draft', color: '#e9a11b' },
  { value: 'open', label: 'Open', color: '#20ad82' },
  { value: 'closed', label: 'Closed', color: '#718096' },
  { value: 'cancelled', label: 'Cancelled', color: '#e45459' }
];
const billingStatusOptions = statusFilterOptions.filter(
  (option) => option.value !== 'all'
);
const leaseOptions = computed(() =>
  leases.value.map((lease) => ({
    value: lease.id,
    label: `Lease ${lease.id} - ${roomLabel(lease.unitId)}`,
    icon: '🏢'
  }))
);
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
      lease ? roomLabel(lease.unitId) : ''
    ].join(' ').toLowerCase();
    return matchesStatus &&
      (!query || searchableText.includes(query));
  });
});

async function loadData() {
  isLoading.value = true;
  errorMessage.value = '';

  try {
    const [periodList, leaseList, roomList] = await Promise.all([
      listBillingPeriods(),
      listLeases(),
      listUnits()
    ]);
    billingPeriods.value = periodList;
    leases.value = leaseList;
    rooms.value = roomList;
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

function roomLabel(unitId) {
  const room = rooms.value.find((item) => item.id === unitId);
  return formatRoomLabel(room?.unitNumber || unitId);
}

function leaseRoomLabel(leaseId) {
  const lease = leases.value.find((item) => item.id === leaseId);
  return lease ? roomLabel(lease.unitId) : `Lease ${leaseId}`;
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
          <StyledSelect
            id="billing-lease"
            v-model="form.leaseId"
            class="billing-form-select"
            label="Lease"
            placeholder="Select lease"
            empty-message="No leases available"
            :options="leaseOptions"
            :disabled="Boolean(editingId)"
          >
            <template #selected="{ option }">
              <span class="billing-lease-option">
                <span aria-hidden="true">{{ option?.icon || '🏢' }}</span>
                <span>{{ option?.label || 'Select lease' }}</span>
              </span>
            </template>
            <template #option="{ option }">
              <span class="billing-lease-option">
                <span aria-hidden="true">{{ option.icon }}</span>
                <span>{{ option.label }}</span>
              </span>
            </template>
          </StyledSelect>
        </div>
        <div class="billing-field">
          <label class="form-label" for="billing-period-start">Period start</label>
          <DatePicker
            id="billing-period-start"
            v-model="form.periodStart"
            label="Period start"
          />
        </div>
        <div class="billing-field">
          <label class="form-label" for="billing-period-end">Period end</label>
          <DatePicker
            id="billing-period-end"
            v-model="form.periodEnd"
            label="Period end"
          />
        </div>
        <div class="billing-field">
          <label class="form-label" for="billing-due-date">Due date</label>
          <DatePicker
            id="billing-due-date"
            v-model="form.dueDate"
            label="Due date"
          />
        </div>
        <div class="billing-field">
          <label class="form-label" for="billing-period-status">Status</label>
          <StyledSelect
            id="billing-period-status"
            v-model="form.status"
            class="billing-form-select"
            label="Billing period status"
            :options="billingStatusOptions"
            dots
          />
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
            <span class="visually-hidden">Search lease or room</span>
            <input
              v-model="searchQuery"
              type="search"
              placeholder="Search lease or room..."
            >
          </label>
          <StyledSelect
            id="billing-status-filter"
            v-model="statusFilter"
            class="billing-filter"
            label="Filter by status"
            prefix="Status: "
            :options="statusFilterOptions"
          >
            <template #option="{ option }">
              <span class="billing-filter-option">
                <span
                  class="billing-filter-dot"
                  :style="{ backgroundColor: option.color }"
                  aria-hidden="true"
                ></span>
                <span>{{ option.label }}</span>
              </span>
            </template>
          </StyledSelect>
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
                <span class="billing-unit">{{ leaseRoomLabel(period.leaseId) }}</span>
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
  overflow: visible;
  padding: var(--workspace-card-inset) !important;
  position: relative;
  z-index: 2;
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

.billing-form-select :deep(.styled-select__trigger) {
  min-height: 38px;
  padding: 0.5rem 0.65rem;
  border-color: #dce1e9;
  border-radius: 7px;
  font-size: 0.78rem;
}

.billing-form-select :deep(.styled-select__option) {
  min-height: 40px;
  padding: 0.55rem 0.65rem;
  font-size: 0.8rem;
}

.billing-form-select :deep(.styled-select__option.is-selected) {
  background: #eef0ff;
  color: #5646b8;
}

.billing-lease-option {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  text-align: left;
}

.billing-lease-option > span:first-child {
  min-width: 1rem;
  text-align: center;
}

.billing-field :deep(.date-picker__trigger) {
  min-height: 38px;
  padding: 0.5rem 0.65rem;
  border-radius: 7px;
  font-size: 0.78rem;
}

.billing-field :deep(.date-picker__trigger > svg) {
  width: 16px;
  height: 16px;
  flex-basis: 16px;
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
  overflow: visible;
  position: relative;
  z-index: 1;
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

.billing-search {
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
.billing-filter :deep(.styled-select__trigger) {
  width: 100%;
  min-width: 0;
  min-height: 36px;
  outline: 0;
  color: #354056;
  background: transparent;
  font-size: 0.74rem;
}

.billing-search input {
  border: 0;
}

.billing-filter {
  width: 180px;
}

.billing-filter :deep(.styled-select__trigger) {
  padding: 0 0.6rem;
  border: 1px solid #dce1e9;
  border-radius: 7px;
}

.billing-filter-option {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}

.billing-filter-dot {
  width: 9px;
  height: 9px;
  flex: 0 0 9px;
  border-radius: 50%;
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

  .billing-filter {
    flex: 1;
    width: auto;
  }

  .billing-field :deep(.date-picker__popover) {
    right: auto;
    left: 0;
  }
}
</style>
