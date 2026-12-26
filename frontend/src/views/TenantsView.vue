<script setup>
import { computed, onMounted, ref } from 'vue';
import PageHeading from '../components/PageHeading.vue';
import StatusBadge from '../components/StatusBadge.vue';
import StyledSelect from '../components/StyledSelect.vue';
import {
  createTenant,
  generateTelegramLinkCode,
  listTenants,
  updateTenant
} from '../services/tenant-api.js';
import { formatRoomLabel } from '../utils/room-label.js';

const tenants = ref([]);
const isLoading = ref(true);
const isSubmitting = ref(false);
const errorMessage = ref('');
const editingId = ref(null);
const telegramLink = ref(null);
const isGeneratingLink = ref(false);
const copyMessage = ref('');
const searchQuery = ref('');
const statusFilter = ref('all');
const statusOptions = [
  { value: 'all', label: 'All', color: '#6558dc' },
  { value: 'active', label: 'Active', color: '#20ad82' },
  { value: 'inactive', label: 'Inactive', color: '#98a3b3' }
];
const tenantStatusOptions = [
  { value: 'active', label: 'Active', color: '#20ad82' },
  { value: 'inactive', label: 'Inactive', color: '#e45459' }
];
const form = ref({
  fullName: '',
  phone: '',
  email: '',
  status: 'active'
});

const filteredTenants = computed(() => {
  const query = searchQuery.value.trim().toLowerCase();
  return tenants.value.filter((tenant) => {
    const matchesStatus = statusFilter.value === 'all' ||
      tenant.status === statusFilter.value;
    const searchableText = [
      tenant.fullName,
      tenant.phone || '',
      tenant.email || ''
    ].join(' ').toLowerCase();
    return matchesStatus && (!query || searchableText.includes(query));
  });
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
  <main class="container py-5 tenants-page">
    <PageHeading
      eyebrow="RESIDENTS"
      title="Tenants"
      description="Manage tenant contacts and connect their Telegram accounts."
    />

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

    <form class="card card-body tenant-form-card" @submit.prevent="submit" novalidate>
      <h2 class="tenant-section-title">
        {{ editingId ? 'Edit tenant' : 'Create tenant' }}
      </h2>
      <div class="tenant-form-grid">
        <div class="tenant-field">
          <label class="form-label" for="tenant-full-name">Full name</label>
          <input
            id="tenant-full-name"
            v-model="form.fullName"
            type="text"
            class="form-control"
            placeholder="e.g. Sok Dara"
            minlength="2"
            required
          >
        </div>
        <div class="tenant-field">
          <label class="form-label" for="tenant-phone">Phone</label>
          <input
            id="tenant-phone"
            v-model="form.phone"
            type="tel"
            class="form-control"
            placeholder="e.g. 097 738 5580"
          >
        </div>
        <div class="tenant-field">
          <label class="form-label" for="tenant-email">Email</label>
          <input
            id="tenant-email"
            v-model="form.email"
            type="email"
            class="form-control"
            placeholder="e.g. name@gmail.com"
          >
        </div>
        <div class="tenant-field">
          <label class="form-label" for="tenant-status">Status</label>
          <StyledSelect
            id="tenant-status"
            v-model="form.status"
            class="tenant-form-select"
            label="Tenant status"
            :options="tenantStatusOptions"
            dots
          />
        </div>
        <div class="tenant-form-actions">
          <button class="btn btn-primary" type="submit" :disabled="isSubmitting">
            <svg v-if="!editingId" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d="M10 4v12M4 10h12" />
            </svg>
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
      </div>
    </form>

    <p v-if="isLoading" class="text-secondary">Loading tenants...</p>
    <section v-else class="card tenant-list-card">
      <div class="tenant-list-toolbar">
        <label class="tenant-search">
          <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <circle cx="8.8" cy="8.8" r="5.6" />
            <path d="m13 13 4 4" />
          </svg>
          <span class="visually-hidden">Search tenants</span>
          <input
            v-model="searchQuery"
            type="search"
            placeholder="Search name, phone, or email..."
          >
        </label>
        <div class="tenant-list-filters">
          <StyledSelect
            id="tenant-status-filter"
            v-model="statusFilter"
            class="tenant-filter"
            label="Filter tenants by status"
            prefix="Status: "
            :options="statusOptions"
          >
            <template #option="{ option }">
              <span class="tenant-filter__option">
                <span
                  class="tenant-filter__dot"
                  :style="{ backgroundColor: option.color }"
                  aria-hidden="true"
                ></span>
                <span>{{ option.label }}</span>
              </span>
            </template>
          </StyledSelect>
        </div>
      </div>
      <div v-if="filteredTenants.length" class="tenant-table-wrap">
        <table class="tenant-table">
          <thead>
            <tr>
              <th>Full name</th>
              <th>Phone</th>
              <th>Email</th>
              <th>Telegram</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="tenant in filteredTenants" :key="tenant.id">
              <td>
                <span class="tenant-name">{{ tenant.fullName }}</span>
                <small v-if="tenant.unitNumber" class="tenant-unit">
                  {{ formatRoomLabel(tenant.unitNumber) }}
                </small>
              </td>
              <td>{{ tenant.phone || '—' }}</td>
              <td>{{ tenant.email || '—' }}</td>
              <td>
                <span
                  class="tenant-telegram-status"
                  :class="{ 'is-linked': tenant.telegramLinked }"
                >
                  <svg v-if="tenant.telegramLinked" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path d="m4 8.2 2.5 2.5L12 5.5" />
                  </svg>
                  {{ tenant.telegramLinked ? 'Connected' : 'Not linked' }}
                </span>
              </td>
              <td>
                <span class="tenant-status">
                  <StatusBadge :status="tenant.status" />
                </span>
              </td>
              <td class="tenant-actions">
                <button
                  class="btn btn-sm btn-outline-primary tenant-edit-button"
                  type="button"
                  @click="startEdit(tenant)"
                >
                  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <path d="M11.5 4.5 15.5 8.5M3 17l3.7-.8L16 6.9a1.8 1.8 0 0 0-2.5-2.5L4.2 13.7 3 17Z" />
                  </svg>
                  Edit
                </button>
                <button
                  class="btn btn-sm btn-outline-info tenant-link-button"
                  type="button"
                  :disabled="isGeneratingLink"
                  @click="generateLink(tenant.id)"
                >
                  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <path d="m17 3-5.2 14-2.9-5.9L3 8.2 17 3Z" />
                    <path d="m8.9 11.1 3.5-3.5" />
                  </svg>
                  Telegram Link
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="tenant-empty">
        {{ tenants.length ? 'No tenants match your filters.' : 'No tenants found.' }}
      </p>
    </section>
  </main>
</template>

<style scoped>
.tenants-page {
  max-width: 1120px;
}

.tenant-form-card,
.tenant-list-card {
  border: 1px solid #e5e8ef;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 3px 12px rgba(27, 38, 74, 0.035);
}

.tenant-form-card {
  gap: 0;
  margin-bottom: 1rem;
  overflow: visible;
  padding: var(--workspace-card-inset) !important;
  position: relative;
  z-index: 1;
}

.tenant-section-title {
  margin: 0;
  color: #20283a;
  font-size: 1rem;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.tenant-form-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) minmax(120px, 0.65fr) auto;
  align-items: end;
  gap: 1rem;
  margin-top: 1rem;
}

.tenant-field {
  min-width: 0;
}

.tenant-field .form-label {
  margin-bottom: 0.38rem;
  color: #465064;
  font-size: 0.72rem;
  font-weight: 600;
}

.tenant-field .form-control,
.tenant-field .form-select {
  min-height: 38px;
  border-color: #dce1e9;
  border-radius: 7px;
  font-size: 0.78rem;
}

.tenant-form-select :deep(.styled-select__trigger) {
  min-height: 38px;
  padding: 0.5rem 0.65rem;
  border-color: #dce1e9;
  border-radius: 7px;
  font-size: 0.78rem;
}

.tenant-form-select :deep(.styled-select__option) {
  min-height: 40px;
  padding: 0.55rem 0.65rem;
  font-size: 0.8rem;
}

.tenant-form-select :deep(.styled-select__option.is-selected) {
  background: #eef0ff;
  color: #5646b8;
}

.tenant-form-actions {
  display: flex;
  gap: 0.5rem;
}

.tenant-form-actions .btn {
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

.tenant-form-actions svg,
.tenant-edit-button svg,
.tenant-link-button svg {
  width: 15px;
  height: 15px;
  flex: 0 0 auto;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.5;
}

.tenant-list-card {
  overflow: hidden;
}

.tenant-list-toolbar {
  display: flex;
  min-height: 70px;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.85rem var(--workspace-card-inset);
}

.tenant-search {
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

.tenant-search {
  width: min(340px, 100%);
}

.tenant-search svg {
  width: 14px;
  height: 14px;
  flex: 0 0 auto;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-width: 1.5;
}

.tenant-search input,
.tenant-filter :deep(.styled-select__trigger) {
  width: 100%;
  min-width: 0;
  min-height: 36px;
  border: 0;
  outline: 0;
  color: #354056;
  background: transparent;
  font-size: 0.74rem;
}

.tenant-filter {
  width: 150px;
}

.tenant-filter :deep(.styled-select__trigger) {
  padding: 0 0.6rem;
  border: 1px solid #dce1e9;
  border-radius: 7px;
}

.tenant-filter__option {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}

.tenant-filter__dot {
  width: 9px;
  height: 9px;
  flex: 0 0 9px;
  border-radius: 50%;
}

.tenant-table-wrap {
  overflow-x: auto;
  border-top: 1px solid #eaedf2;
}

.tenant-table {
  width: 100%;
  min-width: 920px;
  margin: 0;
  border-collapse: collapse;
  color: #364157;
  font-size: 0.75rem;
}

.tenant-table thead th {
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

.tenant-table tbody td {
  padding: 0.78rem var(--workspace-card-inset);
  border-bottom: 1px solid #edf0f5;
  vertical-align: middle;
  white-space: nowrap;
}

.tenant-table tbody tr:last-child td {
  border-bottom: 0;
}

.tenant-name,
.tenant-unit {
  display: block;
}

.tenant-name {
  color: #273147;
  font-weight: 650;
}

.tenant-unit {
  margin-top: 0.15rem;
  color: #858da0;
  font-size: 0.63rem;
}

.tenant-telegram-status {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  padding: 0.24rem 0.5rem;
  border-radius: 999px;
  color: #586273;
  background: #edf0f4;
  font-size: 0.65rem;
}

.tenant-telegram-status.is-linked {
  color: #18734c;
  background: #d8f7e9;
}

.tenant-telegram-status svg {
  width: 13px;
  height: 13px;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.8;
}

.tenant-status :deep(.status-badge) {
  text-transform: capitalize;
}

.tenant-actions {
  text-align: right;
}

.tenant-actions > .btn + .btn {
  margin-left: 0.35rem;
}

.tenant-edit-button,
.tenant-link-button {
  display: inline-flex;
  min-height: 32px;
  align-items: center;
  justify-content: center;
  gap: 0.3rem;
  padding: 0.32rem 0.55rem;
  border-color: #dfe3eb !important;
  color: #424b5e !important;
  background: #fff !important;
  font-size: 0.68rem;
  white-space: nowrap;
}

.tenant-link-button:disabled {
  cursor: wait;
  opacity: 0.65;
}

.tenant-empty {
  margin: 0;
  padding: 1.25rem var(--workspace-card-inset);
  color: #778198;
  font-size: 0.82rem;
}

@media (max-width: 1100px) {
  .tenant-form-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 600px) {
  .tenant-form-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 0.8rem;
  }

  .tenant-form-actions {
    flex-direction: column;
  }

  .tenant-form-actions .btn {
    width: 100%;
  }

  .tenant-list-toolbar {
    align-items: stretch;
    flex-direction: column;
  }

  .tenant-search,
  .tenant-filter {
    width: 100%;
  }

  .tenant-actions > .btn + .btn {
    margin-left: 0.25rem;
  }
}
</style>
