<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import PageHeading from '../components/PageHeading.vue';
import StyledSelect from '../components/StyledSelect.vue';
import DatePicker from '../components/DatePicker.vue';
import {
  createMeterReading,
  listMeterReadings,
  updateMeterReading
} from '../services/meter-reading-api.js';
import { listBuildings } from '../services/building-api.js';
import { listUnits } from '../services/unit-api.js';
import { listLeases } from '../services/lease-api.js';
import { listBillingPeriods } from '../services/billing-period-api.js';
import { formatRoomLabel } from '../utils/room-label.js';

const meterReadings = ref([]);
const units = ref([]);
const buildings = ref([]);
const leases = ref([]);
const billingPeriods = ref([]);
const isLoading = ref(true);
const isSubmitting = ref(false);
const errorMessage = ref('');
const editingId = ref(null);
const autoFilledFromHistory = ref(false);
const searchQuery = ref('');
const utilityFilter = ref('all');
const unitFilter = ref('all');
const utilityOptions = [
  { value: 'water', label: 'Water', icon: '💧' },
  { value: 'electricity', label: 'Electricity', icon: '⚡' }
];
const utilityFilterOptions = [
  { value: 'all', label: 'All', color: '#6558dc' },
  ...utilityOptions
];
const unitOptions = computed(() =>
  units.value.map((unit) => {
    const building = buildings.value.find(
      (item) => String(item.id) === String(unit.buildingId)
    );
    return {
      value: unit.id,
      label: building
        ? `${formatRoomLabel(unit.unitNumber)} - ${building.name}`
        : formatRoomLabel(unit.unitNumber),
      icon: '🏢'
    };
  })
);
const unitFilterOptions = computed(() => [
  { value: 'all', label: 'All', color: '#6558dc' },
  ...unitOptions.value.map((option) => ({
    ...option,
    value: String(option.value)
  }))
]);
const defaultBillingPeriod = computed(() =>
  findDefaultBillingPeriod(form.value.unitId)
);
const defaultBillingPeriodHint = computed(() => {
  const period = defaultBillingPeriod.value;
  if (!period) {
    return 'No billing period found for this room. Enter the dates manually.';
  }
  const today = localDateString(new Date());
  const periodStart = dateOnly(period.periodStart);
  const periodEnd = dateOnly(period.periodEnd);
  if (periodStart <= today && periodEnd >= today) {
    return "Dates use this room's current billing period; adjust if needed.";
  }
  if (periodStart > today) {
    return "No current period was found; dates use this room's next scheduled period.";
  }
  return "No current or upcoming period was found; dates use the latest past period.";
});
const form = ref({
  unitId: '',
  utilityType: 'water',
  periodStart: '',
  periodEnd: '',
  previousReading: '',
  currentReading: '',
  flatRate: ''
});

const preview = computed(() => {
  if (
    form.value.previousReading === '' ||
    form.value.currentReading === '' ||
    form.value.flatRate === ''
  ) {
    return { usage: 0, amount: 0, valid: false };
  }

  const previous = Number(form.value.previousReading);
  const current = Number(form.value.currentReading);
  const flatRate = Number(form.value.flatRate);

  if (
    !Number.isFinite(previous) ||
    !Number.isFinite(current) ||
    current < previous ||
    !Number.isFinite(flatRate)
  ) {
    return { usage: 0, amount: 0, valid: false };
  }

  const usage = current - previous;
  return {
    usage,
    amount: usage * flatRate * 100,
    valid: true
  };
});

const filteredReadings = computed(() => {
  const query = searchQuery.value.trim().toLowerCase();
  return meterReadings.value.filter((reading) => {
    const unit = units.value.find(
      (item) => item.id === reading.unitId
    );
    const unitName = formatRoomLabel(unit?.unitNumber || reading.unitId);
    return (
      (utilityFilter.value === 'all' ||
        reading.utilityType === utilityFilter.value) &&
      (unitFilter.value === 'all' ||
        String(reading.unitId) === unitFilter.value) &&
      (!query ||
        `${unitName} ${reading.unitId}`.toLowerCase().includes(query))
    );
  });
});

async function loadData() {
  isLoading.value = true;
  errorMessage.value = '';

  try {
    const [
      readingList,
      unitList,
      buildingList,
      leaseList,
      billingPeriodList
    ] = await Promise.all([
      listMeterReadings(),
      listUnits(),
      listBuildings(),
      listLeases(),
      listBillingPeriods()
    ]);
    meterReadings.value = readingList;
    units.value = unitList;
    buildings.value = buildingList;
    leases.value = leaseList;
    billingPeriods.value = billingPeriodList;
    if (!form.value.unitId && unitList.length) {
      form.value.unitId = unitList[0].id;
    }
    fillDefaultPeriodDates(form.value.unitId);
    fillFromLatestReading();
  } catch (error) {
    errorMessage.value =
      error.message || 'Unable to load meter readings';
  } finally {
    isLoading.value = false;
  }
}

function findDefaultBillingPeriod(unitId) {
  if (!unitId) {
    return null;
  }
  const activeLeaseIds = new Set(
    leases.value
      .filter((lease) =>
        String(lease.unitId) === String(unitId) &&
        lease.status === 'active'
      )
      .map((lease) => String(lease.id))
  );
  const periods = billingPeriods.value.filter((period) =>
    activeLeaseIds.has(String(period.leaseId)) &&
    period.status !== 'cancelled' &&
    period.periodStart &&
    period.periodEnd
  );
  if (!periods.length) {
    return null;
  }

  const today = localDateString(new Date());
  const current = periods
    .filter((period) =>
      dateOnly(period.periodStart) <= today &&
      dateOnly(period.periodEnd) >= today
    )
    .sort((first, second) =>
      dateOnly(second.periodStart).localeCompare(dateOnly(first.periodStart))
    );
  if (current.length) {
    return current[0];
  }

  const upcoming = periods
    .filter((period) => dateOnly(period.periodStart) > today)
    .sort((first, second) =>
      dateOnly(first.periodStart).localeCompare(dateOnly(second.periodStart))
    );
  if (upcoming.length) {
    return upcoming[0];
  }

  return periods.sort((first, second) =>
    dateOnly(second.periodEnd).localeCompare(dateOnly(first.periodEnd))
  )[0];
}

function fillDefaultPeriodDates(unitId) {
  if (editingId.value) {
    return;
  }
  const period = findDefaultBillingPeriod(unitId);
  form.value.periodStart = period ? dateOnly(period.periodStart) : '';
  form.value.periodEnd = period ? dateOnly(period.periodEnd) : '';
}

function dateOnly(value) {
  return String(value || '').slice(0, 10);
}

function localDateString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function fillFromLatestReading() {
  if (editingId.value || !form.value.unitId) {
    return;
  }

  const periodStart = String(form.value.periodStart || '').slice(0, 10);
  const latestReading = meterReadings.value
    .filter((reading) =>
      String(reading.unitId) === String(form.value.unitId) &&
      reading.utilityType === form.value.utilityType &&
      (!periodStart ||
        String(reading.periodEnd || '').slice(0, 10) <= periodStart)
    )
    .sort((first, second) =>
      String(second.periodEnd || '').localeCompare(
        String(first.periodEnd || '')
      ) ||
      String(second.periodStart || '').localeCompare(
        String(first.periodStart || '')
      ) ||
      Number(second.id) - Number(first.id)
    )[0];

  if (!latestReading) {
    form.value.previousReading = '';
    form.value.flatRate = '';
    autoFilledFromHistory.value = false;
    return;
  }

  form.value.previousReading = String(latestReading.currentReading);
  form.value.flatRate =
    (Number(latestReading.flatRate) / 100).toFixed(2);
  autoFilledFromHistory.value = true;
}

watch(
  () => form.value.unitId,
  (unitId) => fillDefaultPeriodDates(unitId)
);

watch(
  () => [
    form.value.unitId,
    form.value.utilityType,
    form.value.periodStart
  ],
  fillFromLatestReading
);

function startEdit(reading) {
  editingId.value = reading.id;
  autoFilledFromHistory.value = false;
  form.value = {
    unitId: reading.unitId,
    utilityType: reading.utilityType,
    periodStart: reading.periodStart,
    periodEnd: reading.periodEnd,
    previousReading: reading.previousReading,
    currentReading: reading.currentReading,
    flatRate: (Number(reading.flatRate) / 100).toFixed(2)
  };
}

function resetForm() {
  editingId.value = null;
  autoFilledFromHistory.value = false;
  form.value = {
    unitId: units.value[0]?.id ?? '',
    utilityType: 'water',
    periodStart: '',
    periodEnd: '',
    previousReading: '',
    currentReading: '',
    flatRate: ''
  };
  fillDefaultPeriodDates(form.value.unitId);
}

async function submit() {
  isSubmitting.value = true;
  errorMessage.value = '';

  try {
    const payload = {
      unitId: Number(form.value.unitId),
      utilityType: form.value.utilityType,
      periodStart: form.value.periodStart,
      periodEnd: form.value.periodEnd,
      previousReading: Number(form.value.previousReading),
      currentReading: Number(form.value.currentReading),
      flatRate: Math.round(Number(form.value.flatRate) * 100)
    };

    if (editingId.value) {
      await updateMeterReading(editingId.value, payload);
    } else {
      await createMeterReading(payload);
    }
    resetForm();
    await loadData();
  } catch (error) {
    errorMessage.value =
      error.message || 'Unable to save meter reading';
  } finally {
    isSubmitting.value = false;
  }
}

onMounted(loadData);

function formatUsd(cents) {
  return `$${(Number(cents || 0) / 100).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
}

function formatReading(value) {
  return Number(value).toLocaleString('en-US', {
    maximumFractionDigits: 3
  });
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

function unitLabel(unitId) {
  const room = units.value.find((unit) => unit.id === unitId);
  return formatRoomLabel(room?.unitNumber || unitId);
}

function utilityLabel(utilityType) {
  return utilityType === 'water' ? 'Water' : 'Electricity';
}
</script>

<template>
  <main class="container py-5 meter-readings-page">
    <PageHeading
      eyebrow="BILLING"
      title="Meter readings"
      description="Record utility usage and preview tenant charges."
    />

    <p v-if="errorMessage" class="alert alert-danger" role="alert">
      {{ errorMessage }}
    </p>

    <form class="card card-body meter-form-card" @submit.prevent="submit" novalidate>
      <h2 class="meter-section-title">
        {{ editingId ? 'Edit meter reading' : 'Create meter reading' }}
      </h2>
      <div class="meter-form-grid">
        <div class="meter-field">
          <label class="form-label" for="meter-unit">Room</label>
          <StyledSelect
            id="meter-unit"
            v-model="form.unitId"
            class="meter-form-select"
            label="Room"
            placeholder="Select room"
            :options="unitOptions"
          >
            <template #selected="{ option }">
              <span class="meter-option-value">
                <span aria-hidden="true">{{ option?.icon || '🏢' }}</span>
                <span>{{ option?.label || 'Select room' }}</span>
              </span>
            </template>
            <template #option="{ option }">
              <span class="meter-option-value">
                <span aria-hidden="true">{{ option.icon }}</span>
                <span>{{ option.label }}</span>
              </span>
            </template>
          </StyledSelect>
        </div>
        <div class="meter-field">
          <label class="form-label" for="meter-utility">Utility</label>
          <StyledSelect
            id="meter-utility"
            v-model="form.utilityType"
            class="meter-form-select"
            label="Utility"
            :options="utilityOptions"
          >
            <template #selected="{ option }">
              <span class="meter-option-value">
                <span aria-hidden="true">{{ option?.icon }}</span>
                <span>{{ option?.label }}</span>
              </span>
            </template>
            <template #option="{ option }">
              <span class="meter-option-value">
                <span aria-hidden="true">{{ option.icon }}</span>
                <span>{{ option.label }}</span>
              </span>
            </template>
          </StyledSelect>
        </div>
        <div class="meter-field">
          <label class="form-label" for="meter-period-start">Period start</label>
          <DatePicker
            id="meter-period-start"
            v-model="form.periodStart"
            label="Period start"
          />
        </div>
        <div class="meter-field">
          <label class="form-label" for="meter-period-end">Period end</label>
          <DatePicker
            id="meter-period-end"
            v-model="form.periodEnd"
            label="Period end"
          />
          <small v-if="!editingId" class="meter-auto-fill-hint">
            {{ defaultBillingPeriodHint }}
          </small>
        </div>
        <div class="meter-field">
          <label class="form-label" for="meter-previous">Previous reading</label>
          <input
            id="meter-previous"
            v-model="form.previousReading"
            @input="autoFilledFromHistory = false"
            type="number"
            min="0"
            step="0.001"
            class="form-control"
            placeholder="0"
          >
          <small v-if="autoFilledFromHistory" class="meter-auto-fill-hint">
            Previous reading and rate use the latest saved entry; adjust if needed.
          </small>
        </div>
        <div class="meter-field">
          <label class="form-label" for="meter-current">Current reading</label>
          <input
            id="meter-current"
            v-model="form.currentReading"
            type="number"
            min="0"
            step="0.001"
            class="form-control"
            placeholder="0"
          >
        </div>
        <div class="meter-field">
          <label class="form-label" for="meter-flat-rate">Flat rate (USD)</label>
          <div class="input-group">
            <span class="input-group-text">$</span>
            <input
              id="meter-flat-rate"
              v-model="form.flatRate"
              @input="autoFilledFromHistory = false"
              type="number"
              min="0"
              step="0.01"
              class="form-control"
              placeholder="0.00"
            >
          </div>
        </div>
      </div>

      <div class="meter-form-footer">
        <div class="meter-preview" role="status">
          <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <circle cx="10" cy="10" r="7.5" />
            <path d="M10 9v4m0-7h.01" />
          </svg>
          <span>
            Preview: Usage {{ preview.valid ? formatReading(preview.usage) : '-' }} units
            · Estimated Amount USD {{ preview.valid ? formatUsd(preview.amount) : '—' }}
          </span>
        </div>
        <div class="meter-form-actions">
          <button class="btn btn-primary" type="submit" :disabled="isSubmitting">
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d="M10 4v12M4 10h12" />
            </svg>
            {{ isSubmitting ? 'Saving...' : (editingId ? 'Update reading' : 'Create reading') }}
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

    <p v-if="isLoading" class="text-secondary">Loading meter readings...</p>
    <section v-else class="card meter-history-card">
      <div class="meter-history-heading">
        <h2 class="meter-section-title">Meter readings history</h2>
        <div class="meter-history-filters">
          <label class="meter-search">
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <circle cx="8.8" cy="8.8" r="5.6" />
              <path d="m13 13 4 4" />
            </svg>
            <span class="visually-hidden">Search room</span>
            <input
              v-model="searchQuery"
              type="search"
              placeholder="Search room..."
            >
          </label>
          <StyledSelect
            id="meter-utility-filter"
            v-model="utilityFilter"
            class="meter-filter meter-utility-filter"
            label="Filter by utility"
            :options="utilityFilterOptions"
          >
            <template #selected="{ option }">
              <span>Utility: {{ option?.label || 'All' }}</span>
            </template>
            <template #option="{ option }">
              <span class="meter-filter-option">
                <span
                  v-if="option.color"
                  class="meter-filter-dot"
                  :style="{ backgroundColor: option.color }"
                  aria-hidden="true"
                ></span>
                <span v-else aria-hidden="true">{{ option.icon }}</span>
                <span>{{ option.label }}</span>
              </span>
            </template>
          </StyledSelect>
          <StyledSelect
            id="meter-unit-filter"
            v-model="unitFilter"
            class="meter-filter meter-unit-filter"
            label="Filter by room"
            :options="unitFilterOptions"
          >
            <template #selected="{ option }">
              <span>Room: {{ option?.label || 'All' }}</span>
            </template>
            <template #option="{ option }">
              <span class="meter-filter-option">
                <span
                  v-if="option.color"
                  class="meter-filter-dot"
                  :style="{ backgroundColor: option.color }"
                  aria-hidden="true"
                ></span>
                <span v-else aria-hidden="true">{{ option.icon }}</span>
                <span>{{ option.label }}</span>
              </span>
            </template>
          </StyledSelect>
        </div>
      </div>

      <div v-if="filteredReadings.length" class="table-responsive meter-table-wrap">
        <table class="table align-middle meter-table">
          <thead>
            <tr>
              <th>Room</th>
              <th>Utility</th>
              <th>Period</th>
              <th>Previous</th>
              <th>Current</th>
              <th>Usage</th>
              <th>Flat rate</th>
              <th>Amount</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="reading in filteredReadings" :key="reading.id">
              <td>{{ unitLabel(reading.unitId) }}</td>
              <td>
                <span
                  class="meter-utility-badge"
                  :class="`meter-utility-badge--${reading.utilityType}`"
                >
                  <svg
                    v-if="reading.utilityType === 'water'"
                    viewBox="0 0 20 20"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path d="M10 2.5S4.5 9 4.5 12.3a5.5 5.5 0 0 0 11 0C15.5 9 10 2.5 10 2.5Z" />
                  </svg>
                  <svg
                    v-else
                    viewBox="0 0 20 20"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path d="m11.5 2.5-7 9h5l-1 6 7-9h-5l1-6Z" />
                  </svg>
                  {{ utilityLabel(reading.utilityType) }}
                </span>
              </td>
              <td>{{ formatDate(reading.periodStart) }} – {{ formatDate(reading.periodEnd) }}</td>
              <td>{{ formatReading(reading.previousReading) }}</td>
              <td>{{ formatReading(reading.currentReading) }}</td>
              <td>{{ formatReading(reading.usage) }}</td>
              <td>{{ formatUsd(reading.flatRate) }}</td>
              <td>{{ formatUsd(reading.amount) }}</td>
              <td>
                <button
                  class="btn btn-sm btn-outline-primary meter-edit-button"
                  type="button"
                  @click="startEdit(reading)"
                >
                  Edit
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="meter-empty">
        {{ meterReadings.length ? 'No meter readings match your filters.' : 'No meter readings found.' }}
      </p>
    </section>
  </main>
</template>

<style scoped>
.meter-readings-page {
  max-width: 1120px;
}

.meter-form-card,
.meter-history-card {
  border: 1px solid #e5e8ef;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 3px 12px rgba(27, 38, 74, 0.035);
}

.meter-form-card {
  gap: 0;
  margin-bottom: 1rem;
  overflow: visible;
  padding: var(--workspace-card-inset) !important;
  position: relative;
  z-index: 2;
}

.meter-section-title {
  margin: 0;
  color: #20283a;
  font-size: 1rem;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.meter-form-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 1rem;
  margin-top: 1rem;
}

.meter-field {
  min-width: 0;
}

.meter-field .form-label {
  margin-bottom: 0.38rem;
  color: #465064;
  font-size: 0.72rem;
  font-weight: 600;
}

.meter-auto-fill-hint {
  display: block;
  margin-top: 0.3rem;
  color: #64728a;
  font-size: 0.65rem;
}

.meter-field .form-control,
.meter-field .form-select,
.meter-field .input-group-text {
  min-height: 38px;
  border-color: #dce1e9;
  border-radius: 7px;
  font-size: 0.78rem;
}

.meter-form-select :deep(.styled-select__trigger) {
  min-height: 38px;
  padding: 0.5rem 0.65rem;
  border-color: #dce1e9;
  border-radius: 7px;
  font-size: 0.78rem;
}

.meter-form-select :deep(.styled-select__option) {
  min-height: 40px;
  padding: 0.55rem 0.65rem;
  font-size: 0.8rem;
}

.meter-form-select :deep(.styled-select__option.is-selected) {
  background: #eef0ff;
  color: #5646b8;
}

.meter-option-value {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  text-align: left;
}

.meter-option-value > span:first-child {
  min-width: 1rem;
  text-align: center;
}

.meter-field :deep(.date-picker__trigger) {
  min-height: 38px;
  padding: 0.5rem 0.65rem;
  border-radius: 7px;
  font-size: 0.78rem;
}

.meter-field :deep(.date-picker__trigger > svg) {
  width: 16px;
  height: 16px;
  flex-basis: 16px;
}

.meter-field .input-group-text {
  color: #657086;
  background: #f8f9fb;
}

.meter-field .input-group .input-group-text {
  border-top-right-radius: 0;
  border-bottom-right-radius: 0;
}

.meter-field .input-group .form-control {
  border-top-left-radius: 0;
  border-bottom-left-radius: 0;
}

.meter-form-footer {
  display: flex;
  min-height: 42px;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-top: 1rem;
  padding: 0.45rem 0.7rem;
  border: 1px solid #e6e9ef;
  border-radius: 8px;
  background: #f7f7ff;
}

.meter-preview {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  color: #323a58;
  font-size: 0.73rem;
}

.meter-preview svg {
  width: 15px;
  height: 15px;
  flex: 0 0 auto;
  stroke: #5559bf;
  stroke-width: 1.5;
}

.meter-form-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.meter-form-actions .btn {
  display: inline-flex;
  min-height: 34px;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  padding: 0.38rem 0.7rem;
  border-radius: 7px;
  font-size: 0.73rem;
}

.meter-form-actions svg {
  width: 14px;
  height: 14px;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-width: 1.7;
}

.meter-history-card {
  overflow: visible;
  position: relative;
  z-index: 1;
}

.meter-history-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 1.05rem var(--workspace-card-inset) 0.85rem;
}

.meter-history-filters {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}

.meter-search {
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

.meter-search {
  width: 220px;
}

.meter-search svg {
  width: 14px;
  height: 14px;
  flex: 0 0 auto;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-width: 1.5;
}

.meter-search input,
.meter-filter :deep(.styled-select__trigger) {
  width: 100%;
  min-width: 0;
  min-height: 36px;
  outline: 0;
  color: #354056;
  background: transparent;
  font-size: 0.74rem;
}

.meter-search input {
  border: 0;
}

.meter-filter {
  min-width: 0;
}

.meter-utility-filter {
  width: 160px;
}

.meter-unit-filter {
  width: 190px;
}

.meter-filter :deep(.styled-select__trigger) {
  padding: 0 0.6rem;
  border: 1px solid #dce1e9;
  border-radius: 7px;
}

.meter-filter-option {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}

.meter-filter-dot {
  width: 9px;
  height: 9px;
  flex: 0 0 9px;
  border-radius: 50%;
}

.meter-table-wrap {
  margin-top: 0 !important;
  padding: 0 !important;
  overflow-x: auto;
  border: 0 !important;
  border-top: 1px solid #eaedf2 !important;
  border-radius: 0 !important;
  box-shadow: none !important;
}

.meter-table {
  min-width: 850px !important;
  font-size: 0.74rem !important;
}

.meter-table thead th {
  padding: 0.7rem var(--workspace-card-inset) !important;
  font-size: 0.6rem !important;
  letter-spacing: 0.04em !important;
}

.meter-table tbody td {
  padding: 0.78rem var(--workspace-card-inset) !important;
  white-space: nowrap;
}

.meter-utility-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.23rem 0.5rem;
  border-radius: 999px;
  font-size: 0.67rem;
  font-weight: 600;
}

.meter-utility-badge svg {
  width: 13px;
  height: 13px;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.5;
}

.meter-utility-badge--water {
  color: #28739b;
  background: #e4f3fb;
}

.meter-utility-badge--electricity {
  color: #8a6500;
  background: #fff4d6;
}

.meter-edit-button {
  min-width: 42px;
  border-color: #dfe3eb !important;
  color: #424b5e !important;
  background: #fff !important;
  font-size: 0.68rem;
}

.meter-empty {
  margin: 0;
  padding: 1.25rem;
  color: #778198;
  font-size: 0.82rem;
}

@media (max-width: 900px) {
  .meter-form-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 560px) {
  .meter-readings-page {
    padding-right: 0.8rem !important;
    padding-left: 0.8rem !important;
  }

  .meter-form-card {
    padding: 1rem;
  }

  .meter-form-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 0.8rem;
  }

  .meter-form-footer,
  .meter-history-heading {
    align-items: stretch;
    flex-direction: column;
  }

  .meter-form-actions .btn {
    flex: 1;
  }

  .meter-history-filters {
    flex-wrap: wrap;
  }

  .meter-search {
    width: 100%;
  }

  .meter-filter {
    flex: 1;
  }

  .meter-field :deep(.date-picker__popover) {
    right: auto;
    left: 0;
  }
}
</style>
