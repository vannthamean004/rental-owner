<script setup>
import { onMounted, ref } from 'vue';
import PageHeading from '../components/PageHeading.vue';
import { getCurrentOwner } from '../services/auth-api.js';
import { updateOwnerBankDetails } from '../services/owner-account-api.js';

const form = ref({
  bankName: '',
  bankAccountName: '',
  bankAccountNumber: '',
  bankCurrency: 'USD'
});
const isLoading = ref(true);
const isSaving = ref(false);
const errorMessage = ref('');
const successMessage = ref('');

async function loadAccount() {
  isLoading.value = true;
  errorMessage.value = '';
  try {
    const response = await getCurrentOwner();
    const owner = response?.owner || {};
    form.value = {
      bankName: owner.bankName || '',
      bankAccountName: owner.bankAccountName || '',
      bankAccountNumber: owner.bankAccountNumber || '',
      bankCurrency: owner.bankCurrency || 'USD'
    };
  } catch (error) {
    errorMessage.value = error.message || 'Unable to load owner account';
  } finally {
    isLoading.value = false;
  }
}

async function saveBankDetails() {
  isSaving.value = true;
  errorMessage.value = '';
  successMessage.value = '';
  try {
    const owner = await updateOwnerBankDetails(form.value);
    if (!owner) {
      throw new Error('The saved bank details were not returned');
    }
    form.value = {
      bankName: owner.bankName || '',
      bankAccountName: owner.bankAccountName || '',
      bankAccountNumber: owner.bankAccountNumber || '',
      bankCurrency: owner.bankCurrency || 'USD'
    };
    successMessage.value = 'Invoice bank details saved.';
  } catch (error) {
    errorMessage.value = error.message || 'Unable to save bank details';
  } finally {
    isSaving.value = false;
  }
}

onMounted(loadAccount);
</script>

<template>
  <main class="container py-5 owner-account-page">
    <PageHeading
      eyebrow="ACCOUNT"
      title="Owner account"
      description="Manage the bank details shown on printed invoices."
    />

    <p v-if="errorMessage" class="alert alert-danger" role="alert">
      {{ errorMessage }}
    </p>
    <p v-if="successMessage" class="alert alert-success" role="status">
      {{ successMessage }}
    </p>
    <p v-if="isLoading" class="text-secondary">Loading owner account...</p>

    <form
      v-else
      class="card card-body owner-account-card"
      @submit.prevent="saveBankDetails"
    >
      <div class="owner-account-card__heading">
        <h2>Invoice bank details</h2>
        <p>These details appear on invoices when provided.</p>
      </div>

      <div class="owner-account-grid">
        <div class="owner-account-field">
          <label class="form-label" for="owner-bank-name">Bank name</label>
          <input
            id="owner-bank-name"
            v-model="form.bankName"
            class="form-control"
            type="text"
            maxlength="80"
            placeholder="e.g. ABA Bank"
          >
        </div>
        <div class="owner-account-field">
          <label class="form-label" for="owner-bank-currency">Account currency</label>
          <select
            id="owner-bank-currency"
            v-model="form.bankCurrency"
            class="form-select"
          >
            <option value="USD">USD</option>
            <option value="KHR">KHR</option>
          </select>
        </div>
        <div class="owner-account-field">
          <label class="form-label" for="owner-bank-account-name">Account name</label>
          <input
            id="owner-bank-account-name"
            v-model="form.bankAccountName"
            class="form-control"
            type="text"
            maxlength="120"
            autocomplete="off"
          >
        </div>
        <div class="owner-account-field">
          <label class="form-label" for="owner-bank-account-number">Account number</label>
          <input
            id="owner-bank-account-number"
            v-model="form.bankAccountNumber"
            class="form-control"
            type="text"
            maxlength="50"
            inputmode="text"
            autocomplete="off"
          >
        </div>
      </div>

      <div class="owner-account-card__footer">
        <p>Leave fields blank to omit bank details from invoices.</p>
        <button class="btn btn-primary" type="submit" :disabled="isSaving">
          {{ isSaving ? 'Saving...' : 'Save bank details' }}
        </button>
      </div>
    </form>
  </main>
</template>

<style scoped>
.owner-account-page {
  max-width: 920px;
}

.owner-account-card {
  gap: 0;
  padding: var(--workspace-card-inset) !important;
  border: 1px solid #e5e8ef;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 3px 12px rgba(27, 38, 74, 0.035);
}

.owner-account-card__heading h2 {
  margin: 0;
  color: #20283a;
  font-size: 1rem;
  font-weight: 700;
}

.owner-account-card__heading p,
.owner-account-card__footer p {
  margin: 0;
  color: #778198;
  font-size: 0.78rem;
}

.owner-account-card__heading p {
  margin-top: 0.35rem;
}

.owner-account-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1rem;
  margin-top: 1.25rem;
}

.owner-account-field {
  min-width: 0;
}

.owner-account-field .form-label {
  margin-bottom: 0.38rem;
  color: #465064;
  font-size: 0.75rem;
  font-weight: 600;
}

.owner-account-field .form-control,
.owner-account-field .form-select {
  min-height: 40px;
  border-color: #dce1e9;
  border-radius: 7px;
  font-size: 0.82rem;
}

.owner-account-card__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-top: 1.25rem;
}

.owner-account-card__footer .btn {
  min-height: 38px;
  padding: 0.45rem 0.8rem;
  font-size: 0.78rem;
}

@media (max-width: 600px) {
  .owner-account-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .owner-account-card__footer {
    align-items: stretch;
    flex-direction: column;
  }
}
</style>
