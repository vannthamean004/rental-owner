<script setup>
import { onMounted, ref } from 'vue';
import {
  createTenant,
  generateTelegramLinkCode,
  listTenants,
  updateTenant
} from '../services/tenant-api.js';

const tenants = ref([]);
const isLoading = ref(true);
const isSubmitting = ref(false);
const errorMessage = ref('');
const editingId = ref(null);
const telegramLink = ref(null);
const isGeneratingLink = ref(false);
const copyMessage = ref('');
const form = ref({
  fullName: '',
  phone: '',
  email: '',
  status: 'active'
});

async function loadTenants() {
  isLoading.value = true;
  errorMessage.value = '';

  try {
    tenants.value = await listTenants();
  } catch (error) {
    errorMessage.value = error.message || 'Unable to load tenants';
  } finally {
    isLoading.value = false;
  }
}

function startEdit(tenant) {
  editingId.value = tenant.id;
  form.value = {
    fullName: tenant.fullName,
    phone: tenant.phone ?? '',
    email: tenant.email ?? '',
    status: tenant.status
  };
}

function resetForm() {
  editingId.value = null;
  form.value = {
    fullName: '',
    phone: '',
    email: '',
    status: 'active'
  };
}

function buildPayload() {
  return {
    fullName: form.value.fullName,
    phone: form.value.phone || null,
    email: form.value.email || null,
    status: form.value.status
  };
}

async function submit() {
  isSubmitting.value = true;
  errorMessage.value = '';

  try {
    const payload = buildPayload();
    if (editingId.value) {
      await updateTenant(editingId.value, payload);
    } else {
      await createTenant(payload);
    }
    resetForm();
    await loadTenants();
  } catch (error) {
    errorMessage.value = error.message || 'Unable to save tenant';
  } finally {
    isSubmitting.value = false;
  }
}

async function generateLink(tenantId) {
  isGeneratingLink.value = true;
  errorMessage.value = '';
  copyMessage.value = '';

  try {
    telegramLink.value = await generateTelegramLinkCode(tenantId);
  } catch (error) {
    telegramLink.value = null;
    errorMessage.value =
      error.message || 'Unable to generate Telegram link code';
  } finally {
    isGeneratingLink.value = false;
  }
}

async function copyLinkCode() {
  if (!telegramLink.value?.code) {
    return;
  }

  try {
    await navigator.clipboard.writeText(
      `/link ${telegramLink.value.code}`
    );
    copyMessage.value = 'Telegram link command copied.';
  } catch {
    copyMessage.value =
      'Unable to copy automatically. Copy the code manually.';
  }
}

onMounted(loadTenants);
</script>

<template>
  <nav class="navbar navbar-expand-lg navbar-dark bg-dark">
    <div class="container">
      <RouterLink class="navbar-brand" to="/dashboard">
        Rental Owner
      </RouterLink>
      <div class="navbar-nav me-auto">
        <RouterLink class="nav-link" to="/dashboard">Dashboard</RouterLink>
        <RouterLink class="nav-link" to="/properties">Properties</RouterLink>
        <RouterLink class="nav-link" to="/buildings">Buildings</RouterLink>
        <RouterLink class="nav-link" to="/units">Units</RouterLink>
        <RouterLink class="nav-link" to="/tenants">Tenants</RouterLink>
      </div>
    </div>
  </nav>
  <main class="container py-5">
    <div class="d-flex align-items-center justify-content-between mb-4">
      <h1 class="h3 mb-0">Tenants</h1>
    </div>

    <p v-if="errorMessage" class="alert alert-danger" role="alert">
      {{ errorMessage }}
    </p>
    <div v-if="telegramLink" class="alert alert-info" role="status">
      <div class="d-flex align-items-center justify-content-between gap-3">
        <div>
          <strong>Telegram link code:</strong>
          <code id="telegram-link-code">{{ telegramLink.code }}</code>
          <div class="small mt-1">
            Expires at: {{ new Date(telegramLink.expiresAt).toLocaleString() }}
          </div>
        </div>
        <button
          id="copy-telegram-link"
          class="btn btn-sm btn-outline-primary"
          type="button"
          @click="copyLinkCode"
        >
          Copy /link command
        </button>
      </div>
      <div v-if="copyMessage" class="small mt-2">{{ copyMessage }}</div>
    </div>

    <form class="card card-body mb-4" @submit.prevent="submit" novalidate>
      <h2 class="h5">
        {{ editingId ? 'Edit tenant' : 'Create tenant' }}
      </h2>
      <div class="row g-3">
        <div class="col-md-4">
          <label class="form-label" for="tenant-full-name">Full name</label>
          <input
            id="tenant-full-name"
            v-model="form.fullName"
            type="text"
            class="form-control"
            minlength="2"
            required
          >
        </div>
        <div class="col-md-3">
          <label class="form-label" for="tenant-phone">Phone</label>
          <input
            id="tenant-phone"
            v-model="form.phone"
            type="tel"
            class="form-control"
          >
        </div>
        <div class="col-md-3">
          <label class="form-label" for="tenant-email">Email</label>
          <input
            id="tenant-email"
            v-model="form.email"
            type="email"
            class="form-control"
          >
        </div>
        <div class="col-md-2">
          <label class="form-label" for="tenant-status">Status</label>
          <select id="tenant-status" v-model="form.status" class="form-select">
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
      </div>
      <div class="mt-3 d-flex gap-2">
        <button class="btn btn-primary" type="submit" :disabled="isSubmitting">
          {{ isSubmitting ? 'Saving...' : (editingId ? 'Update tenant' : 'Create tenant') }}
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

    <p v-if="isLoading" class="text-secondary">Loading tenants...</p>
    <div v-else-if="tenants.length" class="table-responsive">
      <table class="table align-middle">
        <thead>
          <tr>
            <th>Full name</th>
            <th>Phone</th>
            <th>Email</th>
            <th>Status</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="tenant in tenants" :key="tenant.id">
            <td>{{ tenant.fullName }}</td>
            <td>{{ tenant.phone || '-' }}</td>
            <td>{{ tenant.email || '-' }}</td>
            <td>{{ tenant.status }}</td>
            <td class="text-end">
              <button
                class="btn btn-sm btn-outline-primary"
                type="button"
                @click="startEdit(tenant)"
              >
                Edit
              </button>
              <button
                class="btn btn-sm btn-outline-info ms-1"
                type="button"
                :disabled="isGeneratingLink"
                @click="generateLink(tenant.id)"
              >
                Telegram Link
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="text-muted">No tenants found.</p>
  </main>
</template>
