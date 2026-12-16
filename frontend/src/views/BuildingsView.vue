<script setup>
import { onMounted, ref } from 'vue';
import PageHeading from '../components/PageHeading.vue';
import StatusBadge from '../components/StatusBadge.vue';
import {
  createBuilding,
  listBuildings,
  updateBuilding
} from '../services/building-api.js';
import { listProperties } from '../services/property-api.js';

const buildings = ref([]);
const properties = ref([]);
const isLoading = ref(true);
const isSubmitting = ref(false);
const errorMessage = ref('');
const editingId = ref(null);
const form = ref({
  propertyId: '',
  name: '',
  floorCount: '',
  status: 'active'
});

async function loadData() {
  isLoading.value = true;
  errorMessage.value = '';

  try {
    const [buildingList, propertyList] = await Promise.all([
      listBuildings(),
      listProperties()
    ]);
    buildings.value = buildingList;
    properties.value = propertyList;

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
  <main class="container py-5">
    <PageHeading
      eyebrow="PORTFOLIO"
      title="Buildings"
      description="Organize buildings and keep each property structured."
    />

    <p v-if="errorMessage" class="alert alert-danger" role="alert">
      {{ errorMessage }}
    </p>

    <form class="card card-body mb-4" @submit.prevent="submit" novalidate>
      <h2 class="h5">
        {{ editingId ? 'Edit building' : 'Create building' }}
      </h2>
      <div class="row g-3">
        <div class="col-md-4">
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
        <div class="col-md-4">
          <label class="form-label" for="building-name">Name</label>
          <input
            id="building-name"
            v-model="form.name"
            type="text"
            class="form-control"
            minlength="2"
            required
          >
        </div>
        <div class="col-md-2">
          <label class="form-label" for="building-floors">Floor count</label>
          <input
            id="building-floors"
            v-model="form.floorCount"
            type="number"
            min="0"
            class="form-control"
          >
        </div>
        <div class="col-md-2">
          <label class="form-label" for="building-status">Status</label>
          <select id="building-status" v-model="form.status" class="form-select">
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
      </div>
      <div class="mt-3 d-flex gap-2">
        <button class="btn btn-primary" type="submit" :disabled="isSubmitting">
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
    </form>

    <p v-if="isLoading" class="text-secondary">Loading buildings...</p>
    <div v-else-if="buildings.length" class="table-responsive">
      <table class="table align-middle">
        <thead>
          <tr>
            <th>Name</th>
            <th>Property ID</th>
            <th>Floor count</th>
            <th>Status</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="building in buildings" :key="building.id">
            <td>{{ building.name }}</td>
            <td>{{ building.propertyId }}</td>
            <td>{{ building.floorCount ?? '-' }}</td>
            <td><StatusBadge :status="building.status" /></td>
            <td class="text-end">
              <button
                class="btn btn-sm btn-outline-primary"
                type="button"
                @click="startEdit(building)"
              >
                Edit
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="text-muted">No buildings found.</p>
  </main>
</template>
