<script setup>
import { computed, onMounted, ref } from 'vue';
import PageHeading from '../components/PageHeading.vue';
import StatusBadge from '../components/StatusBadge.vue';
import StyledSelect from '../components/StyledSelect.vue';
import { listBuildings } from '../services/building-api.js';
import {
  createProperty,
  listProperties,
  updateProperty
} from '../services/property-api.js';
import { listUnits } from '../services/unit-api.js';

const properties = ref([]);
const buildings = ref([]);
const units = ref([]);
const isLoading = ref(true);
const isSubmitting = ref(false);
const errorMessage = ref('');
const editingId = ref(null);
const searchQuery = ref('');
const statusFilter = ref('all');
const propertyStatusOptions = [
  { value: 'active', label: 'Active', color: '#35b27e' },
  { value: 'inactive', label: 'Inactive', color: '#a5a9b5' }
];
const propertyStatusFilterOptions = [
  { value: 'all', label: 'All', color: '#765ce5' },
  ...propertyStatusOptions
];
const form = ref({
  name: '',
  address: '',
  status: 'active'
});

const filteredProperties = computed(() => {
  const query = searchQuery.value.trim().toLowerCase();
  return properties.value.filter((property) => {
    const matchesStatus = statusFilter.value === 'all' ||
      property.status === statusFilter.value;
    const searchableText = `${property.name} ${property.address}`.toLowerCase();
    return matchesStatus && (!query || searchableText.includes(query));
  });
});

async function loadProperties() {
  isLoading.value = true;
  errorMessage.value = '';

  try {
    const [propertyList, buildingList, unitList] = await Promise.all([
      listProperties(),
      listBuildings(),
      listUnits()
    ]);
    properties.value = propertyList;
    buildings.value = buildingList;
    units.value = unitList;
  } catch (error) {
    errorMessage.value = error.message || 'Unable to load properties';
  } finally {
    isLoading.value = false;
  }
}

function buildingCount(propertyId) {
  return buildings.value.filter(
    (building) => building.propertyId === propertyId
  ).length;
}

function unitCount(propertyId) {
  const propertyBuildingIds = new Set(
    buildings.value
      .filter((building) => building.propertyId === propertyId)
      .map((building) => building.id)
  );
  return units.value.filter((unit) =>
    propertyBuildingIds.has(unit.buildingId)
  ).length;
}

function startEdit(property) {
  editingId.value = property.id;
  form.value = {
    name: property.name,
    address: property.address,
    status: property.status
  };
}

function resetForm() {
  editingId.value = null;
  form.value = {
    name: '',
    address: '',
    status: 'active'
  };
}

async function submit() {
  isSubmitting.value = true;
  errorMessage.value = '';

  try {
    if (editingId.value) {
      await updateProperty(editingId.value, form.value);
    } else {
      await createProperty(form.value);
    }
    resetForm();
    await loadProperties();
  } catch (error) {
    errorMessage.value = error.message || 'Unable to save property';
  } finally {
    isSubmitting.value = false;
  }
}

onMounted(loadProperties);
</script>

<template>
  <main class="container py-5 properties-page">
    <PageHeading
      eyebrow="PORTFOLIO"
      title="Properties"
      description="Manage your rental locations and property details."
    />

    <p v-if="errorMessage" class="alert alert-danger" role="alert">
      {{ errorMessage }}
    </p>

    <form class="card card-body property-form-card" @submit.prevent="submit" novalidate>
      <h2 class="property-section-title">
        {{ editingId ? 'Edit property' : 'Create property' }}
      </h2>
      <div class="property-form-grid">
        <div class="property-field">
          <label class="form-label" for="property-name">Name</label>
          <div class="property-input">
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d="M4 17V4a1 1 0 0 1 1-1h8l3 3v11H4Z" />
              <path d="M7 17v-4h5v4M7 7h1m3 0h1m-5 3h1m3 0h1M13 3v3h3" />
            </svg>
            <input
              id="property-name"
              v-model="form.name"
              type="text"
              class="form-control"
              placeholder="e.g. House"
              minlength="2"
              required
            >
          </div>
        </div>
        <div class="property-field">
          <label class="form-label" for="property-address">Address</label>
          <div class="property-input">
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d="M16 8.5c0 4-6 8.5-6 8.5S4 12.5 4 8.5a6 6 0 1 1 12 0Z" />
              <circle cx="10" cy="8" r="2" />
            </svg>
            <input
              id="property-address"
              v-model="form.address"
              type="text"
              class="form-control"
              placeholder="e.g. #1A"
              minlength="2"
              required
            >
          </div>
        </div>
        <div class="property-field">
          <label class="form-label" for="property-status">Status</label>
          <StyledSelect
            id="property-status"
            v-model="form.status"
            class="property-form-select"
            label="Property status"
            :options="propertyStatusOptions"
            dots
          />
        </div>
        <div class="property-form-actions">
          <button class="btn btn-primary" type="submit" :disabled="isSubmitting">
            <svg v-if="!editingId" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d="M10 4v12M4 10h12" />
            </svg>
            {{ isSubmitting ? 'Saving...' : (editingId ? 'Update property' : 'Create property') }}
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

    <p v-if="isLoading" class="text-secondary">Loading properties...</p>
    <section v-else class="card property-list-card">
      <div class="property-list-toolbar">
        <div class="property-list-filters">
          <label class="property-search">
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <circle cx="8.8" cy="8.8" r="5.6" />
              <path d="m13 13 4 4" />
            </svg>
            <span class="visually-hidden">Search properties</span>
            <input
              v-model="searchQuery"
              type="search"
              placeholder="Search name or address..."
            >
          </label>
          <div class="property-filter">
            <span class="visually-hidden">Filter properties by status</span>
            <StyledSelect
              id="property-status-filter"
              v-model="statusFilter"
              label="Filter properties by status"
              :options="propertyStatusFilterOptions"
            >
              <template #selected="{ option }">
                <span class="property-filter-value">
                  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <path d="m3 4 5.2 6.1V17l3.6-1.8v-5.1L17 4H3Z" />
                  </svg>
                  <span>Status: {{ option?.label || 'All' }}</span>
                </span>
              </template>
              <template #option="{ option }">
                <span class="property-filter-value">
                  <span
                    class="property-filter-dot"
                    :style="{ backgroundColor: option.color }"
                    aria-hidden="true"
                  ></span>
                  <span>{{ option.label }}</span>
                </span>
              </template>
            </StyledSelect>
          </div>
        </div>
        <span class="property-record-count">
          {{ filteredProperties.length }}
          {{ filteredProperties.length === 1 ? 'property found' : 'properties found' }}
        </span>
      </div>
      <div v-if="filteredProperties.length" class="property-table-wrap">
        <table class="property-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Address</th>
              <th>Buildings / Rooms</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="property in filteredProperties" :key="property.id">
              <td>
                <span class="property-name">
                  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <path d="M2.5 9 10 3l7.5 6v8.5h-5v-5h-5v5h-5V9Z" />
                  </svg>
                  {{ property.name }}
                </span>
              </td>
              <td>{{ property.address }}</td>
              <td>
                <span class="property-counts">
                  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <path d="M3 17V4h9v13M12 9h5v8M6 7h1m2 0h1M6 10h1m2 0h1M6 13h1m2 0h1m5-1h1m-1 3h1M2 17h16" />
                  </svg>
                  {{ buildingCount(property.id) }} Buildings ·
                  {{ unitCount(property.id) }}
                  {{ unitCount(property.id) === 1 ? 'Room' : 'Rooms' }}
                </span>
              </td>
              <td>
                <span class="property-status">
                  <StatusBadge :status="property.status" />
                </span>
              </td>
              <td class="property-action">
                <button
                  class="btn btn-sm btn-outline-primary property-edit-button"
                  type="button"
                  @click="startEdit(property)"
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
      <p v-else class="property-empty">
        {{ properties.length ? 'No properties match your filters.' : 'No properties found.' }}
      </p>
    </section>
  </main>
</template>

<style scoped>
.properties-page {
  max-width: 1120px;
}

.property-form-card,
.property-list-card {
  border: 1px solid #e5e8ef;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 3px 12px rgba(27, 38, 74, 0.035);
}

.property-form-card {
  position: relative;
  z-index: 1;
  overflow: visible;
  gap: 0;
  margin-bottom: 1rem;
  padding: var(--workspace-card-inset) !important;
}

.property-section-title {
  margin: 0;
  color: #20283a;
  font-size: 1rem;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.property-form-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(130px, 0.48fr) auto;
  align-items: end;
  gap: 1rem;
  margin-top: 1rem;
}

.property-field {
  min-width: 0;
}

.property-field .form-label {
  margin-bottom: 0.38rem;
  color: #465064;
  font-size: 0.72rem;
  font-weight: 600;
}

.property-input {
  position: relative;
}

.property-input svg {
  position: absolute;
  z-index: 1;
  top: 50%;
  left: 0.65rem;
  width: 16px;
  height: 16px;
  transform: translateY(-50%);
  stroke: #929bad;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.4;
  pointer-events: none;
}

.property-input .form-control {
  min-height: 38px;
  padding-left: 2rem;
  border-color: #dce1e9;
  border-radius: 7px;
  font-size: 0.78rem;
}

.property-form-select :deep(.styled-select__trigger) {
  min-height: 38px;
  border-color: #dce1e9;
  border-radius: 7px;
  font-size: 0.78rem;
}

.property-form-actions {
  display: flex;
  gap: 0.5rem;
}

.property-form-actions .btn {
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

.property-form-actions svg,
.property-counts svg,
.property-name svg,
.property-edit-button svg {
  width: 15px;
  height: 15px;
  flex: 0 0 auto;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.5;
}

.property-list-card {
  overflow: visible;
}

.property-list-toolbar {
  display: flex;
  min-height: 70px;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.85rem var(--workspace-card-inset);
}

.property-list-filters {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}

.property-search {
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

.property-search {
  width: 248px;
}

.property-search svg {
  width: 14px;
  height: 14px;
  flex: 0 0 auto;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-width: 1.5;
}

.property-search input {
  width: 100%;
  min-width: 0;
  border: 0;
  outline: 0;
  color: #354056;
  background: transparent;
  font-size: 0.74rem;
}

.property-filter {
  width: 190px;
  min-width: 0;
}

.property-filter :deep(.styled-select__trigger) {
  min-height: 36px;
  padding: 0 0.6rem;
  border-color: #dce1e9;
  border-radius: 7px;
  font-size: 0.74rem;
}

.property-filter :deep(.property-filter-value) {
  display: inline-flex;
  min-width: 0;
  align-items: center;
  gap: 0.55rem;
}

.property-filter :deep(.property-filter-value > svg) {
  width: 16px;
  height: 16px;
  flex: 0 0 16px;
  stroke: #667185;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.5;
}

.property-filter :deep(.property-filter-value > span:last-child) {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.property-filter-dot {
  width: 9px;
  height: 9px;
  flex: 0 0 9px;
  border-radius: 50%;
}

.property-record-count {
  color: #778198;
  font-size: 0.7rem;
  white-space: nowrap;
}

.property-table-wrap {
  overflow-x: auto;
  border-top: 1px solid #eaedf2;
}

.property-table {
  width: 100%;
  min-width: 700px;
  margin: 0;
  border-collapse: collapse;
  color: #364157;
  font-size: 0.75rem;
}

.property-table thead th {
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

.property-table tbody td {
  padding: 0.78rem var(--workspace-card-inset);
  border-bottom: 1px solid #edf0f5;
  vertical-align: middle;
  white-space: nowrap;
}

.property-table tbody tr:last-child td {
  border-bottom: 0;
}

.property-name,
.property-counts {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
}

.property-name {
  color: #273147;
  font-weight: 650;
}

.property-name svg,
.property-counts svg {
  color: #667185;
}

.property-status :deep(.status-badge) {
  text-transform: capitalize;
}

.property-action {
  text-align: right;
}

.property-edit-button {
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

.property-empty {
  margin: 0;
  padding: 1.25rem var(--workspace-card-inset);
  color: #778198;
  font-size: 0.82rem;
}

@media (max-width: 900px) {
  .property-form-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 560px) {
  .property-form-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 0.8rem;
  }

  .property-form-actions {
    flex-direction: column;
  }

  .property-form-actions .btn {
    width: 100%;
  }

  .property-list-toolbar {
    align-items: stretch;
    flex-direction: column;
  }

  .property-list-filters {
    flex-direction: column;
    align-items: stretch;
  }

  .property-search,
  .property-filter {
    width: 100%;
  }
}
</style>
