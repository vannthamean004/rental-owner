<script setup>
import { onMounted, ref } from 'vue';
import PageHeading from '../components/PageHeading.vue';
import StatusBadge from '../components/StatusBadge.vue';
import {
  createProperty,
  listProperties,
  updateProperty
} from '../services/property-api.js';

const properties = ref([]);
const isLoading = ref(true);
const isSubmitting = ref(false);
const errorMessage = ref('');
const editingId = ref(null);
const form = ref({
  name: '',
  address: '',
  status: 'active'
});

async function loadProperties() {
  isLoading.value = true;
  errorMessage.value = '';

  try {
    properties.value = await listProperties();
  } catch (error) {
    errorMessage.value = error.message || 'Unable to load properties';
  } finally {
    isLoading.value = false;
  }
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
  <main class="container py-5">
    <PageHeading
      eyebrow="PORTFOLIO"
      title="Properties"
      description="Manage your rental locations and property details."
    />

    <p v-if="errorMessage" class="alert alert-danger" role="alert">
      {{ errorMessage }}
    </p>

    <form class="card card-body mb-4" @submit.prevent="submit" novalidate>
      <h2 class="h5">
        {{ editingId ? 'Edit property' : 'Create property' }}
      </h2>
      <div class="row g-3">
        <div class="col-md-5">
          <label class="form-label" for="property-name">Name</label>
          <input
            id="property-name"
            v-model="form.name"
            type="text"
            class="form-control"
            minlength="2"
            required
          >
        </div>
        <div class="col-md-5">
          <label class="form-label" for="property-address">Address</label>
          <input
            id="property-address"
            v-model="form.address"
            type="text"
            class="form-control"
            minlength="2"
            required
          >
        </div>
        <div class="col-md-2">
          <label class="form-label" for="property-status">Status</label>
          <select id="property-status" v-model="form.status" class="form-select">
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
      </div>
      <div class="mt-3 d-flex gap-2">
        <button class="btn btn-primary" type="submit" :disabled="isSubmitting">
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
    </form>

    <p v-if="isLoading" class="text-secondary">Loading properties...</p>
    <div v-else-if="properties.length" class="table-responsive">
      <table class="table align-middle">
        <thead>
          <tr>
            <th>Name</th>
            <th>Address</th>
            <th>Status</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="property in properties" :key="property.id">
            <td>{{ property.name }}</td>
            <td>{{ property.address }}</td>
            <td><StatusBadge :status="property.status" /></td>
            <td class="text-end">
              <button
                class="btn btn-sm btn-outline-primary"
                type="button"
                @click="startEdit(property)"
              >
                Edit
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="text-muted">No properties found.</p>
  </main>
</template>
