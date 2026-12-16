<script setup>
import { onMounted, ref } from 'vue';
import PageHeading from '../components/PageHeading.vue';
import StatusBadge from '../components/StatusBadge.vue';
import {
  listMaintenanceRequests,
  updateMaintenanceRequest
} from '../services/maintenance-api.js';

const requests = ref([]);
const isLoading = ref(true);
const isSaving = ref(false);
const errorMessage = ref('');
const successMessage = ref('');

async function loadData() {
  isLoading.value = true;
  errorMessage.value = '';
  try {
    requests.value = await listMaintenanceRequests();
  } catch (error) {
    errorMessage.value =
      error.message || 'Unable to load maintenance requests';
  } finally {
    isLoading.value = false;
  }
}

async function save(request, status) {
  isSaving.value = true;
  errorMessage.value = '';
  successMessage.value = '';
  try {
    await updateMaintenanceRequest(request.id, {
      status,
      assignedTo:
        status === 'open' ? null : request.assignedTo,
      resolution: request.resolution,
      expense: Number(request.expense || 0)
    });
    successMessage.value =
      `Maintenance request ${request.id} updated`;
    await loadData();
  } catch (error) {
    errorMessage.value =
      error.message || 'Unable to update maintenance request';
  } finally {
    isSaving.value = false;
  }
}

onMounted(loadData);
</script>

<template>
  <main class="container py-5">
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
    <div v-else-if="requests.length" class="table-responsive">
      <table class="table align-middle">
        <thead>
          <tr>
            <th>ID</th>
            <th>Tenant</th>
            <th>Unit</th>
            <th>Description</th>
            <th>Status</th>
            <th>Expense (cents)</th>
            <th>Resolution</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="request in requests" :key="request.id">
            <td>{{ request.id }}</td>
            <td>{{ request.tenantId }}</td>
            <td>{{ request.unitId }}</td>
            <td>{{ request.description }}</td>
            <td><StatusBadge :status="request.status" /></td>
            <td>
              <input
                v-model.number="request.expense"
                class="form-control form-control-sm"
                type="number"
                min="0"
                step="1"
              >
            </td>
            <td>
              <input
                v-model="request.resolution"
                class="form-control form-control-sm"
                type="text"
                placeholder="Resolution"
              >
            </td>
            <td>
              <select
                class="form-select form-select-sm"
                :disabled="isSaving"
                @change="save(request, $event.target.value)"
              >
                <option value="" disabled selected>Update status</option>
                <option value="assigned">Assigned</option>
                <option value="in_progress">In progress</option>
                <option value="resolved">Resolved</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="text-muted">No maintenance requests found.</p>
  </main>
</template>
