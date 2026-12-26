<script setup>
import { computed, onMounted, ref } from 'vue';
import PageHeading from '../components/PageHeading.vue';
import StatusBadge from '../components/StatusBadge.vue';
import DatePicker from '../components/DatePicker.vue';
import StyledSelect from '../components/StyledSelect.vue';
import {
  createLease,
  listLeases,
  terminateLease,
  updateLease
} from '../services/lease-api.js';
import { listBuildings } from '../services/building-api.js';
import { listTenants } from '../services/tenant-api.js';
import { listUnits } from '../services/unit-api.js';
import { formatRoomLabel } from '../utils/room-label.js';

const leases = ref([]);
const tenants = ref([]);
const units = ref([]);
const buildings = ref([]);
const isLoading = ref(true);
const isSubmitting = ref(false);
const errorMessage = ref('');
const editingId = ref(null);
const searchQuery = ref('');
const statusFilter = ref('all');
const statusOptions = [
  { value: 'all', label: 'All', color: '#6558dc' },
  { value: 'draft', label: 'Draft', color: '#98a3b3' },
  { value: 'active', label: 'Active', color: '#20ad82' },
  { value: 'terminated', label: 'Terminated', color: '#e45459' },
  { value: 'expired', label: 'Expired', color: '#e9a11b' }
];
const leaseStatusOptions = statusOptions.filter(
  (option) => option.value !== 'all'
);
const tenantOptions = computed(() =>
  tenants.value.map((tenant) => ({
    value: tenant.id,
    label: tenant.fullName
  }))
);
const unitOptions = computed(() =>
  units.value.map((unit) => {
    const building = buildings.value.find(
      (item) => String(item.id) === String(unit.buildingId)
    );
    return {
      value: unit.id,
      label: building
        ? `${formatRoomLabel(unit.unitNumber)} - ${building.name}`
        : formatRoomLabel(unit.unitNumber)
    };
  })
);
const form = ref({
  tenantId: '',
  unitId: '',
  startDate: '',
  endDate: '',
  monthlyRent: '',
  depositAmount: '',
  status: 'draft'
});

const filteredLeases = computed(() => {
  const query = searchQuery.value.trim().toLowerCase();
  return leases.value.filter((lease) => {
    const tenant = tenants.value.find((item) => item.id === lease.tenantId);
    const unit = units.value.find((item) => item.id === lease.unitId);
    const matchesStatus = statusFilter.value === 'all' ||
      lease.status === statusFilter.value;
    const searchableText = [
      tenant?.fullName || '',
      unit?.unitNumber || '',
      unit ? formatRoomLabel(unit.unitNumber) : ''
    ].join(' ').toLowerCase();
    return matchesStatus && (!query || searchableText.includes(query));
  });
});

async function loadData() {
  isLoading.value = true;
  errorMessage.value = '';

  try {
    const [leaseList, tenantList, unitList, buildingList] = await Promise.all([
      listLeases(),
      listTenants(),
      listUnits(),
      listBuildings()
    ]);
    leases.value = leaseList;
    tenants.value = tenantList;
    units.value = unitList;
    buildings.value = buildingList;

    if (!form.value.tenantId && tenantList.length) {
      form.value.tenantId = tenantList[0].id;
    }
    if (!form.value.unitId && unitList.length) {
      form.value.unitId = unitList[0].id;
    }
  } catch (error) {
    errorMessage.value =
      error.message || 'Unable to load leases, tenants, rooms or buildings';
  } finally {
    isLoading.value = false;
  }
}

function startEdit(lease) {
  editingId.value = lease.id;
  form.value = {
    tenantId: lease.tenantId,
    unitId: lease.unitId,
    startDate: lease.startDate,
    endDate: lease.endDate,
    monthlyRent: lease.monthlyRent == null
      ? ''
      : (lease.monthlyRent / 100).toFixed(2),
    depositAmount: lease.depositAmount == null
      ? ''
      : (lease.depositAmount / 100).toFixed(2),
    status: lease.status
  };
}

function resetForm() {
  editingId.value = null;
  form.value = {
    tenantId: tenants.value[0]?.id ?? '',
    unitId: units.value[0]?.id ?? '',
    startDate: '',
    endDate: '',
    monthlyRent: '',
    depositAmount: '',
    status: 'draft'
  };
}

function buildPayload() {
  const monthlyRent = Number(form.value.monthlyRent || 0);
  const depositAmount = Number(form.value.depositAmount || 0);
  return {
    tenantId: Number(form.value.tenantId),
    unitId: Number(form.value.unitId),
    startDate: form.value.startDate,
    endDate: form.value.endDate,
    monthlyRent: Math.round(monthlyRent * 100),
    depositAmount: Math.round(depositAmount * 100),
    status: form.value.status
  };
}

function tenantName(tenantId) {
  return tenants.value.find((tenant) => tenant.id === tenantId)?.fullName
    || `Tenant ${tenantId}`;
}

function unitNumber(unitId) {
  const room = units.value.find((unit) => unit.id === unitId);
  return formatRoomLabel(room?.unitNumber || unitId);
}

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

function formatMoney(amountInCents) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD'
  }).format(Number(amountInCents || 0) / 100);
}

async function submit() {
  if (!form.value.startDate) {
    errorMessage.value = 'Start date is required';
    return;
  }

  isSubmitting.value = true;
  errorMessage.value = '';

  try {
    const payload = buildPayload();
    if (editingId.value) {
      await updateLease(editingId.value, payload);
    } else {
      await createLease(payload);
    }
    resetForm();
    await loadData();
  } catch (error) {
    errorMessage.value = error.message || 'Unable to save lease';
  } finally {
    isSubmitting.value = false;
  }
}

async function terminate(leaseId) {
  errorMessage.value = '';
  try {
    await terminateLease(leaseId);
    await loadData();
  } catch (error) {
    errorMessage.value = error.message || 'Unable to terminate lease';
  }
}

onMounted(loadData);
</script>

<template>
  <main class="container py-5 leases-page">
    <PageHeading
      eyebrow="RESIDENTS"
      title="Leases"
      description="Manage tenancy terms, rent, deposits, and contract status."
    />

    <p v-if="errorMessage" class="alert alert-danger" role="alert">
      {{ errorMessage }}
    </p>

    <form class="card card-body lease-form-card" @submit.prevent="submit" novalidate>
      <h2 class="lease-section-title">
        {{ editingId ? 'Edit lease' : 'Create lease' }}
      </h2>
      <div class="lease-form-grid">
        <div class="lease-field">
          <label class="form-label" for="lease-tenant">Tenant</label>
          <StyledSelect
            id="lease-tenant"
            v-model="form.tenantId"
            class="lease-form-select"
            label="Tenant"
            placeholder="Select tenant"
            empty-message="No tenants found. Add a tenant first."
            :options="tenantOptions"
          />
        </div>
        <div class="lease-field">
          <label class="form-label" for="lease-unit">Room</label>
          <StyledSelect
            id="lease-unit"
            v-model="form.unitId"
            class="lease-form-select"
            label="Room"
            placeholder="Select room"
            empty-message="No rooms found. Add a room first."
            :options="unitOptions"
          />
        </div>
        <div class="lease-field">
          <label class="form-label" for="lease-start-date">Start date</label>
          <DatePicker
            id="lease-start-date"
            v-model="form.startDate"
            label="Start date"
          />
        </div>
        <div class="lease-field">
          <label class="form-label" for="lease-end-date">End date (optional)</label>
          <DatePicker
            id="lease-end-date"
            v-model="form.endDate"
            label="End date"
          />
          <div class="lease-field-help">
            Leave blank if unknown.
          </div>
        </div>
        <div class="lease-field">
          <label class="form-label" for="lease-monthly-rent">Monthly rent (USD)</label>
          <div class="lease-money-input">
            <span aria-hidden="true">$</span>
            <input
              id="lease-monthly-rent"
              v-model="form.monthlyRent"
              type="number"
              min="0"
              step="0.01"
              class="form-control"
              placeholder="0.00"
            >
          </div>
        </div>
        <div class="lease-field">
          <label class="form-label" for="lease-deposit">Deposit (USD)</label>
          <div class="lease-money-input">
            <span aria-hidden="true">$</span>
            <input
              id="lease-deposit"
              v-model="form.depositAmount"
              type="number"
              min="0"
              step="0.01"
              class="form-control"
              placeholder="0.00"
            >
          </div>
        </div>
        <div class="lease-field">
          <label class="form-label" for="lease-status">Status</label>
          <StyledSelect
            id="lease-status"
            v-model="form.status"
            class="lease-form-select"
            label="Status"
            :options="leaseStatusOptions"
            dots
          />
        </div>
        <div class="lease-form-actions">
          <button class="btn btn-primary" type="submit" :disabled="isSubmitting">
            <svg v-if="!editingId" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d="M10 4v12M4 10h12" />
            </svg>
            {{ isSubmitting ? 'Saving...' : (editingId ? 'Update lease' : 'Create lease') }}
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

    <p v-if="isLoading" class="text-secondary">Loading leases...</p>
    <section v-else class="card lease-list-card">
      <div class="lease-list-toolbar">
        <h2>Leases</h2>
        <div class="lease-list-controls">
          <label class="lease-search">
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <circle cx="8.8" cy="8.8" r="5.6" />
              <path d="m13 13 4 4" />
            </svg>
            <span class="visually-hidden">Search leases by tenant or room</span>
            <input
              v-model="searchQuery"
              type="search"
              placeholder="Search tenant or room..."
            >
          </label>
          <div class="lease-filter">
            <StyledSelect
              id="lease-status-filter"
              v-model="statusFilter"
              label="Filter leases by status"
              prefix="Status: "
              :options="statusOptions"
            >
              <template #option="{ option }">
                <span class="lease-filter__option">
                  <span
                    class="lease-filter__dot"
                    :style="{ backgroundColor: option.color }"
                    aria-hidden="true"
                  ></span>
                  <span>{{ option.label }}</span>
                </span>
              </template>
            </StyledSelect>
          </div>
        </div>
        <span class="lease-record-count">
          {{ filteredLeases.length }}
          {{ filteredLeases.length === 1 ? 'lease' : 'leases' }}
        </span>
      </div>
      <div v-if="filteredLeases.length" class="lease-table-wrap">
        <table class="lease-table">
          <thead>
            <tr>
              <th>Tenant</th>
              <th>Room</th>
              <th>Start</th>
              <th>End</th>
              <th>Monthly rent</th>
              <th>Deposit</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="lease in filteredLeases" :key="lease.id">
              <td>
                <span class="lease-tenant">
                  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <circle cx="10" cy="7" r="3" />
                    <path d="M4.5 17v-1a5.5 5.5 0 0 1 11 0v1Z" />
                  </svg>
                  {{ tenantName(lease.tenantId) }}
                </span>
              </td>
              <td>{{ unitNumber(lease.unitId) }}</td>
              <td>{{ formatDate(lease.startDate) }}</td>
              <td>{{ lease.endDate ? formatDate(lease.endDate) : 'Ongoing' }}</td>
              <td>{{ formatMoney(lease.monthlyRent) }}</td>
              <td>{{ formatMoney(lease.depositAmount) }}</td>
              <td>
                <span class="lease-status">
                  <StatusBadge :status="lease.status" />
                </span>
              </td>
              <td class="lease-actions">
                <button
                  class="btn btn-sm btn-outline-primary lease-edit-button"
                  type="button"
                  @click="startEdit(lease)"
                >
                  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <path d="M11.5 4.5 15.5 8.5M3 17l3.7-.8L16 6.9a1.8 1.8 0 0 0-2.5-2.5L4.2 13.7 3 17Z" />
                  </svg>
                  Edit
                </button>
                <button
                  v-if="lease.status !== 'terminated'"
                  class="btn btn-sm btn-outline-danger lease-terminate-button"
                  type="button"
                  @click="terminate(lease.id)"
                >
                  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <path d="M4 6h12m-10 0 .7 11h6.6L14 6M8 6V3h4v3m-3 3v5m2-5v5" />
                  </svg>
                  Terminate
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="lease-empty">
        {{ leases.length ? 'No leases match your filters.' : 'No leases found.' }}
      </p>
    </section>
  </main>
</template>

<style scoped>
.leases-page {
  max-width: 1120px;
}

.lease-form-card,
.lease-list-card {
  border: 1px solid #e5e8ef;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 3px 12px rgba(27, 38, 74, 0.035);
}

.lease-form-card {
  gap: 0;
  margin-bottom: 1rem;
  overflow: visible;
  padding: var(--workspace-card-inset) !important;
}

.lease-section-title,
.lease-list-toolbar h2 {
  margin: 0;
  color: #20283a;
  font-size: 1rem;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.lease-form-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  align-items: start;
  gap: 1rem;
  margin-top: 1rem;
}

.lease-field {
  min-width: 0;
}

.lease-field .form-label {
  margin-bottom: 0.38rem;
  color: #465064;
  font-size: 0.72rem;
  font-weight: 600;
}

.lease-field .form-control,
.lease-field .form-select {
  min-height: 38px;
  border-color: #dce1e9;
  border-radius: 7px;
  font-size: 0.78rem;
}

.lease-form-select :deep(.styled-select__trigger) {
  min-height: 38px;
  padding: 0.5rem 0.65rem;
  border-color: #dce1e9;
  border-radius: 7px;
  font-size: 0.78rem;
}

.lease-form-select :deep(.styled-select__option) {
  min-height: 40px;
  padding: 0.55rem 0.65rem;
  font-size: 0.8rem;
}

.lease-form-select :deep(.styled-select__option.is-selected) {
  background: #eef0ff;
  color: #5646b8;
}

.lease-field-help {
  margin-top: 0.28rem;
  color: #858da0;
  font-size: 0.62rem;
}

.lease-money-input {
  display: flex;
  height: 38px;
  overflow: hidden;
  border: 1px solid #dce1e9;
  border-radius: 7px;
  background: #fff;
}

.lease-money-input > span {
  display: grid;
  width: 32px;
  flex: 0 0 auto;
  place-items: center;
  border-right: 1px solid #dce1e9;
  color: #657086;
  background: #f8f9fb;
  font-size: 0.78rem;
}

.lease-money-input .form-control {
  min-width: 0;
  min-height: 0;
  border: 0;
  border-radius: 0;
}

.lease-form-actions {
  display: flex;
  align-self: end;
  gap: 0.5rem;
}

.lease-form-actions .btn {
  display: inline-flex;
  width: 100%;
  min-height: 34px;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  padding: 0.38rem 0.7rem;
  border-radius: 7px;
  font-size: 0.73rem;
  white-space: nowrap;
}

.lease-form-actions svg,
.lease-tenant svg,
.lease-edit-button svg,
.lease-terminate-button svg {
  width: 15px;
  height: 15px;
  flex: 0 0 auto;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.5;
}

.lease-list-card {
  overflow: hidden;
}

.lease-list-toolbar {
  display: flex;
  min-height: 74px;
  align-items: center;
  gap: 1rem;
  padding: 0.85rem var(--workspace-card-inset);
}

.lease-list-controls {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  margin-left: auto;
}

.lease-search {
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

.lease-search {
  width: 230px;
}

.lease-search svg {
  width: 14px;
  height: 14px;
  flex: 0 0 auto;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-width: 1.5;
}

.lease-search input {
  width: 100%;
  min-width: 0;
  border: 0;
  outline: 0;
  color: #354056;
  background: transparent;
  font-size: 0.74rem;
}

.lease-filter {
  width: 170px;
  flex: 0 0 auto;
}

.lease-filter :deep(.styled-select__trigger) {
  min-height: 36px;
  padding: 0 0.6rem;
  border-color: #dce1e9;
  border-radius: 7px;
  font-size: 0.74rem;
}

.lease-filter :deep(.styled-select__option) {
  min-height: 40px;
  padding: 0.55rem 0.65rem;
  font-size: 0.78rem;
}

.lease-filter :deep(.styled-select__option.is-selected) {
  background: #f0edff;
  color: #5b45c5;
}

.lease-filter__option {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}

.lease-filter__dot {
  width: 9px;
  height: 9px;
  flex: 0 0 9px;
  border-radius: 50%;
}

.lease-record-count {
  color: #778198;
  font-size: 0.7rem;
  white-space: nowrap;
}

.lease-table-wrap {
  overflow-x: auto;
  border-top: 1px solid #eaedf2;
}

.lease-table {
  width: 100%;
  min-width: 960px;
  margin: 0;
  border-collapse: collapse;
  color: #364157;
  font-size: 0.74rem;
}

.lease-table thead th {
  padding: 0.7rem var(--workspace-card-inset);
  border-bottom: 1px solid #e9edf4;
  color: #7d879a;
  font-size: 0.6rem;
  font-weight: 750;
  letter-spacing: 0.04em;
  text-align: left;
  text-transform: uppercase;
  white-space: nowrap;
}

.lease-table tbody td {
  padding: 0.78rem var(--workspace-card-inset);
  border-bottom: 1px solid #edf0f5;
  vertical-align: middle;
  white-space: nowrap;
}

.lease-table tbody tr:last-child td {
  border-bottom: 0;
}

.lease-tenant {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  color: #273147;
  font-weight: 650;
}

.lease-tenant svg {
  padding: 2px;
  box-sizing: content-box;
  border-radius: 50%;
  color: #667185;
  background: #eef1f5;
}

.lease-status :deep(.status-badge) {
  text-transform: capitalize;
}

.lease-actions {
  text-align: right;
}

.lease-actions > .btn + .btn {
  margin-left: 0.3rem;
}

.lease-edit-button,
.lease-terminate-button {
  display: inline-flex;
  min-height: 32px;
  align-items: center;
  justify-content: center;
  gap: 0.28rem;
  padding: 0.32rem 0.5rem;
  border-color: #dfe3eb !important;
  color: #424b5e !important;
  background: #fff !important;
  font-size: 0.66rem;
  white-space: nowrap;
}

.lease-empty {
  margin: 0;
  padding: 1.25rem var(--workspace-card-inset);
  color: #778198;
  font-size: 0.82rem;
}

@media (max-width: 950px) {
  .lease-form-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 600px) {
  .lease-form-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 0.8rem;
  }

  .lease-form-actions {
    flex-direction: column;
  }

  .lease-list-toolbar {
    align-items: stretch;
    flex-direction: column;
  }

  .lease-list-controls {
    align-items: stretch;
    flex-direction: column;
    margin-left: 0;
  }

  .lease-search,
  .lease-filter {
    width: 100%;
  }

  .lease-record-count {
    align-self: flex-end;
  }
}
</style>
