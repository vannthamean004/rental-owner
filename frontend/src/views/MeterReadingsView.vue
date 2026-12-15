<script setup>
import { computed, onMounted, ref } from 'vue';
import {
  createMeterReading,
  listMeterReadings,
  updateMeterReading
} from '../services/meter-reading-api.js';
import { listUnits } from '../services/unit-api.js';

const meterReadings = ref([]);
const units = ref([]);
const isLoading = ref(true);
const isSubmitting = ref(false);
const errorMessage = ref('');
const editingId = ref(null);
const form = ref({
  unitId: '',
  utilityType: 'water',
  periodStart: '',
  periodEnd: '',
  previousReading: '',
  currentReading: '',
  flatRate: ''
});

const preview = computed(() => {
  const previous = Number(form.value.previousReading);
  const current = Number(form.value.currentReading);
  const flatRate = Number(form.value.flatRate);

  if (
    !Number.isFinite(previous) ||
    !Number.isFinite(current) ||
    current < previous ||
    !Number.isFinite(flatRate)
  ) {
    return { usage: 0, amount: 0, valid: false };
  }

  const usage = current - previous;
  return {
    usage,
    amount: usage * flatRate,
    valid: true
  };
});

async function loadData() {
  isLoading.value = true;
  errorMessage.value = '';

  try {
    const [readingList, unitList] = await Promise.all([
      listMeterReadings(),
      listUnits()
    ]);
    meterReadings.value = readingList;
    units.value = unitList;
    if (!form.value.unitId && unitList.length) {
      form.value.unitId = unitList[0].id;
    }
  } catch (error) {
    errorMessage.value =
      error.message || 'Unable to load meter readings';
  } finally {
    isLoading.value = false;
  }
}

function startEdit(reading) {
  editingId.value = reading.id;
  form.value = {
    unitId: reading.unitId,
    utilityType: reading.utilityType,
    periodStart: reading.periodStart,
    periodEnd: reading.periodEnd,
    previousReading: reading.previousReading,
    currentReading: reading.currentReading,
    flatRate: reading.flatRate
  };
}

function resetForm() {
  editingId.value = null;
  form.value = {
    unitId: units.value[0]?.id ?? '',
    utilityType: 'water',
    periodStart: '',
    periodEnd: '',
    previousReading: '',
    currentReading: '',
    flatRate: ''
  };
}

async function submit() {
  isSubmitting.value = true;
  errorMessage.value = '';

  try {
    const payload = {
      unitId: Number(form.value.unitId),
      utilityType: form.value.utilityType,
      periodStart: form.value.periodStart,
      periodEnd: form.value.periodEnd,
      previousReading: Number(form.value.previousReading),
      currentReading: Number(form.value.currentReading),
      flatRate: Number(form.value.flatRate)
    };

    if (editingId.value) {
      await updateMeterReading(editingId.value, payload);
    } else {
      await createMeterReading(payload);
    }
    resetForm();
    await loadData();
  } catch (error) {
    errorMessage.value =
      error.message || 'Unable to save meter reading';
  } finally {
    isSubmitting.value = false;
  }
}

onMounted(loadData);
</script>

<template>
  <main class="container py-5">
    <div class="d-flex align-items-center justify-content-between mb-4">
      <h1 class="h3 mb-0">Meter Readings</h1>
      <RouterLink class="btn btn-outline-secondary" to="/dashboard">
        Dashboard
      </RouterLink>
    </div>

    <p v-if="errorMessage" class="alert alert-danger" role="alert">
      {{ errorMessage }}
    </p>

    <form class="card card-body mb-4" @submit.prevent="submit" novalidate>
      <h2 class="h5">
        {{ editingId ? 'Edit meter reading' : 'Create meter reading' }}
      </h2>
      <div class="row g-3">
        <div class="col-md-3">
          <label class="form-label" for="meter-unit">Unit</label>
          <select
            id="meter-unit"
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
        <div class="col-md-2">
          <label class="form-label" for="meter-utility">Utility</label>
          <select
            id="meter-utility"
            v-model="form.utilityType"
            class="form-select"
          >
            <option value="water">Water</option>
            <option value="electricity">Electricity</option>
          </select>
        </div>
        <div class="col-md-2">
          <label class="form-label" for="meter-period-start">Period start</label>
          <input
            id="meter-period-start"
            v-model="form.periodStart"
            type="date"
            class="form-control"
            required
          >
        </div>
        <div class="col-md-2">
          <label class="form-label" for="meter-period-end">Period end</label>
          <input
            id="meter-period-end"
            v-model="form.periodEnd"
            type="date"
            class="form-control"
            required
          >
        </div>
        <div class="col-md-3">
          <label class="form-label" for="meter-flat-rate">
            Flat rate (cents)
          </label>
          <input
            id="meter-flat-rate"
            v-model="form.flatRate"
            type="number"
            min="0"
            step="1"
            class="form-control"
          >
        </div>
        <div class="col-md-3">
          <label class="form-label" for="meter-previous">Previous reading</label>
          <input
            id="meter-previous"
            v-model="form.previousReading"
            type="number"
            min="0"
            step="0.001"
            class="form-control"
          >
        </div>
        <div class="col-md-3">
          <label class="form-label" for="meter-current">Current reading</label>
          <input
            id="meter-current"
            v-model="form.currentReading"
            type="number"
            min="0"
            step="0.001"
            class="form-control"
          >
        </div>
      </div>

      <div class="alert alert-secondary mt-3 mb-0">
        <strong>Preview:</strong>
        Usage {{ preview.valid ? preview.usage : '-' }}
        · Amount {{ preview.valid ? preview.amount : '-' }} cents
      </div>

      <div class="mt-3 d-flex gap-2">
        <button class="btn btn-primary" type="submit" :disabled="isSubmitting">
          {{ isSubmitting ? 'Saving...' : (editingId ? 'Update reading' : 'Create reading') }}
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

    <p v-if="isLoading" class="text-secondary">Loading meter readings...</p>
    <div v-else-if="meterReadings.length" class="table-responsive">
      <table class="table align-middle">
        <thead>
          <tr>
            <th>Unit ID</th>
            <th>Utility</th>
            <th>Period</th>
            <th>Previous</th>
            <th>Current</th>
            <th>Usage</th>
            <th>Flat rate</th>
            <th>Amount</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="reading in meterReadings" :key="reading.id">
            <td>{{ reading.unitId }}</td>
            <td>{{ reading.utilityType }}</td>
            <td>{{ reading.periodStart }} - {{ reading.periodEnd }}</td>
            <td>{{ reading.previousReading }}</td>
            <td>{{ reading.currentReading }}</td>
            <td>{{ reading.usage }}</td>
            <td>{{ reading.flatRate }}</td>
            <td>{{ reading.amount }}</td>
            <td class="text-end">
              <button
                class="btn btn-sm btn-outline-primary"
                type="button"
                @click="startEdit(reading)"
              >
                Edit
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="text-muted">No meter readings found.</p>
  </main>
</template>
