<script setup>
import { computed, onMounted, ref } from 'vue';
import PageHeading from '../components/PageHeading.vue';
import StatusBadge from '../components/StatusBadge.vue';
import StyledSelect from '../components/StyledSelect.vue';
import {
  createUnit,
  listUnits,
  updateUnit
} from '../services/unit-api.js';
import { listBuildings } from '../services/building-api.js';
import { formatRoomLabel } from '../utils/room-label.js';

const units = ref([]);
const buildings = ref([]);
const isLoading = ref(true);
const isSubmitting = ref(false);
const errorMessage = ref('');
const editingId = ref(null);
const searchQuery = ref('');
const buildingFilter = ref('all');
const statusFilter = ref('all');
const buildingOptions = computed(() =>
  buildings.value.map((building) => ({
    value: building.id,
    label: building.name
  }))
);
const buildingFilterOptions = computed(() => [
  { value: 'all', label: 'All', color: '#6558dc' },
  ...buildingOptions.value.map((option) => ({
    ...option,
    value: String(option.value)
  }))
]);
const unitStatusOptions = [
  { value: 'vacant', label: 'Vacant', color: '#35a1dc' },
  { value: 'occupied', label: 'Occupied', color: '#43ad78' },
  { value: 'inactive', label: 'Inactive', color: '#9aa3b1' }
];
const statusFilterOptions = [
  { value: 'all', label: 'All', color: '#6558dc' },
  ...unitStatusOptions
];
const form = ref({
  buildingId: '',
  unitNumber: '',
  rentalPrice: '',
  status: 'vacant'
});

const filteredUnits = computed(() => {
  const query = searchQuery.value.trim().toLowerCase();
  return units.value.filter((unit) => {
    const matchesNumber = !query ||
      unit.unitNumber.toLowerCase().includes(query) ||
      formatRoomLabel(unit.unitNumber).toLowerCase().includes(query);
    const matchesBuilding = buildingFilter.value === 'all' ||
      String(unit.buildingId) === buildingFilter.value;
    const matchesStatus = statusFilter.value === 'all' ||
      unit.status === statusFilter.value;
    return matchesNumber && matchesBuilding && matchesStatus;
  });
});

async function loadData() {
  isLoading.value = true;
  errorMessage.value = '';

  try {
    const [unitList, buildingList] = await Promise.all([
      listUnits(),
      listBuildings()
    ]);
    units.value = unitList;
    buildings.value = buildingList;

    if (!form.value.buildingId && buildingList.length) {
      form.value.buildingId = buildingList[0].id;
    }
  } catch (error) {
    errorMessage.value =
      error.message || 'Unable to load rooms or buildings';
  } finally {
    isLoading.value = false;
  }
}

function startEdit(unit) {
  editingId.value = unit.id;
  form.value = {
    buildingId: unit.buildingId,
    unitNumber: unit.unitNumber,
    rentalPrice: (unit.rentalPrice / 100).toFixed(2),
    status: unit.status
  };
}

function resetForm() {
  editingId.value = null;
  form.value = {
    buildingId: buildings.value[0]?.id ?? '',
    unitNumber: '',
    rentalPrice: '',
    status: 'vacant'
  };
}

function buildPayload() {
  const rentalPrice = Number(form.value.rentalPrice || 0);
  return {
    buildingId: Number(form.value.buildingId),
    unitNumber: form.value.unitNumber,
    rentalPrice: Math.round(rentalPrice * 100),
    status: form.value.status
  };
}

function buildingName(buildingId) {
  return buildings.value.find((building) => building.id === buildingId)?.name
    || `Building ${buildingId}`;
}

function formatRentalPrice(priceInCents) {
  const amount = Number(priceInCents) / 100;
  return `${new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD'
  }).format(amount)} / mo`;
}

async function submit() {
  if (!form.value.buildingId) {
    errorMessage.value = 'Select a building before saving the room.';
    return;
  }

  isSubmitting.value = true;
  errorMessage.value = '';

  try {
    const payload = buildPayload();
    if (editingId.value) {
      await updateUnit(editingId.value, payload);
    } else {
      await createUnit(payload);
    }
    resetForm();
    await loadData();
  } catch (error) {
    errorMessage.value = error.message || 'Unable to save room';
  } finally {
    isSubmitting.value = false;
  }
}

onMounted(loadData);
</script>

<template>
  <main class="container py-5 units-page">
    <PageHeading
      eyebrow="PORTFOLIO"
      title="Rooms"
      description="Track room numbers, availability, and rental prices."
    />

    <p v-if="errorMessage" class="alert alert-danger" role="alert">
      {{ errorMessage }}
    </p>

    <form class="card card-body unit-form-card" @submit.prevent="submit" novalidate>
      <h2 class="unit-section-title">
        {{ editingId ? 'Edit room' : 'Create room' }}
      </h2>
      <div class="unit-form-grid">
        <div class="unit-field">
          <label class="form-label" for="unit-building">Building</label>
          <StyledSelect
            id="unit-building"
            v-model="form.buildingId"
            class="unit-form-select"
            label="Building"
            placeholder="Select building"
            :options="buildingOptions"
          >
            <template #selected="{ option }">
              <span class="unit-select-value">
                <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <path d="M3 17V4h9v13M12 9h5v8M6 7h1m2 0h1M6 10h1m2 0h1M6 13h1m2 0h1M2 17h16" />
                </svg>
                <span>{{ option?.label || 'Select building' }}</span>
              </span>
            </template>
            <template #option="{ option }">
              <span class="unit-select-value">
                <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <path d="M3 17V4h9v13M12 9h5v8M6 7h1m2 0h1M6 10h1m2 0h1M6 13h1m2 0h1M2 17h16" />
                </svg>
                <span>{{ option.label }}</span>
              </span>
            </template>
          </StyledSelect>
        </div>
        <div class="unit-field">
          <label class="form-label" for="unit-number">Room number</label>
          <input
            id="unit-number"
            v-model="form.unitNumber"
            type="text"
            class="form-control"
            placeholder="e.g. 1"
            minlength="1"
            required
          >
        </div>
        <div class="unit-field">
          <label class="form-label" for="unit-rental-price">Rental price (USD)</label>
          <div class="unit-price-input">
            <span aria-hidden="true">$</span>
            <input
              id="unit-rental-price"
              v-model="form.rentalPrice"
              type="number"
              min="0"
              step="0.01"
              class="form-control"
              placeholder="0.00"
            >
          </div>
        </div>
        <div class="unit-field">
          <label class="form-label" for="unit-status">Status</label>
          <StyledSelect
            id="unit-status"
            v-model="form.status"
            class="unit-form-select"
            label="Room status"
            :options="unitStatusOptions"
            dots
          />
        </div>
        <div class="unit-form-actions">
          <button class="btn btn-primary" type="submit" :disabled="isSubmitting">
            <svg v-if="!editingId" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d="M10 4v12M4 10h12" />
            </svg>
            {{ isSubmitting ? 'Saving...' : (editingId ? 'Update room' : 'Create room') }}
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

    <p v-if="isLoading" class="text-secondary">Loading rooms...</p>
    <section v-else class="card unit-list-card">
      <div class="unit-list-toolbar">
        <div class="unit-list-filters">
          <label class="unit-search">
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <circle cx="8.8" cy="8.8" r="5.6" />
              <path d="m13 13 4 4" />
            </svg>
            <span class="visually-hidden">Search room number</span>
            <input
              v-model="searchQuery"
              type="search"
              placeholder="Search room number..."
            >
          </label>
          <div class="unit-filter">
            <span class="visually-hidden">Filter rooms by building</span>
            <StyledSelect
              id="unit-building-filter"
              v-model="buildingFilter"
              label="Filter rooms by building"
              prefix="Building: "
              :options="buildingFilterOptions"
            >
              <template #selected="{ option }">
                <span class="unit-select-value">
                  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <path d="m3 4 5.2 6.1V17l3.6-1.8v-5.1L17 4H3Z" />
                  </svg>
                  <span>Building: {{ option?.label || 'All' }}</span>
                </span>
              </template>
              <template #option="{ option }">
                <span class="unit-select-value">
                  <span
                    v-if="option.value === 'all'"
                    class="unit-filter-all-dot"
                    aria-hidden="true"
                  ></span>
                  <svg
                    v-if="option.value !== 'all'"
                    viewBox="0 0 20 20"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path d="M3 17V4h9v13M12 9h5v8M6 7h1m2 0h1M6 10h1m2 0h1M6 13h1m2 0h1M2 17h16" />
                  </svg>
                  <span>{{ option.value === 'all' ? 'All' : option.label }}</span>
                </span>
              </template>
            </StyledSelect>
          </div>
          <div class="unit-filter">
            <span class="visually-hidden">Filter rooms by status</span>
            <StyledSelect
              id="unit-status-filter"
              v-model="statusFilter"
              label="Filter rooms by status"
              prefix="Status: "
              :options="statusFilterOptions"
              dots
            />
          </div>
        </div>
      </div>
      <div v-if="filteredUnits.length" class="unit-table-wrap">
        <table class="unit-table">
          <thead>
            <tr>
              <th>Room number</th>
              <th>Building</th>
              <th>Rental price</th>
              <th>Status</th>
              <th class="unit-action-heading">Action</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="unit in filteredUnits" :key="unit.id">
              <td class="unit-number">{{ formatRoomLabel(unit.unitNumber) }}</td>
              <td>{{ buildingName(unit.buildingId) }}</td>
              <td>{{ formatRentalPrice(unit.rentalPrice) }}</td>
              <td>
                <span class="unit-status">
                  <StatusBadge :status="unit.status" />
                </span>
              </td>
              <td class="unit-action">
                <button
                  class="btn btn-sm btn-outline-primary unit-edit-button"
                  type="button"
                  @click="startEdit(unit)"
                >
                  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <path d="M11.5 4.5 15.5 8.5M3 17l3.7-.8L16 6.9a1.8 1.8 0 0 0-2.5-2.5L4.2 13.7 3 17Z" />
                  </svg>
                  Edit
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="unit-empty">
        {{ units.length ? 'No rooms match your filters.' : 'No rooms found.' }}
      </p>
      <footer class="unit-list-footer">
        Showing {{ filteredUnits.length }} {{ filteredUnits.length === 1 ? 'room' : 'rooms' }}
      </footer>
    </section>
  </main>
</template>

<style scoped>
.units-page {
  max-width: 1120px;
}

.unit-form-card,
.unit-list-card {
  border: 1px solid #e5e8ef;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 3px 12px rgba(27, 38, 74, 0.035);
}

.unit-form-card {
  position: relative;
  z-index: 1;
  overflow: visible;
  gap: 0;
  margin-bottom: 1rem;
  padding: var(--workspace-card-inset) !important;
}

.unit-section-title {
  margin: 0;
  color: #20283a;
  font-size: 1rem;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.unit-form-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) auto;
  align-items: end;
  gap: 1rem;
  margin-top: 1rem;
}

.unit-field {
  min-width: 0;
}

.unit-field .form-label {
  margin-bottom: 0.38rem;
  color: #465064;
  font-size: 0.72rem;
  font-weight: 600;
}

.unit-field .form-control,
.unit-field .form-select {
  min-height: 38px;
  border-color: #dce1e9;
  border-radius: 7px;
  font-size: 0.78rem;
}

.unit-form-select :deep(.styled-select__trigger) {
  min-height: 38px;
  border-color: #dce1e9;
  border-radius: 7px;
  font-size: 0.78rem;
}

.unit-select-value {
  display: inline-flex;
  min-width: 0;
  align-items: center;
  gap: 0.55rem;
}

.unit-select-value > svg {
  width: 16px;
  height: 16px;
  flex: 0 0 16px;
  stroke: #667185;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.5;
}

.unit-price-input {
  display: flex;
  height: 38px;
  overflow: hidden;
  border: 1px solid #dce1e9;
  border-radius: 7px;
  background: #fff;
}

.unit-price-input > span {
  display: grid;
  width: 32px;
  flex: 0 0 auto;
  place-items: center;
  border-right: 1px solid #dce1e9;
  color: #657086;
  background: #f8f9fb;
  font-size: 0.78rem;
}

.unit-price-input .form-control {
  min-width: 0;
  min-height: 0;
  border: 0;
  border-radius: 0;
}

.unit-form-actions {
  display: flex;
  gap: 0.5rem;
}

.unit-form-actions .btn {
  display: inline-flex;
  min-height: 34px;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  padding: 0.38rem 0.7rem;
  border-radius: 7px;
  font-size: 0.73rem;
  white-space: nowrap;
}

.unit-form-actions svg,
.unit-edit-button svg {
  width: 15px;
  height: 15px;
  flex: 0 0 auto;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.5;
}

.unit-list-card {
  overflow: visible;
}

.unit-list-toolbar {
  padding: 1rem var(--workspace-card-inset);
}

.unit-list-filters {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}

.unit-search {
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

.unit-search {
  width: 242px;
}

.unit-search svg {
  width: 14px;
  height: 14px;
  flex: 0 0 auto;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-width: 1.5;
}

.unit-search input,
.unit-filter select {
  width: 100%;
  min-width: 0;
  border: 0;
  outline: 0;
  color: #354056;
  background: transparent;
  font-size: 0.74rem;
}

.unit-filter {
  display: block;
  width: 170px;
  min-width: 0;
  min-height: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  color: inherit;
  background: transparent;
  font: inherit;
}

.unit-filter :deep(.styled-select__trigger) {
  min-height: 36px;
  padding: 0 0.6rem;
  border-color: #dce1e9;
  border-radius: 7px;
  font-size: 0.74rem;
}

.unit-filter :deep(.styled-select__trigger > span:first-child) {
  min-width: 0;
}

.unit-filter :deep(.unit-select-value) {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.unit-filter-all-dot {
  width: 9px;
  height: 9px;
  flex: 0 0 9px;
  border-radius: 50%;
  background: #6558dc;
}

.unit-table-wrap {
  overflow-x: auto;
  border-top: 1px solid #eaedf2;
}

.unit-table {
  width: 100%;
  min-width: 700px;
  margin: 0;
  border-collapse: collapse;
  color: #364157;
  font-size: 0.75rem;
}

.unit-table thead th {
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

.unit-table thead .unit-action-heading {
  text-align: right;
}

.unit-table tbody td {
  padding: 0.78rem var(--workspace-card-inset);
  border-bottom: 1px solid #edf0f5;
  vertical-align: middle;
  white-space: nowrap;
}

.unit-table tbody tr:last-child td {
  border-bottom: 0;
}

.unit-number {
  color: #273147;
  font-weight: 650;
}

.unit-status :deep(.status-badge) {
  text-transform: capitalize;
}

.unit-action {
  text-align: right;
}

.unit-edit-button {
  display: inline-flex;
  min-width: 62px;
  align-items: center;
  justify-content: center;
  gap: 0.3rem;
  border-color: #dfe3eb !important;
  color: #424b5e !important;
  background: #fff !important;
  font-size: 0.68rem;
}

.unit-empty {
  margin: 0;
  padding: 1.25rem var(--workspace-card-inset);
  color: #778198;
  font-size: 0.82rem;
}

.unit-list-footer {
  min-height: 42px;
  padding: 0.65rem var(--workspace-card-inset);
  border-top: 1px solid #e9ecf1;
  color: #778198;
  font-size: 0.7rem;
}

@media (max-width: 1050px) {
  .unit-form-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 600px) {
  .unit-form-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 0.8rem;
  }

  .unit-form-actions {
    flex-direction: column;
  }

  .unit-form-actions .btn {
    width: 100%;
  }

  .unit-list-filters {
    align-items: stretch;
    flex-direction: column;
  }

  .unit-search,
  .unit-filter {
    width: 100%;
  }
}
</style>
