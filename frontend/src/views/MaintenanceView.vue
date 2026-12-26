<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import PageHeading from '../components/PageHeading.vue';
import StyledSelect from '../components/StyledSelect.vue';
import {
  createMaintenanceRequest,
  listMaintenanceRequests,
  updateMaintenanceRequest
} from '../services/maintenance-api.js';
import { listLeases } from '../services/lease-api.js';
import { listTenants } from '../services/tenant-api.js';
import { listUnits } from '../services/unit-api.js';
import { formatRoomLabel } from '../utils/room-label.js';

const requests = ref([]);
const isLoading = ref(true);
const errorMessage = ref('');
const successMessage = ref('');
const searchQuery = ref('');
const statusFilter = ref('all');
const dateFilter = ref('all');
const currentPage = ref(1);
const pageSize = 10;
const drafts = ref({});
const savingRequestId = ref(null);
const selectedRequest = ref(null);
const showCreateModal = ref(false);
const isLoadingFormOptions = ref(false);
const isSubmitting = ref(false);
const tenants = ref([]);
const units = ref([]);
const activeLeases = ref([]);
const createForm = ref({ tenantId: '', description: '' });
let refreshTimer = null;
const lockedDraftIds = ref(new Set());

const maintenanceStatusOptions = [
  { value: 'all', label: 'All', color: '#7256df' },
  { value: 'open', label: 'Open', color: '#d18a16' },
  { value: 'assigned', label: 'Assigned', color: '#4f78c9' },
  { value: 'in_progress', label: 'In Progress', color: '#ef8054' },
  { value: 'resolved', label: 'Resolved', color: '#269b78' },
  { value: 'cancelled', label: 'Cancelled', color: '#87909f' }
];

const maintenanceDateOptions = [
  { value: 'all', label: 'All time' },
  { value: '7-days', label: 'Last 7 days' },
  { value: '30-days', label: 'Last 30 days' },
  { value: '90-days', label: 'Last 90 days' },
  { value: 'this-month', label: 'This month' }
];

const transitions = {
  open: ['assigned', 'in_progress', 'cancelled'],
  assigned: ['in_progress', 'cancelled'],
  in_progress: ['resolved', 'cancelled'],
  resolved: [],
  cancelled: []
};

const summary = computed(() => ({
  open: requests.value.filter((request) => request.status === 'open').length,
  inProgress: requests.value.filter(
    (request) => request.status === 'in_progress'
  ).length,
  resolved: requests.value.filter(
    (request) => request.status === 'resolved'
  ).length,
  totalCost: requests.value.reduce(
    (total, request) => total + Number(request.expense || 0),
    0
  )
}));

const activeLeaseOptions = computed(() =>
  activeLeases.value
    .map((lease) => {
      const tenant = tenants.value.find(
        (item) => item.id === lease.tenantId
      );
      const unit = units.value.find((item) => item.id === lease.unitId);
      if (!tenant) return null;
      return {
        tenantId: tenant.id,
        tenantName: tenant.fullName,
        unitNumber: unit?.unitNumber || lease.unitId
      };
    })
    .filter(Boolean)
);
const selectedRoomLabel = computed(() => {
  const selectedLease = activeLeaseOptions.value.find(
    (option) => option.tenantId === Number(createForm.value.tenantId)
  );
  return selectedLease?.unitNumber
    ? formatRoomLabel(selectedLease.unitNumber)
    : '—';
});
const createTenantOptions = computed(() => [
  { value: '', label: 'Select an active tenant', disabled: true },
  ...activeLeaseOptions.value.map((option) => ({
    value: option.tenantId,
    label: option.tenantName
  }))
]);

const filteredRequests = computed(() => {
  const query = searchQuery.value.trim().toLowerCase();
  const now = new Date();
  let cutoff = null;
  if (dateFilter.value === '7-days') {
    cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7);
  } else if (dateFilter.value === '30-days') {
    cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30);
  } else if (dateFilter.value === '90-days') {
    cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 90);
  } else if (dateFilter.value === 'this-month') {
    cutoff = new Date(now.getFullYear(), now.getMonth(), 1);
  }

  return requests.value.filter((request) => {
    if (
      statusFilter.value !== 'all' &&
      request.status !== statusFilter.value
    ) {
      return false;
    }

    if (cutoff) {
      const createdAt = new Date(request.createdAt);
      if (Number.isNaN(createdAt.getTime()) || createdAt < cutoff) {
        return false;
      }
    }

    if (!query) return true;
    return [
      request.id,
      request.tenantName,
      request.tenantId,
      request.unitNumber,
      request.unitId,
      request.description,
      request.resolution
    ].some((value) => String(value || '').toLowerCase().includes(query));
  });
});

const pageCount = computed(() =>
  Math.max(1, Math.ceil(filteredRequests.value.length / pageSize))
);

const paginatedRequests = computed(() => {
  const start = (currentPage.value - 1) * pageSize;
  return filteredRequests.value.slice(start, start + pageSize);
});

const pageStart = computed(() =>
  filteredRequests.value.length
    ? (currentPage.value - 1) * pageSize + 1
    : 0
);

const pageEnd = computed(() =>
  Math.min(currentPage.value * pageSize, filteredRequests.value.length)
);

watch([searchQuery, statusFilter, dateFilter], () => {
  currentPage.value = 1;
});

watch(pageCount, (count) => {
  if (currentPage.value > count) currentPage.value = count;
});

function makeDraft(request) {
  return {
    status: request.status,
    expense: (Number(request.expense || 0) / 100).toFixed(2),
    resolution: request.resolution || ''
  };
}

function resetDrafts() {
  const nextDrafts = {};
  for (const request of requests.value) {
    if (lockedDraftIds.value.has(request.id) && drafts.value[request.id]) {
      nextDrafts[request.id] = drafts.value[request.id];
    } else {
      nextDrafts[request.id] = makeDraft(request);
    }
  }
  drafts.value = nextDrafts;
}

function lockDraft(requestId) {
  lockedDraftIds.value = new Set([
    ...lockedDraftIds.value,
    requestId
  ]);
}

function unlockDraft(requestId) {
  const next = new Set(lockedDraftIds.value);
  next.delete(requestId);
  lockedDraftIds.value = next;
}

async function loadData({ quiet = false } = {}) {
  if (!quiet) isLoading.value = true;
  errorMessage.value = '';
  try {
    requests.value = await listMaintenanceRequests();
    resetDrafts();
  } catch (error) {
    errorMessage.value =
      error.message || 'Unable to load maintenance requests';
  } finally {
    if (!quiet) isLoading.value = false;
  }
}

function formatCurrency(cents) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD'
  }).format(Number(cents || 0) / 100);
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  }).format(date);
}

function statusLabel(status) {
  const labels = {
    open: 'Open',
    assigned: 'Assigned',
    in_progress: 'In Progress',
    resolved: 'Resolved',
    cancelled: 'Cancelled'
  };
  return labels[status] || status;
}

function statusClass(status) {
  return `is-${status.replace('_', '-')}`;
}

function statusSelectColor(status) {
  const colors = {
    open: '#d18a16',
    assigned: '#4f78c9',
    in_progress: '#ef8054',
    resolved: '#269b78',
    cancelled: '#87909f'
  };
  return colors[status] || '#87909f';
}

function isDraftChanged(request) {
  const draft = drafts.value[request.id];
  if (!draft) return false;
  return draft.status !== request.status ||
    Math.round(Number(draft.expense || 0) * 100) !== Number(request.expense || 0) ||
    draft.resolution !== (request.resolution || '');
}

function unlockDraftIfUnchanged(request) {
  if (!isDraftChanged(request)) {
    unlockDraft(request.id);
  }
}

async function editSelectedRequest() {
  const request = selectedRequest.value;
  if (!request) return;
  selectedRequest.value = null;
  lockDraft(request.id);
  await new Promise((resolve) => window.requestAnimationFrame(resolve));
  const resolution =
    document.querySelector(
      `[aria-label="Resolution for request ${request.id}"]`
    );
  resolution?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  resolution?.focus();
}

async function save(request) {
  const draft = drafts.value[request.id];
  if (!draft || !isDraftChanged(request)) return;

  lockDraft(request.id);
  savingRequestId.value = request.id;
  errorMessage.value = '';
  successMessage.value = '';
  try {
    const updated = await updateMaintenanceRequest(request.id, {
      status: draft.status,
      assignedTo: draft.status === 'open' ? null : request.assignedTo,
      resolution: draft.resolution.trim() || null,
      expense: Math.round(Number(draft.expense || 0) * 100)
    });
    requests.value = requests.value.map((item) =>
      item.id === updated.id ? updated : item
    );
    drafts.value[updated.id] = makeDraft(updated);
    successMessage.value = `Maintenance request #${request.id} saved`;
    unlockDraft(request.id);
  } catch (error) {
    errorMessage.value =
      error.message || 'Unable to update maintenance request';
  } finally {
    savingRequestId.value = null;
  }
}

async function openCreateModal() {
  errorMessage.value = '';
  successMessage.value = '';
  showCreateModal.value = true;
  isLoadingFormOptions.value = true;
  try {
    const [leaseList, tenantList, unitList] = await Promise.all([
      listLeases(),
      listTenants(),
      listUnits()
    ]);
    activeLeases.value = leaseList.filter(
      (lease) => lease.status === 'active'
    );
    tenants.value = tenantList;
    units.value = unitList;
    if (!activeLeaseOptions.value.some(
      (option) => option.tenantId === Number(createForm.value.tenantId)
    )) {
      createForm.value.tenantId =
        activeLeaseOptions.value[0]?.tenantId ?? '';
    }
  } catch (error) {
    errorMessage.value =
      error.message || 'Unable to load active tenants and rooms';
  } finally {
    isLoadingFormOptions.value = false;
  }
}

async function submitCreateRequest() {
  if (!createForm.value.tenantId) {
    errorMessage.value = 'Select an active tenant before creating a request.';
    return;
  }

  isSubmitting.value = true;
  errorMessage.value = '';
  successMessage.value = '';
  try {
    await createMaintenanceRequest({
      tenantId: Number(createForm.value.tenantId),
      description: createForm.value.description
    });
    showCreateModal.value = false;
    createForm.value = { tenantId: '', description: '' };
    successMessage.value = 'Maintenance request created';
    await loadData({ quiet: true });
  } catch (error) {
    errorMessage.value =
      error.message || 'Unable to create maintenance request';
  } finally {
    isSubmitting.value = false;
  }
}

function closeCreateModal() {
  if (!isSubmitting.value) showCreateModal.value = false;
}

onMounted(() => {
  void loadData();
  refreshTimer = window.setInterval(
    () => void loadData({ quiet: true }),
    5000
  );
});

onUnmounted(() => {
  if (refreshTimer) {
    window.clearInterval(refreshTimer);
    refreshTimer = null;
  }
});
</script>

<template>
  <main class="container py-5 maintenance-page">
    <PageHeading
      eyebrow="OPERATIONS"
      title="Maintenance"
      description="Review tenant requests and track repair progress."
    />

    <p v-if="errorMessage" class="alert alert-danger" role="alert">
      {{ errorMessage }}
    </p>
    <p v-if="successMessage" class="alert alert-success" role="status">
      {{ successMessage }}
    </p>

    <p v-if="isLoading" class="text-secondary">
      Loading maintenance requests...
    </p>

    <template v-else>
      <section class="maintenance-summary" aria-label="Maintenance summary">
        <article class="maintenance-summary__card is-open">
          <div class="maintenance-summary__copy">
            <span>Open Requests</span>
            <strong>{{ summary.open }}</strong>
            <small>{{ summary.open }} Requests</small>
          </div>
          <span class="maintenance-summary__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M14.7 6.3a5 5 0 0 0-6.5 6.5L3.5 17.5a2.1 2.1 0 1 0 3 3l4.7-4.7a5 5 0 0 0 6.5-6.5l-3.5 3.5-3-3 3.5-3.5Z" />
            </svg>
          </span>
        </article>
        <article class="maintenance-summary__card is-progress">
          <div class="maintenance-summary__copy">
            <span>In Progress</span>
            <strong>{{ summary.inProgress }}</strong>
            <small>{{ summary.inProgress }} Requests</small>
          </div>
          <span class="maintenance-summary__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <circle cx="10.5" cy="10.5" r="7" />
              <path d="M10.5 6.5v4l2.7 1.8M16 16l2 2 3.5-4" />
            </svg>
          </span>
        </article>
        <article class="maintenance-summary__card is-resolved">
          <div class="maintenance-summary__copy">
            <span>Resolved</span>
            <strong>{{ summary.resolved }}</strong>
            <small>{{ summary.resolved }} Requests</small>
          </div>
          <span class="maintenance-summary__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="9" />
              <path d="m8 12 2.5 2.5L16.5 8" />
            </svg>
          </span>
        </article>
        <article class="maintenance-summary__card is-cost">
          <div class="maintenance-summary__copy">
            <span>Total Cost</span>
            <strong>{{ formatCurrency(summary.totalCost) }}</strong>
            <small>Total maintenance expenses</small>
          </div>
          <span class="maintenance-summary__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <rect x="3" y="6" width="18" height="14" rx="2" />
              <path d="M3 9h18M16 14h2M7 6V4h12v2" />
            </svg>
          </span>
        </article>
      </section>

      <section class="maintenance-table-card">
        <div class="maintenance-toolbar">
          <label class="maintenance-search">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="10.8" cy="10.8" r="6.8" />
              <path d="m16 16 4 4" />
            </svg>
            <span class="visually-hidden">Search maintenance requests</span>
            <input
              v-model="searchQuery"
              aria-label="Search maintenance requests"
              type="search"
              placeholder="Search requests..."
            >
          </label>

          <div class="maintenance-filter maintenance-status-filter">
            <StyledSelect
              id="maintenance-status-filter"
              v-model="statusFilter"
              label="Filter by status"
              placeholder="All"
              :options="maintenanceStatusOptions"
              :dots="false"
              :prefix="`Status: `"
              compact
            />
          </div>

          <div class="maintenance-date-filter">
            <StyledSelect
              id="maintenance-date-filter"
              v-model="dateFilter"
              label="Filter by date"
              placeholder="All time"
              :options="maintenanceDateOptions"
              :prefix="`Date: `"
              compact
            />
          </div>

          <button
            class="maintenance-create-button"
            type="button"
            @click="openCreateModal"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            New Maintenance Request
          </button>
        </div>

        <div v-if="filteredRequests.length" class="maintenance-table-wrap">
          <table class="maintenance-table">
            <colgroup>
              <col class="maintenance-col-id">
              <col class="maintenance-col-tenant">
              <col class="maintenance-col-unit">
              <col class="maintenance-col-description">
              <col class="maintenance-col-date">
              <col class="maintenance-col-status">
              <col class="maintenance-col-expense">
              <col class="maintenance-col-resolution">
              <col class="maintenance-col-action">
            </colgroup>
            <thead>
              <tr>
                <th scope="col">ID</th>
                <th scope="col">Tenant</th>
                <th scope="col">Room</th>
                <th scope="col">Description</th>
                <th scope="col">Date</th>
                <th scope="col">Status</th>
                <th scope="col">Expense (USD)</th>
                <th scope="col">Resolution</th>
                <th scope="col" class="maintenance-action-heading">Action</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="request in paginatedRequests" :key="request.id">
                <td class="maintenance-id">#{{ request.id }}</td>
                <td>
                  <span class="maintenance-tenant">
                    <span class="maintenance-tenant__avatar" aria-hidden="true">
                      {{ (request.tenantName || 'T').slice(0, 1).toUpperCase() }}
                    </span>
                    <span>{{ request.tenantName || `Tenant ${request.tenantId}` }}</span>
                  </span>
                </td>
                <td>{{ formatRoomLabel(request.unitNumber || request.unitId) }}</td>
                <td class="maintenance-description" :title="request.description">
                  {{ request.description }}
                </td>
                <td>{{ formatDate(request.createdAt) }}</td>
                <td>
                  <span
                    class="maintenance-status"
                    :class="statusClass(request.status)"
                  >
                    <i aria-hidden="true"></i>
                    {{ statusLabel(request.status) }}
                  </span>
                </td>
                <td>
                  <label class="maintenance-expense-input">
                    <span>$</span>
                    <input
                      v-model="drafts[request.id].expense"
                      @focus="lockDraft(request.id)"
                      @input="lockDraft(request.id)"
                      @blur="unlockDraftIfUnchanged(request)"
                      :aria-label="`Expense for request ${request.id} in USD`"
                      type="number"
                      min="0"
                      step="0.01"
                    >
                  </label>
                </td>
                <td>
                  <input
                    v-model="drafts[request.id].resolution"
                    @focus="lockDraft(request.id)"
                    @input="lockDraft(request.id)"
                    @blur="unlockDraftIfUnchanged(request)"
                    class="maintenance-resolution-input"
                    :aria-label="`Resolution for request ${request.id}`"
                    type="text"
                    placeholder="Add resolution"
                  >
                </td>
                <td>
                  <div class="maintenance-row-actions">
                    <StyledSelect
                      v-model="drafts[request.id].status"
                      @change="lockDraft(request.id)"
                      :id="`maintenance-status-${request.id}`"
                      :label="`Update status for request ${request.id}`"
                      :disabled="savingRequestId === request.id"
                      class="maintenance-status-select"
                      :options="[
                        {
                          value: request.status,
                          label: statusLabel(request.status),
                          color: statusSelectColor(request.status),
                          disabled: true
                        },
                        ...transitions[request.status].map((status) => ({
                          value: status,
                          label: statusLabel(status),
                          color: statusSelectColor(status)
                        }))
                      ]"
                      :dots="true"
                      compact
                    />
                    <button
                      class="maintenance-save-button"
                      type="button"
                      :disabled="savingRequestId === request.id || !isDraftChanged(request)"
                      @click="save(request)"
                    >
                      {{ savingRequestId === request.id ? '...' : 'Save' }}
                    </button>
                    <button
                      class="maintenance-view-button"
                      type="button"
                      :aria-label="`View request ${request.id}`"
                      @click="selectedRequest = request"
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M2.5 12s3.3-6 9.5-6 9.5 6 9.5 6-3.3 6-9.5 6-9.5-6-9.5-6Z" />
                        <circle cx="12" cy="12" r="2.5" />
                      </svg>
                      View
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-else class="maintenance-empty">
          <strong>{{ requests.length ? 'No matching requests' : 'No maintenance requests yet' }}</strong>
          <span>
            {{ requests.length ? 'Try another search or filter.' : 'New tenant maintenance requests will appear here.' }}
          </span>
        </div>

        <footer class="maintenance-table-footer">
          <span>
            Showing {{ pageStart }}–{{ pageEnd }} of
            {{ filteredRequests.length }} maintenance requests
          </span>
          <nav class="maintenance-pagination" aria-label="Maintenance pages">
            <button
              type="button"
              aria-label="Previous page"
              :disabled="currentPage <= 1"
              @click="currentPage -= 1"
            >
              ‹
            </button>
            <span>{{ currentPage }} of {{ pageCount }}</span>
            <button
              type="button"
              aria-label="Next page"
              :disabled="currentPage >= pageCount"
              @click="currentPage += 1"
            >
              ›
            </button>
          </nav>
        </footer>
      </section>
    </template>

    <div
      v-if="showCreateModal"
      class="maintenance-modal-backdrop"
      @click.self="closeCreateModal"
    >
      <section
        class="maintenance-modal maintenance-create-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="maintenance-create-title"
      >
        <header class="maintenance-modal__header">
          <div class="maintenance-modal__identity">
            <span class="maintenance-modal__brand-mark" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M3 21V9l9-6 9 6v12M7 21v-7h10v7M9 11h6" />
              </svg>
            </span>
            <div>
              <strong>Rental Owner</strong>
              <h2 id="maintenance-create-title">New maintenance request</h2>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close"
            :disabled="isSubmitting"
            @click="closeCreateModal"
          >
            ×
          </button>
        </header>
        <p v-if="isLoadingFormOptions" class="text-secondary">
          Loading active tenants...
        </p>
        <form v-else @submit.prevent="submitCreateRequest">
          <div class="maintenance-create-grid">
            <div class="maintenance-create-field">
              <label for="maintenance-tenant">Tenant</label>
              <StyledSelect
                id="maintenance-tenant"
                v-model="createForm.tenantId"
                class="maintenance-tenant-select"
                label="Tenant"
                placeholder="Select an active tenant"
                search-label="Search active tenants"
                search-placeholder="Search tenants..."
                :options="createTenantOptions"
                searchable
                :disabled="!activeLeaseOptions.length"
              />
            </div>
            <div class="maintenance-create-field">
              <label for="maintenance-unit">Room</label>
              <input
                id="maintenance-unit"
                class="form-control"
                type="text"
                :value="selectedRoomLabel"
                readonly
              >
            </div>
          </div>
          <div class="maintenance-create-grid">
            <div class="maintenance-create-field">
              <label>Status</label>
              <div
                id="maintenance-status"
                class="maintenance-create-static maintenance-create-status"
                role="status"
                aria-label="Status: Open"
              >
                <i aria-hidden="true"></i>
                <span>Open</span>
              </div>
            </div>
            <div class="maintenance-create-field">
              <label for="maintenance-date">Date</label>
              <div
                id="maintenance-date"
                class="maintenance-create-static maintenance-create-date"
                role="status"
                :aria-label="`Date: ${formatDate(new Date())}`"
              >
                <span>{{ formatDate(new Date()) }}</span>
                <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <rect x="3" y="4.5" width="14" height="13" rx="2" />
                  <path d="M6.5 2.5v4m7-4v4M3 8h14" />
                </svg>
              </div>
            </div>
          </div>
          <label for="maintenance-description">Description</label>
          <textarea
            id="maintenance-description"
            v-model="createForm.description"
            class="form-control"
            rows="4"
            minlength="3"
            maxlength="4000"
            placeholder="Describe the issue..."
            required
          />
          <p v-if="!isLoadingFormOptions && !activeLeaseOptions.length" class="maintenance-modal__note">
            An active lease is required to create a maintenance request.
          </p>
          <footer class="maintenance-create-modal__footer">
            <button
              class="maintenance-cancel-button"
              type="button"
              :disabled="isSubmitting"
              @click="closeCreateModal"
            >
              Cancel
            </button>
            <button
              class="maintenance-create-button"
              type="submit"
              :disabled="
                isSubmitting ||
                !activeLeaseOptions.length ||
                !createForm.tenantId
              "
            >
              {{ isSubmitting ? 'Creating...' : 'Create request' }}
            </button>
          </footer>
        </form>
      </section>
    </div>

    <div
      v-if="selectedRequest"
      class="maintenance-modal-backdrop"
      @click.self="selectedRequest = null"
    >
      <section
        class="maintenance-modal maintenance-detail-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="maintenance-view-title"
      >
        <header class="maintenance-modal__header">
          <div class="maintenance-modal__identity">
            <span class="maintenance-modal__brand-mark" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M3 21V9l9-6 9 6v12M7 21v-7h10v7M9 11h6" />
              </svg>
            </span>
            <div>
              <strong>Rental Owner</strong>
              <h2 id="maintenance-view-title">Maintenance details</h2>
            </div>
          </div>
          <span class="maintenance-detail-modal__request-badge">
            REQUEST #{{ selectedRequest.id }}
          </span>
          <button
            type="button"
            aria-label="Close"
            @click="selectedRequest = null"
          >
            ×
          </button>
        </header>
        <dl>
          <div><dt>Tenant</dt><dd>{{ selectedRequest.tenantName || `Tenant ${selectedRequest.tenantId}` }}</dd></div>
          <div><dt>Room</dt><dd>{{ formatRoomLabel(selectedRequest.unitNumber || selectedRequest.unitId) }}</dd></div>
          <div><dt>Date</dt><dd>{{ formatDate(selectedRequest.createdAt) }}</dd></div>
          <div>
            <dt>Status</dt>
            <dd><span class="maintenance-status" :class="statusClass(selectedRequest.status)">{{ statusLabel(selectedRequest.status) }}</span></dd>
          </div>
          <div class="maintenance-detail-modal__full"><dt>Description</dt><dd>{{ selectedRequest.description }}</dd></div>
          <div><dt>Resolution</dt><dd>{{ selectedRequest.resolution || 'No resolution recorded' }}</dd></div>
          <div><dt>Expense</dt><dd>{{ formatCurrency(selectedRequest.expense) }}</dd></div>
        </dl>
        <div class="maintenance-modal__footer">
          <button
            class="maintenance-cancel-button"
            type="button"
            @click="selectedRequest = null"
          >
            Close
          </button>
          <button
            class="maintenance-create-button"
            type="button"
            @click="editSelectedRequest"
          >
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d="M11.5 4.5 15.5 8.5M3 17l3.7-.8L16 6.9a1.8 1.8 0 0 0-2.5-2.5L4.2 13.7 3 17Z" />
            </svg>
            Edit
          </button>
        </div>
      </section>
    </div>
  </main>
</template>

<style scoped>
.maintenance-page {
  color: #20283a;
}

.maintenance-summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.9rem;
  margin-bottom: 1.2rem;
}

.maintenance-summary__card {
  display: flex;
  min-height: 116px;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.7rem;
  padding: 1.05rem 1.2rem;
  border: 1px solid #e6e9f0;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 5px 16px rgb(34 43 74 / 4%);
}

.maintenance-summary__card.is-open {
  border-color: #efdfbb;
  background: #fffcf4;
}

.maintenance-summary__card.is-progress {
  border-color: #d3e0ee;
  background: #f5faff;
}

.maintenance-summary__card.is-resolved {
  border-color: #cde8d9;
  background: #f5fcf7;
}

.maintenance-summary__card.is-cost {
  border-color: #e4d6eb;
  background: #fcf8ff;
}

.maintenance-summary__copy {
  display: grid;
  gap: 0.28rem;
}

.maintenance-summary__copy > span {
  color: #263248;
  font-size: 0.76rem;
  font-weight: 550;
}

.maintenance-summary__copy > strong {
  color: #171d2a;
  font-size: 1.35rem;
  font-weight: 730;
  line-height: 1.2;
}

.maintenance-summary__copy > small {
  color: #727b8a;
  font-size: 0.68rem;
}

.maintenance-summary__icon {
  display: grid;
  width: 36px;
  height: 36px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 10px;
}

.maintenance-summary__icon svg {
  width: 20px;
  height: 20px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.7;
}

.is-open .maintenance-summary__icon {
  color: #a87520;
  background: #fff0cf;
}

.is-progress .maintenance-summary__icon {
  color: #416ca7;
  background: #e0edff;
}

.is-resolved .maintenance-summary__icon {
  color: #27835c;
  background: #d9f5e6;
}

.is-cost .maintenance-summary__icon {
  color: #8d47a8;
  background: #f1def8;
}

.maintenance-table-card {
  overflow: hidden;
  border: 1px solid #e0e5ed;
  border-radius: 13px;
  background: #fff;
  box-shadow: 0 6px 20px rgb(34 43 74 / 4%);
}

.maintenance-toolbar {
  display: flex;
  min-height: 68px;
  align-items: center;
  gap: 0.65rem;
  padding: 0 1rem;
  border-bottom: 1px solid #e8ebf0;
}

.maintenance-search,
.maintenance-filter,
.maintenance-date-filter {
  display: flex;
  height: 44px;
  flex: 0 0 auto;
  box-sizing: border-box;
  align-items: center;
  gap: 0.45rem;
  padding: 0;
  border: 0;
  border-radius: 0;
  color: #394253;
  background: #fff;
  font-size: 0.7rem;
}

.maintenance-search {
  width: min(330px, 36%);
  height: 44px;
  gap: 0.55rem;
  padding: 0 0.72rem;
  border: 1px solid #dfe4eb;
  border-radius: 7px;
  background: #fff;
  color: #8790a0;
}

.maintenance-search svg {
  width: 17px;
  height: 17px;
  flex: 0 0 auto;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.7;
}

.maintenance-search input {
  width: 100%;
  min-width: 0;
  border: 0;
  outline: 0;
  color: #30394c;
  font-size: 0.78rem;
}

.maintenance-search input::placeholder {
  color: #8b93a1;
}

.maintenance-filter select,
.maintenance-date-filter select {
  display: none;
}

.maintenance-filter > span {
  white-space: nowrap;
}

.maintenance-date-filter {
  position: relative;
}

.maintenance-status-filter .styled-select,
.maintenance-date-filter .styled-select {
  min-width: 118px;
  height: 44px;
}

.maintenance-status-filter .styled-select {
  width: 160px;
  height: 44px;
}

.maintenance-date-filter .styled-select {
  width: 168px;
  height: 44px;
}

.maintenance-status-filter .styled-select__menu {
  width: 310px;
  min-width: 310px;
  right: auto;
  left: 0;
}

.maintenance-status-filter :deep(.styled-select__trigger),
.maintenance-date-filter :deep(.styled-select__trigger) {
  box-sizing: border-box;
  min-height: 44px;
  height: 44px;
  justify-content: flex-start;
  gap: 0.4rem;
  padding: 0 0.72rem;
  border: 1px solid #dfe4eb;
  border-radius: 7px;
  background: #fff;
  color: #30394a;
  font-size: 0.82rem;
}

.maintenance-status-filter .styled-select__trigger > svg,
.maintenance-date-filter .styled-select__trigger > svg {
  margin-left: auto;
}

.maintenance-status-filter .styled-select__option,
.maintenance-date-filter .styled-select__option {
  min-height: 48px;
  font-size: 0.82rem;
}

.maintenance-date-filter .styled-select__menu {
  width: 220px;
  right: 0;
  left: auto;
}

.maintenance-create-button,
.maintenance-cancel-button {
  display: inline-flex;
  min-height: 35px;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  padding: 0.45rem 0.8rem;
  border: 1px solid #d9dee7;
  border-radius: 7px;
  background: #fff;
  color: #293346;
  font-size: 0.72rem;
  font-weight: 600;
  white-space: nowrap;
}

.maintenance-toolbar > .maintenance-create-button {
  box-sizing: border-box;
  height: 44px;
  min-height: 44px;
}

.maintenance-create-button {
  margin-left: auto;
}

.maintenance-create-button:hover:not(:disabled),
.maintenance-cancel-button:hover:not(:disabled) {
  border-color: #b8b8ec;
  background: #fafaff;
}

.maintenance-create-button:disabled,
.maintenance-cancel-button:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.maintenance-create-button svg {
  width: 15px;
  height: 15px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-width: 1.8;
}

.maintenance-table-wrap {
  width: 100%;
  overflow-x: auto;
}

.maintenance-table {
  width: 100%;
  min-width: 1120px;
  table-layout: fixed;
  border-collapse: separate;
  border-spacing: 0;
  color: #30394a;
  font-size: 0.7rem;
}

.maintenance-col-id {
  width: 4%;
}

.maintenance-col-tenant {
  width: 15%;
}

.maintenance-col-unit {
  width: 5%;
}

.maintenance-col-description {
  width: 13%;
}

.maintenance-col-date {
  width: 9%;
}

.maintenance-col-status {
  width: 9%;
}

.maintenance-col-expense {
  width: 11%;
}

.maintenance-col-resolution {
  width: 14%;
}

.maintenance-col-action {
  width: 20%;
}

.maintenance-table th {
  height: 36px;
  padding: 0.55rem 0.65rem;
  border-bottom: 1px solid #e6e9ef;
  background: #fafbfc;
  color: #596273;
  font-size: 0.63rem;
  font-weight: 650;
  text-align: left;
  text-transform: uppercase;
  white-space: nowrap;
}

.maintenance-action-heading,
.maintenance-table td:last-child {
  text-align: center;
}

.maintenance-table td {
  height: 67px;
  padding: 0.55rem 0.65rem;
  border-bottom: 1px solid #e9ecf1;
  vertical-align: middle;
}

.maintenance-table tbody tr:last-child td {
  border-bottom: 0;
}

.maintenance-id {
  color: #262f40;
  font-weight: 650;
}

.maintenance-tenant {
  display: flex;
  min-width: 125px;
  align-items: center;
  gap: 0.5rem;
  white-space: nowrap;
}

.maintenance-tenant__avatar {
  display: grid;
  width: 27px;
  height: 27px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 50%;
  background: #eef0f4;
  color: #586273;
  font-size: 0.62rem;
  font-weight: 650;
}

.maintenance-description {
  max-width: 175px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.maintenance-status {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.24rem 0.48rem;
  border-radius: 999px;
  background: #f0f2f5;
  color: #566174;
  font-size: 0.62rem;
  white-space: nowrap;
}

.maintenance-status i {
  width: 7px;
  height: 7px;
  border: 1px solid currentColor;
  border-radius: 50%;
}

.maintenance-status.is-open {
  background: #fff2d6;
  color: #a76d11;
}

.maintenance-status.is-assigned,
.maintenance-status.is-in-progress {
  background: #e7f0ff;
  color: #416ca7;
}

.maintenance-status.is-resolved {
  background: #ddf6e8;
  color: #267c52;
}

.maintenance-status.is-cancelled {
  background: #fce8e7;
  color: #ac4c46;
}

.maintenance-expense-input {
  display: inline-flex;
  width: 82px;
  height: 29px;
  align-items: center;
  overflow: hidden;
  border: 1px solid #d9dee7;
  border-radius: 6px;
  background: #fff;
  color: #3c4657;
}

.maintenance-expense-input > span {
  display: grid;
  height: 100%;
  place-items: center;
  padding: 0 0.42rem;
  border-right: 1px solid #d9dee7;
  background: #f9fafb;
}

.maintenance-expense-input input {
  width: 100%;
  min-width: 0;
  padding: 0 0.35rem;
  border: 0;
  outline: 0;
  color: #283244;
  font-size: 0.68rem;
}

.maintenance-resolution-input {
  box-sizing: border-box;
  width: 100%;
  max-width: 135px;
  height: 30px;
  padding: 0 0.45rem;
  border: 1px solid transparent;
  border-radius: 5px;
  outline: 0;
  background: transparent;
  color: #4b5565;
  font-size: 0.68rem;
}

.maintenance-resolution-input:hover,
.maintenance-resolution-input:focus {
  border-color: #d9dee7;
  background: #fff;
}

.maintenance-row-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.18rem;
  min-width: 0;
  white-space: nowrap;
}

.maintenance-row-actions :deep(.maintenance-status-select) {
  width: 96px;
  min-width: 0;
  flex: 0 0 96px;
}

.maintenance-row-actions :deep(.maintenance-status-select.styled-select.is-compact) {
  min-width: 0;
}

.maintenance-row-actions :deep(.maintenance-status-select .styled-select__trigger) {
  display: grid;
  grid-template-columns: 8px minmax(0, 1fr) 12px;
  min-height: 32px;
  height: 32px;
  justify-content: initial;
  gap: 0.25rem;
  padding: 0 0.4rem;
  border: 1px solid #d9dee7;
  border-radius: 7px;
  background: #fff;
  color: #465164;
  font-size: 0.64rem;
}

.maintenance-row-actions :deep(.maintenance-status-select .styled-select__trigger > svg) {
  margin-left: auto;
}

.maintenance-row-actions :deep(.maintenance-status-select .styled-select__trigger > span:not(.styled-select__dot)) {
  min-width: 0;
  text-align: left;
  white-space: nowrap;
}

.maintenance-row-actions :deep(.maintenance-status-select .styled-select__menu) {
  width: 210px;
  right: auto;
  left: 0;
}

.maintenance-row-actions :deep(.maintenance-status-select .styled-select__option) {
  min-height: 48px;
  justify-content: flex-start;
  font-size: 0.82rem;
}

.maintenance-row-actions :deep(.maintenance-status-select .styled-select__option > svg) {
  margin-left: auto;
}

.maintenance-save-button,
.maintenance-view-button {
  display: inline-flex;
  min-height: 32px;
  align-items: center;
  justify-content: center;
  gap: 0.25rem;
  padding: 0 0.35rem;
  border: 1px solid #d9dee7;
  border-radius: 8px;
  background: #fff;
  color: #354052;
  font-size: 0.64rem;
}

.maintenance-save-button {
  min-width: 46px;
  border-color: #5b5fe8;
  background: #5b5fe8;
  color: #fff;
  font-weight: 650;
}

.maintenance-view-button {
  min-width: 54px;
  border-color: #d4dae4;
  background: #fff;
  color: #4a5568;
}

.maintenance-save-button:hover:not(:disabled) {
  background: #484cd0;
}

.maintenance-save-button:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.maintenance-view-button:hover {
  background: #f7f8fb;
}

.maintenance-view-button svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.7;
}

.maintenance-empty {
  display: grid;
  min-height: 150px;
  align-content: center;
  justify-items: center;
  gap: 0.35rem;
  color: #778198;
  font-size: 0.78rem;
}

.maintenance-empty strong {
  color: #30394a;
  font-size: 0.86rem;
}

.maintenance-table-footer {
  display: flex;
  min-height: 52px;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.65rem 1rem;
  border-top: 1px solid #e9ecf1;
  color: #707a8a;
  font-size: 0.68rem;
}

.maintenance-pagination {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  color: #30394a;
}

.maintenance-pagination button {
  display: grid;
  width: 26px;
  height: 26px;
  place-items: center;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: #616d7e;
  font-size: 1.2rem;
}

.maintenance-pagination button:disabled {
  color: #c0c5ce;
  cursor: not-allowed;
}

.maintenance-modal-backdrop {
  position: fixed;
  z-index: 100;
  inset: 0;
  display: grid;
  overflow-y: auto;
  padding: 1rem;
  place-items: center;
  background: rgb(17 24 39 / 46%);
}

.maintenance-modal {
  width: min(100%, 520px);
  padding: 1.35rem;
  border: 1px solid #e7eaf0;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 24px 70px rgb(17 24 39 / 24%);
}

.maintenance-create-modal {
  width: min(100%, 460px);
  overflow: visible;
  padding: 1.1rem;
}

.maintenance-create-modal .maintenance-modal__header {
  margin: -1.1rem -1.1rem 1rem;
  padding-right: 1.1rem;
  padding-left: 1.1rem;
}

.maintenance-modal__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1.2rem;
}

.maintenance-modal__header .page-heading__eyebrow {
  margin: 0 0 0.3rem;
  color: #5b5fe8;
  font-size: 0.62rem;
  font-weight: 750;
  letter-spacing: 0.1em;
}

.maintenance-modal__header h2 {
  margin: 0;
  color: #20283a;
  font-size: 1.05rem;
}

.maintenance-modal__identity {
  display: flex;
  align-items: center;
  gap: 0.7rem;
}

.maintenance-modal__identity strong {
  display: block;
  color: #fff;
  font-size: 0.92rem;
  font-weight: 790;
}

.maintenance-modal__identity h2 {
  margin: 0.18rem 0 0;
  color: #c7d1ec;
  font-size: 0.62rem;
  letter-spacing: 0.02em;
}

.maintenance-modal__brand-mark {
  display: grid;
  width: 38px;
  height: 38px;
  flex: 0 0 auto;
  place-items: center;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.08);
}

.maintenance-modal__brand-mark svg {
  width: 20px;
  height: 20px;
  fill: none;
  stroke: #fff;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.6;
}

.maintenance-modal__header > button {
  display: grid;
  width: 30px;
  height: 30px;
  flex: 0 0 30px;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 7px;
  background: #f1f3f7;
  color: #556174;
  font-size: 1.2rem;
  line-height: 1;
}

.maintenance-modal form {
  display: grid;
  gap: 0.6rem;
}

.maintenance-modal__header {
  min-height: 58px;
  align-items: center;
  margin: -1.35rem -1.35rem 1.15rem;
  padding: 0.75rem 1.35rem;
  border-bottom: 1px solid #e5e9f1;
  background: #162d67;
  border-radius: 14px 14px 0 0;
}

.maintenance-modal__header .page-heading__eyebrow {
  color: #bdc9ef;
}

.maintenance-modal__header h2 {
  color: #fff;
}

.maintenance-modal__header > button {
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
}

.maintenance-create-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.7rem;
}

.maintenance-create-field {
  display: grid;
  gap: 0.35rem;
}

.maintenance-create-field label,
.maintenance-modal form > label {
  margin: 0;
  color: #4c5668;
  font-size: 0.72rem;
  font-weight: 650;
}

.maintenance-create-field .form-control {
  min-height: 38px;
  border-color: #e1e5ed;
  border-radius: 7px;
  background: #fff;
  color: #30394a;
  font-size: 0.78rem;
}

.maintenance-tenant-select :deep(.styled-select__trigger) {
  min-height: 38px;
  padding: 0 0.65rem;
  border-color: #dce1e9;
  border-radius: 7px;
  background: #fff;
  font-size: 0.76rem;
}

.maintenance-tenant-select :deep(.styled-select__menu) {
  z-index: 110;
}

.maintenance-create-static {
  display: flex;
  min-height: 38px;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0 0.65rem;
  border: 1px solid #e1e5ed;
  border-radius: 7px;
  color: #30394a;
  font-size: 0.76rem;
}

.maintenance-create-status {
  justify-content: flex-start;
  gap: 0.45rem;
  border-color: #d9eee5;
  background: #effaf6;
  color: #23866d;
}

.maintenance-create-status i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #43b98a;
}

.maintenance-create-date svg {
  width: 15px;
  height: 15px;
  flex: 0 0 15px;
  stroke: #778198;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.5;
}

.maintenance-modal form > label {
  margin-top: 0.25rem;
  color: #475266;
  font-size: 0.74rem;
  font-weight: 650;
}

.maintenance-modal textarea {
  resize: vertical;
}

.maintenance-modal form > footer,
.maintenance-modal__footer {
  display: flex;
  justify-content: flex-end;
  gap: 0.55rem;
  margin-top: 0.6rem;
}

.maintenance-create-modal form > .maintenance-create-modal__footer {
  justify-content: space-between;
  margin-top: 0.25rem;
}

.maintenance-modal__note {
  margin: 0.25rem 0 0;
  color: #a76d11;
  font-size: 0.72rem;
}

.maintenance-detail-modal {
  width: min(100%, 640px);
  padding: 1.35rem;
}

.maintenance-detail-modal__request-badge {
  margin-left: auto;
  align-self: center;
  padding: 0.28rem 0.48rem;
  border-radius: 999px;
  background: #edf0fb;
  color: #6470a8;
  font-size: 0.58rem;
  font-weight: 750;
  letter-spacing: 0.08em;
  white-space: nowrap;
}

.maintenance-detail-modal dl {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.72rem;
  margin: 0;
}

.maintenance-detail-modal dl > div {
  display: grid;
  gap: 0.28rem;
  min-height: 68px;
  align-content: center;
  padding: 0.72rem;
  border-radius: 8px;
  border: 1px solid #edf0f5;
  background: #fafbfc;
}

.maintenance-detail-modal dt {
  color: #798397;
  font-size: 0.66rem;
}

.maintenance-detail-modal dd {
  margin: 0;
  color: #30394a;
  font-size: 0.76rem;
  overflow-wrap: anywhere;
}

.maintenance-detail-modal__full {
  grid-column: 1 / -1;
}

.maintenance-modal__footer {
  margin-top: 1rem;
}

.maintenance-detail-modal .maintenance-modal__footer {
  justify-content: space-between;
  margin: 1rem -1.35rem -1.35rem;
  padding: 0.8rem 1.35rem;
  border-top: 1px solid #e6e9ef;
}

.maintenance-detail-modal .maintenance-modal__footer .maintenance-create-button {
  min-height: 38px;
  border-color: #5b45d6;
  background: #5b45d6;
  color: #fff;
}

.maintenance-detail-modal .maintenance-modal__footer .maintenance-create-button svg {
  width: 15px;
  height: 15px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.6;
}

@media (max-width: 1050px) {
  .maintenance-summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .maintenance-toolbar {
    flex-wrap: wrap;
  }

  .maintenance-search {
    width: min(260px, 100%);
  }
}

@media (max-width: 600px) {
  .maintenance-summary {
    gap: 0.6rem;
  }

  .maintenance-summary__card {
    min-height: 102px;
    padding: 0.8rem;
  }

  .maintenance-summary__copy > span {
    font-size: 0.68rem;
  }

  .maintenance-summary__copy > strong {
    font-size: 1.15rem;
  }

  .maintenance-toolbar {
    align-items: stretch;
  }

  .maintenance-search {
    width: 100%;
  }

  .maintenance-filter,
  .maintenance-date-filter {
    flex: 1 1 auto;
    justify-content: center;
  }

  .maintenance-create-button {
    margin-left: 0;
  }

  .maintenance-table-footer {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
