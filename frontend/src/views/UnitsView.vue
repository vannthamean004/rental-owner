<script setup>
import { onMounted, ref } from 'vue';
import PageHeading from '../components/PageHeading.vue';
import StatusBadge from '../components/StatusBadge.vue';
import {
  createUnit,
  listUnits,
  updateUnit
} from '../services/unit-api.js';
import { listBuildings } from '../services/building-api.js';

const units = ref([]);
const buildings = ref([]);
const isLoading = ref(true);
const isSubmitting = ref(false);
const errorMessage = ref('');
const editingId = ref(null);
const form = ref({
  buildingId: '',
  unitNumber: '',
  rentalPrice: '',
  status: 'vacant'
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
      error.message || 'Unable to load units or buildings';
  } finally {
    isLoading.value = false;
  }
}

function startEdit(unit) {
  editingId.value = unit.id;
  form.value = {
    buildingId: unit.buildingId,
    unitNumber: unit.unitNumber,
    rentalPrice: unit.rentalPrice,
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
  return {
    buildingId: Number(form.value.buildingId),
    unitNumber: form.value.unitNumber,
    rentalPrice: Number(form.value.rentalPrice || 0),
    status: form.value.status
  };
}

async function submit() {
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
    errorMessage.value = error.message || 'Unable to save unit';
  } finally {
    isSubmitting.value = false;
  }
}

onMounted(loadData);
</script>

<template>
  <main class="container py-5">
    <PageHeading
      eyebrow="PORTFOLIO"
      title="Units"
      description="Track availability, unit numbers, and rental prices."
    />

    <p v-if="errorMessage" class="alert alert-danger" role="alert">
      {{ errorMessage }}
    </p>

    <form class="card card-body mb-4" @submit.prevent="submit" novalidate>
      <h2 class="h5">
        {{ editingId ? 'Edit unit' : 'Create unit' }}
      </h2>
      <div class="row g-3">
        <div class="col-md-4">
          <label class="form-label" for="unit-building">Building</label>
          <select
            id="unit-building"
            v-model="form.buildingId"
            class="form-select"
            required
          >
            <option value="" disabled>Select building</option>
            <option
              v-for="building in buildings"
              :key="building.id"
              :value="building.id"
            >
              {{ building.name }}
            </option>
          </select>
        </div>
        <div class="col-md-3">
          <label class="form-label" for="unit-number">Unit number</label>
          <input
            id="unit-number"
            v-model="form.unitNumber"
            type="text"
            class="form-control"
            minlength="1"
            required
          >
        </div>
        <div class="col-md-3">
          <label class="form-label" for="unit-rental-price">Rental price (cents)</label>
          <input
            id="unit-rental-price"
            v-model="form.rentalPrice"
            type="number"
            min="0"
            step="1"
            class="form-control"
          >
        </div>
        <div class="col-md-2">
          <label class="form-label" for="unit-status">Status</label>
          <select id="unit-status" v-model="form.status" class="form-select">
            <option value="vacant">Vacant</option>
            <option value="occupied">Occupied</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
      </div>
      <div class="mt-3 d-flex gap-2">
        <button class="btn btn-primary" type="submit" :disabled="isSubmitting">
          {{ isSubmitting ? 'Saving...' : (editingId ? 'Update unit' : 'Create unit') }}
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
    </form>

    <p v-if="isLoading" class="text-secondary">Loading units...</p>
    <div v-else-if="units.length" class="table-responsive">
      <table class="table align-middle">
        <thead>
          <tr>
            <th>Unit number</th>
            <th>Building ID</th>
            <th>Rental price</th>
            <th>Status</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="unit in units" :key="unit.id">
            <td>{{ unit.unitNumber }}</td>
            <td>{{ unit.buildingId }}</td>
            <td>{{ unit.rentalPrice }}</td>
            <td><StatusBadge :status="unit.status" /></td>
            <td class="text-end">
              <button
                class="btn btn-sm btn-outline-primary"
                type="button"
                @click="startEdit(unit)"
              >
                Edit
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="text-muted">No units found.</p>
  </main>
</template>
