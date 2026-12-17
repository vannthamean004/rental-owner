<script setup>
import { onMounted, ref } from 'vue';
import PageHeading from '../components/PageHeading.vue';
import StatusBadge from '../components/StatusBadge.vue';
import {
  createLease,
  listLeases,
  terminateLease,
  updateLease
} from '../services/lease-api.js';
import { listTenants } from '../services/tenant-api.js';
import { listUnits } from '../services/unit-api.js';

const leases = ref([]);
const tenants = ref([]);
const units = ref([]);
const isLoading = ref(true);
const isSubmitting = ref(false);
const errorMessage = ref('');
const editingId = ref(null);
const form = ref({
  tenantId: '',
  unitId: '',
  startDate: '',
  endDate: '',
  monthlyRent: '',
  depositAmount: '',
  status: 'draft'
});

async function loadData() {
  isLoading.value = true;
  errorMessage.value = '';

  try {
    const [leaseList, tenantList, unitList] = await Promise.all([
      listLeases(),
      listTenants(),
      listUnits()
    ]);
    leases.value = leaseList;
    tenants.value = tenantList;
    units.value = unitList;

    if (!form.value.tenantId && tenantList.length) {
      form.value.tenantId = tenantList[0].id;
    }
    if (!form.value.unitId && unitList.length) {
      form.value.unitId = unitList[0].id;
    }
  } catch (error) {
    errorMessage.value =
      error.message || 'Unable to load leases, tenants or units';
  } finally {
    isLoading.value = false;
  }
}

function startEdit(lease) {
  editingId.value = lease.id;
  form.value = {
    tenantId: lease.tenantId,
    unitId: lease.unitId,
    startDate: lease.startDate,
    endDate: lease.endDate,
    monthlyRent: lease.monthlyRent,
    depositAmount: lease.depositAmount,
    status: lease.status
  };
}

function resetForm() {
  editingId.value = null;
  form.value = {
    tenantId: tenants.value[0]?.id ?? '',
    unitId: units.value[0]?.id ?? '',
    startDate: '',
    endDate: '',
    monthlyRent: '',
    depositAmount: '',
    status: 'draft'
  };
}

function buildPayload() {
  return {
    tenantId: Number(form.value.tenantId),
    unitId: Number(form.value.unitId),
    startDate: form.value.startDate,
    endDate: form.value.endDate,
    monthlyRent: Number(form.value.monthlyRent || 0),
    depositAmount: Number(form.value.depositAmount || 0),
    status: form.value.status
  };
}

async function submit() {
  isSubmitting.value = true;
  errorMessage.value = '';

  try {
    const payload = buildPayload();
    if (editingId.value) {
      await updateLease(editingId.value, payload);
    } else {
      await createLease(payload);
    }
    resetForm();
    await loadData();
  } catch (error) {
    errorMessage.value = error.message || 'Unable to save lease';
  } finally {
    isSubmitting.value = false;
  }
}

async function terminate(leaseId) {
  errorMessage.value = '';
  try {
    await terminateLease(leaseId);
    await loadData();
  } catch (error) {
    errorMessage.value = error.message || 'Unable to terminate lease';
  }
}

onMounted(loadData);
</script>

<template>
  <main class="container py-5">
    <PageHeading
      eyebrow="RESIDENTS"
      title="Leases"
      description="Manage tenancy terms, rent, deposits, and contract status."
    />

    <p v-if="errorMessage" class="alert alert-danger" role="alert">
      {{ errorMessage }}
    </p>

    <form class="card card-body mb-4" @submit.prevent="submit" novalidate>
      <h2 class="h5">
        {{ editingId ? 'Edit lease' : 'Create lease' }}
      </h2>
      <div class="row g-3">
        <div class="col-md-3">
          <label class="form-label" for="lease-tenant">Tenant</label>
          <select
            id="lease-tenant"
            v-model="form.tenantId"
            class="form-select"
            required
          >
            <option value="" disabled>Select tenant</option>
            <option
              v-for="tenant in tenants"
              :key="tenant.id"
              :value="tenant.id"
            >
              {{ tenant.fullName }}
            </option>
          </select>
        </div>
        <div class="col-md-3">
          <label class="form-label" for="lease-unit">Unit</label>
          <select
            id="lease-unit"
            v-model="form.unitId"
            class="form-select"
            required
          >
            <option value="" disabled>Select unit</option>
            <option
              v-for="unit in units"
              :key="unit.id"
              :value="unit.id"
            >
              {{ unit.unitNumber }}
            </option>
          </select>
        </div>
        <div class="col-md-3">
          <label class="form-label" for="lease-start-date">Start date</label>
          <input
            id="lease-start-date"
            v-model="form.startDate"
            type="date"
            class="form-control"
            required
          >
        </div>
        <div class="col-md-3">
          <label class="form-label" for="lease-end-date">End date (optional)</label>
          <input
            id="lease-end-date"
            v-model="form.endDate"
            type="date"
            class="form-control"
          >
          <div class="form-text">
            Leave blank if the tenant's move-out date is unknown.
          </div>
        </div>
        <div class="col-md-4">
          <label class="form-label" for="lease-monthly-rent">Monthly rent (cents)</label>
          <input
            id="lease-monthly-rent"
            v-model="form.monthlyRent"
            type="number"
            min="0"
            step="1"
            class="form-control"
          >
        </div>
        <div class="col-md-4">
          <label class="form-label" for="lease-deposit">Deposit (cents)</label>
          <input
            id="lease-deposit"
            v-model="form.depositAmount"
            type="number"
            min="0"
            step="1"
            class="form-control"
          >
        </div>
        <div class="col-md-4">
          <label class="form-label" for="lease-status">Status</label>
          <select id="lease-status" v-model="form.status" class="form-select">
            <option value="draft">Draft</option>
            <option value="active">Active</option>
            <option value="terminated">Terminated</option>
            <option value="expired">Expired</option>
          </select>
        </div>
      </div>
      <div class="mt-3 d-flex gap-2">
        <button class="btn btn-primary" type="submit" :disabled="isSubmitting">
          {{ isSubmitting ? 'Saving...' : (editingId ? 'Update lease' : 'Create lease') }}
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

    <p v-if="isLoading" class="text-secondary">Loading leases...</p>
    <div v-else-if="leases.length" class="table-responsive">
      <table class="table align-middle">
        <thead>
          <tr>
            <th>Tenant ID</th>
            <th>Unit ID</th>
            <th>Start</th>
            <th>End</th>
            <th>Monthly rent</th>
            <th>Deposit</th>
            <th>Status</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="lease in leases" :key="lease.id">
            <td>{{ lease.tenantId }}</td>
            <td>{{ lease.unitId }}</td>
            <td>{{ lease.startDate }}</td>
            <td>{{ lease.endDate || 'Ongoing' }}</td>
            <td>{{ lease.monthlyRent }}</td>
            <td>{{ lease.depositAmount }}</td>
            <td><StatusBadge :status="lease.status" /></td>
            <td class="text-end text-nowrap">
              <button
                class="btn btn-sm btn-outline-primary me-1"
                type="button"
                @click="startEdit(lease)"
              >
                Edit
              </button>
              <button
                v-if="lease.status !== 'terminated'"
                class="btn btn-sm btn-outline-danger"
                type="button"
                @click="terminate(lease.id)"
              >
                Terminate
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="text-muted">No leases found.</p>
  </main>
</template>
