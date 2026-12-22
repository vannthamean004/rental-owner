<script setup>
import { computed, onMounted, ref } from 'vue';
import PageHeading from '../components/PageHeading.vue';
import StatusBadge from '../components/StatusBadge.vue';
import {
  createBuilding,
  listBuildings,
  updateBuilding
} from '../services/building-api.js';
import { listProperties } from '../services/property-api.js';
import { listUnits } from '../services/unit-api.js';

const buildings = ref([]);
const properties = ref([]);
const units = ref([]);
const isLoading = ref(true);
const isSubmitting = ref(false);
const errorMessage = ref('');
const editingId = ref(null);
const searchQuery = ref('');
const propertyFilter = ref('all');
const statusFilter = ref('all');
const form = ref({
  propertyId: '',
  name: '',
  floorCount: '',
  status: 'active'
});

const filteredBuildings = computed(() => {
  const query = searchQuery.value.trim().toLowerCase();
  return buildings.value.filter((building) => {
    const matchesName = !query ||
      building.name.toLowerCase().includes(query);
    const matchesProperty = propertyFilter.value === 'all' ||
      String(building.propertyId) === propertyFilter.value;
    const matchesStatus = statusFilter.value === 'all' ||
      building.status === statusFilter.value;
    return matchesName && matchesProperty && matchesStatus;
  });
});

async function loadData() {
  isLoading.value = true;
  errorMessage.value = '';

  try {
    const [buildingList, propertyList, unitList] = await Promise.all([
      listBuildings(),
      listProperties(),
      listUnits()
    ]);
    buildings.value = buildingList;
    properties.value = propertyList;
    units.value = unitList;

    if (!form.value.propertyId && propertyList.length) {
      form.value.propertyId = propertyList[0].id;
    }
  } catch (error) {
    errorMessage.value =
      error.message || 'Unable to load buildings or properties';
  } finally {
    isLoading.value = false;
  }
}

function propertyName(propertyId) {
  return properties.value.find((property) => property.id === propertyId)?.name
    || `Property ${propertyId}`;
}

function unitCount(buildingId) {
  return units.value.filter((unit) => unit.buildingId === buildingId).length;
}

function startEdit(building) {
  editingId.value = building.id;
  form.value = {
    propertyId: building.propertyId,
    name: building.name,
    floorCount: building.floorCount ?? '',
    status: building.status
  };
}

function resetForm() {
  editingId.value = null;
  form.value = {
    propertyId: properties.value[0]?.id ?? '',
    name: '',
    floorCount: '',
    status: 'active'
  };
}

function buildPayload() {
  return {
    propertyId: Number(form.value.propertyId),
    name: form.value.name,
    floorCount:
      form.value.floorCount === ''
        ? null
        : Number(form.value.floorCount),
    status: form.value.status
  };
}

async function submit() {
  isSubmitting.value = true;
  errorMessage.value = '';

  try {
    const payload = buildPayload();
    if (editingId.value) {
      await updateBuilding(editingId.value, payload);
    } else {
      await createBuilding(payload);
    }
    resetForm();
    await loadData();
  } catch (error) {
    errorMessage.value = error.message || 'Unable to save building';
  } finally {
    isSubmitting.value = false;
  }
}

onMounted(loadData);
</script>

<template>
  <main class="container py-5 buildings-page">
    <PageHeading
      eyebrow="PORTFOLIO"
      title="Buildings"
      description="Organize buildings and keep each property structured."
    />

    <p v-if="errorMessage" class="alert alert-danger" role="alert">
      {{ errorMessage }}
    </p>

    <form class="card card-body building-form-card" @submit.prevent="submit" novalidate>
      <h2 class="building-section-title">
        {{ editingId ? 'Edit building' : 'Create building' }}
      </h2>
      <div class="building-form-grid">
        <div class="building-field">
          <label class="form-label" for="building-property">Property</label>
          <select
            id="building-property"
            v-model="form.propertyId"
            class="form-select"
            required
          >
            <option value="" disabled>Select property</option>
            <option
              v-for="property in properties"
              :key="property.id"
              :value="property.id"
            >
              {{ property.name }}
            </option>
          </select>
        </div>
        <div class="building-field">
          <label class="form-label" for="building-name">Name</label>
          <input
            id="building-name"
            v-model="form.name"
            type="text"
            class="form-control"
            placeholder="e.g. Building A"
            minlength="2"
            required
          >
        </div>
        <div class="building-field">
          <label class="form-label" for="building-floors">Floor count</label>
          <input
            id="building-floors"
            v-model="form.floorCount"
            type="number"
            min="0"
            class="form-control"
            placeholder="e.g. 2"
          >
        </div>
        <div class="building-field">
          <label class="form-label" for="building-status">Status</label>
          <select id="building-status" v-model="form.status" class="form-select">
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
        <div class="building-form-actions">
          <button class="btn btn-primary" type="submit" :disabled="isSubmitting">
            <svg v-if="!editingId" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d="M10 4v12M4 10h12" />
            </svg>
            {{ isSubmitting ? 'Saving...' : (editingId ? 'Update building' : 'Create building') }}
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

    <p v-if="isLoading" class="text-secondary">Loading buildings...</p>
    <section v-else class="card building-list-card">
      <div class="building-list-heading">
        <h2>Buildings</h2>
        <div class="building-list-filters">
          <label class="building-search">
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <circle cx="8.8" cy="8.8" r="5.6" />
              <path d="m13 13 4 4" />
            </svg>
            <span class="visually-hidden">Search building name</span>
            <input
              v-model="searchQuery"
              type="search"
              placeholder="Search building name..."
            >
          </label>
          <div class="building-filter-group">
            <label class="building-filter">
              <span class="visually-hidden">Filter buildings by property</span>
              <select v-model="propertyFilter" aria-label="Filter buildings by property">
                <option value="all">Property: All</option>
                <option
                  v-for="property in properties"
                  :key="property.id"
                  :value="String(property.id)"
                >
                  {{ property.name }}
                </option>
              </select>
            </label>
            <label class="building-filter">
              <span class="visually-hidden">Filter buildings by status</span>
              <select v-model="statusFilter" aria-label="Filter buildings by status">
                <option value="all">Status: All</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </label>
          </div>
        </div>
      </div>
      <div v-if="filteredBuildings.length" class="building-table-wrap">
        <table class="building-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Property</th>
              <th>Floor count</th>
              <th>Units</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="building in filteredBuildings" :key="building.id">
              <td>
                <span class="building-name">
                  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <path d="M3 17V4h9v13M12 9h5v8M6 7h1m2 0h1M6 10h1m2 0h1M6 13h1m2 0h1m5-1h1m-1 3h1M2 17h16" />
                  </svg>
                  {{ building.name }}
                </span>
              </td>
              <td>{{ propertyName(building.propertyId) }}</td>
              <td>{{ building.floorCount ?? '—' }}</td>
              <td>{{ unitCount(building.id) }} Units</td>
              <td>
                <span class="building-status">
                  <StatusBadge :status="building.status" />
                </span>
              </td>
              <td class="building-action">
                <button
                  class="btn btn-sm btn-outline-primary building-edit-button"
                  type="button"
                  @click="startEdit(building)"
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
      <p v-else class="building-empty">
        {{ buildings.length ? 'No buildings match your filters.' : 'No buildings found.' }}
      </p>
    </section>
  </main>
</template>

<style scoped>
.buildings-page {
  max-width: 1120px;
}

.building-form-card,
.building-list-card {
  border: 1px solid #e5e8ef;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 3px 12px rgba(27, 38, 74, 0.035);
}

.building-form-card {
  gap: 0;
  margin-bottom: 1rem;
  padding: var(--workspace-card-inset) !important;
}

.building-section-title,
.building-list-heading h2 {
  margin: 0;
  color: #20283a;
  font-size: 1rem;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.building-form-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 1.2fr) minmax(110px, 0.7fr) minmax(130px, 0.7fr) auto;
  align-items: end;
  gap: 1rem;
  margin-top: 1rem;
}

.building-field {
  min-width: 0;
}

.building-field .form-label {
  margin-bottom: 0.38rem;
  color: #465064;
  font-size: 0.72rem;
  font-weight: 600;
}

.building-field .form-control,
.building-field .form-select {
  min-height: 38px;
  border-color: #dce1e9;
  border-radius: 7px;
  font-size: 0.78rem;
}

.building-form-actions {
  display: flex;
  gap: 0.5rem;
}

.building-form-actions .btn {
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

.building-form-actions svg,
.building-name svg,
.building-edit-button svg {
  width: 15px;
  height: 15px;
  flex: 0 0 auto;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.5;
}

.building-list-card {
  overflow: hidden;
}

.building-list-heading {
  display: grid;
  gap: 1rem;
  padding: 1.15rem var(--workspace-card-inset) 1rem;
}

.building-list-filters {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}

.building-filter-group {
  display: flex;
  gap: 0.55rem;
}

.building-search,
.building-filter {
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

.building-search {
  width: min(270px, 100%);
}

.building-search svg {
  width: 14px;
  height: 14px;
  flex: 0 0 auto;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-width: 1.5;
}

.building-search input,
.building-filter select {
  width: 100%;
  min-width: 0;
  border: 0;
  outline: 0;
  color: #354056;
  background: transparent;
  font-size: 0.74rem;
}

.building-filter {
  width: 120px;
}

.building-table-wrap {
  overflow-x: auto;
  border-top: 1px solid #eaedf2;
}

.building-table {
  width: 100%;
  min-width: 760px;
  margin: 0;
  border-collapse: collapse;
  color: #364157;
  font-size: 0.75rem;
}

.building-table thead th {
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

.building-table tbody td {
  padding: 0.78rem var(--workspace-card-inset);
  border-bottom: 1px solid #edf0f5;
  vertical-align: middle;
  white-space: nowrap;
}

.building-table tbody tr:last-child td {
  border-bottom: 0;
}

.building-name {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  color: #273147;
  font-weight: 650;
}

.building-name svg {
  color: #667185;
}

.building-status :deep(.status-badge) {
  text-transform: capitalize;
}

.building-action {
  text-align: right;
}

.building-edit-button {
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

.building-empty {
  margin: 0;
  padding: 1.25rem var(--workspace-card-inset);
  color: #778198;
  font-size: 0.82rem;
}

@media (max-width: 1050px) {
  .building-form-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 600px) {
  .building-form-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 0.8rem;
  }

  .building-form-actions {
    flex-direction: column;
  }

  .building-form-actions .btn {
    width: 100%;
  }

  .building-list-filters {
    align-items: stretch;
    flex-direction: column;
  }

  .building-search {
    width: 100%;
  }

  .building-filter-group {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .building-filter {
    width: auto;
  }
}
</style>
