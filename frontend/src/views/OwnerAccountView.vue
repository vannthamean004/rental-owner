<script setup>
import { computed, onMounted, ref } from 'vue';
import PageHeading from '../components/PageHeading.vue';
import CurrencyFlag from '../components/CurrencyFlag.vue';
import StyledSelect from '../components/StyledSelect.vue';
import { getCurrentOwner } from '../services/auth-api.js';
import {
  updateOwnerBankDetails,
  updateOwnerExchangeRate,
  updateOwnerInvoiceImages
} from '../services/owner-account-api.js';

const form = ref({
  bankName: '',
  bankAccountName: '',
  bankAccountNumber: '',
  bankCurrency: 'USD'
});
const currencyOptions = [
  { value: 'USD', label: 'USD ($)' },
  { value: 'KHR', label: 'KHR (៛)' }
];
const isLoading = ref(true);
const isSaving = ref(false);
const errorMessage = ref('');
const successMessage = ref('');
const exchangeRateKhrPerUsd = ref('');
const isSavingExchangeRate = ref(false);
const exchangeRateErrorMessage = ref('');
const exchangeRateSuccessMessage = ref('');
const reverseExchangeRate = computed(() => {
  const rate = Number(exchangeRateKhrPerUsd.value);
  return rate > 0
    ? (1 / rate).toLocaleString('en-US', { maximumFractionDigits: 8 })
    : '';
});
const signatureDataUrl = ref('');
const savedSignatureDataUrl = ref('');
const paymentQrDataUrl = ref('');
const savedPaymentQrDataUrl = ref('');
const signatureFileInput = ref(null);
const paymentQrFileInput = ref(null);
const isSavingSignature = ref(false);
const signatureErrorMessage = ref('');
const signatureSuccessMessage = ref('');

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
    exchangeRateKhrPerUsd.value =
      owner.exchangeRateKhrPerUsd == null
        ? ''
        : String(owner.exchangeRateKhrPerUsd);
    signatureDataUrl.value = owner.signatureDataUrl || '';
    savedSignatureDataUrl.value = signatureDataUrl.value;
    paymentQrDataUrl.value = owner.paymentQrDataUrl || '';
    savedPaymentQrDataUrl.value = paymentQrDataUrl.value;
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

async function saveExchangeRate() {
  isSavingExchangeRate.value = true;
  exchangeRateErrorMessage.value = '';
  exchangeRateSuccessMessage.value = '';
  try {
    const rate = exchangeRateKhrPerUsd.value;
    const owner = await updateOwnerExchangeRate(
      rate == null || rate === '' ? null : String(rate)
    );
    if (!owner) {
      throw new Error('The saved exchange rate was not returned');
    }
    exchangeRateKhrPerUsd.value =
      owner.exchangeRateKhrPerUsd == null
        ? ''
        : String(owner.exchangeRateKhrPerUsd);
    exchangeRateSuccessMessage.value = 'Currency exchange rate saved.';
  } catch (error) {
    exchangeRateErrorMessage.value =
      error.message || 'Unable to save the currency exchange rate';
  } finally {
    isSavingExchangeRate.value = false;
  }
}

function readImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('The signature image could not be read'));
        return;
      }
      resolve(reader.result);
    });
    reader.addEventListener('error', () => {
      reject(new Error('The signature image could not be read'));
    });
    reader.readAsDataURL(file);
  });
}

async function setInvoiceImage(file, kind) {
  if (!file) return;

  signatureErrorMessage.value = '';
  signatureSuccessMessage.value = '';
  if (
    !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
    file.size > 48_000
  ) {
    signatureErrorMessage.value =
      'Choose a PNG, JPEG or WebP image smaller than 48 KB.';
    const input = kind === 'signature'
      ? signatureFileInput.value
      : paymentQrFileInput.value;
    if (input) input.value = '';
    return;
  }

  try {
    const dataUrl = await readImageFile(file);
    if (kind === 'signature') {
      signatureDataUrl.value = dataUrl;
    } else {
      paymentQrDataUrl.value = dataUrl;
    }
  } catch (error) {
    signatureErrorMessage.value =
      error.message || 'Unable to read the invoice image';
    const input = kind === 'signature'
      ? signatureFileInput.value
      : paymentQrFileInput.value;
    if (input) input.value = '';
  }
}

function handleSignatureFileChange(event) {
  return setInvoiceImage(event.target.files?.[0], 'signature');
}

function handlePaymentQrFileChange(event) {
  return setInvoiceImage(event.target.files?.[0], 'paymentQr');
}

function handleImageDrop(event, kind) {
  return setInvoiceImage(event.dataTransfer?.files?.[0], kind);
}

function clearInvoiceImage(kind) {
  if (kind === 'signature') {
    signatureDataUrl.value = '';
    if (signatureFileInput.value) {
      signatureFileInput.value.value = '';
    }
  } else {
    paymentQrDataUrl.value = '';
    if (paymentQrFileInput.value) {
      paymentQrFileInput.value.value = '';
    }
  }
  signatureSuccessMessage.value = '';
}

async function saveInvoiceImages() {
  isSavingSignature.value = true;
  signatureErrorMessage.value = '';
  signatureSuccessMessage.value = '';
  try {
    const owner = await updateOwnerInvoiceImages({
      signatureDataUrl: signatureDataUrl.value || null,
      paymentQrDataUrl: paymentQrDataUrl.value || null
    });
    if (!owner) {
      throw new Error('The saved invoice images were not returned');
    }
    signatureDataUrl.value = owner.signatureDataUrl || '';
    savedSignatureDataUrl.value = signatureDataUrl.value;
    paymentQrDataUrl.value = owner.paymentQrDataUrl || '';
    savedPaymentQrDataUrl.value = paymentQrDataUrl.value;
    signatureSuccessMessage.value = 'Invoice signature and QR saved.';
  } catch (error) {
    signatureErrorMessage.value =
      error.message || 'Unable to save invoice images';
  } finally {
    isSavingSignature.value = false;
  }
}

onMounted(loadAccount);
</script>

<template>
  <main class="container py-5 owner-account-page">
    <PageHeading
      eyebrow="ACCOUNT"
      title="Owner account"
      description="Manage the bank details, payment QR code and signature shown on invoices."
    />

    <p v-if="errorMessage" class="alert alert-danger" role="alert">
      {{ errorMessage }}
    </p>
    <p v-if="successMessage" class="alert alert-success" role="status">
      {{ successMessage }}
    </p>
    <p v-if="isLoading" class="text-secondary">Loading owner account...</p>

    <template v-else>
      <form
        class="card owner-account-card"
        @submit.prevent="saveBankDetails"
      >
        <header class="owner-account-card__header">
          <div class="owner-account-card__heading">
            <h2>Invoice bank details</h2>
            <p>These details appear on invoices when provided.</p>
          </div>
        </header>

        <div class="owner-account-card__body">
          <div class="owner-account-grid">
            <div class="owner-account-field">
              <label class="form-label" for="owner-bank-name">Bank name</label>
              <div class="owner-account-input-wrap">
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M3 9h18M5 9v9m4-9v9m6-9v9m4-9v9M3 21h18M12 3 2 8h20L12 3Z" />
                </svg>
                <input
                  id="owner-bank-name"
                  v-model="form.bankName"
                  class="form-control"
                  type="text"
                  maxlength="80"
                  placeholder="e.g. ABA Bank"
                >
              </div>
            </div>
            <div class="owner-account-field">
              <label class="form-label" for="owner-bank-currency">Account currency</label>
              <StyledSelect
                id="owner-bank-currency"
                v-model="form.bankCurrency"
                class="owner-account-currency"
                label="Account currency"
                :options="currencyOptions"
              >
                <template #selected="{ option }">
                  <span class="owner-account-currency__value">
                    <CurrencyFlag :currency="option?.value || 'USD'" />
                    <span>{{ option?.label }}</span>
                  </span>
                </template>
                <template #option="{ option }">
                  <span class="owner-account-currency__value">
                    <CurrencyFlag :currency="option.value" />
                    <span>{{ option.label }}</span>
                  </span>
                </template>
              </StyledSelect>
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
        </div>
      </form>

      <form
        class="card owner-account-card owner-exchange-rate-card"
        @submit.prevent="saveExchangeRate"
      >
        <header class="owner-account-card__header">
          <div class="owner-account-card__heading">
            <h2>Currency exchange rate</h2>
            <p>Set the rate used to convert invoice amounts between USD and KHR.</p>
          </div>
        </header>
        <div class="owner-account-card__body">
          <p
            v-if="exchangeRateErrorMessage"
            class="alert alert-danger owner-exchange-rate-message"
            role="alert"
          >
            {{ exchangeRateErrorMessage }}
          </p>
          <p
            v-if="exchangeRateSuccessMessage"
            class="alert alert-success owner-exchange-rate-message"
            role="status"
          >
            {{ exchangeRateSuccessMessage }}
          </p>
          <div class="owner-account-field">
            <label class="form-label" for="owner-exchange-rate">
              KHR per 1 USD
            </label>
            <input
              id="owner-exchange-rate"
              v-model="exchangeRateKhrPerUsd"
              class="form-control"
              type="number"
              min="0.0001"
              max="99999999.9999"
              step="0.0001"
              inputmode="decimal"
              placeholder="e.g. 4100"
              required
            >
            <p v-if="reverseExchangeRate" class="owner-exchange-rate-hint">
              1 USD = {{ Number(exchangeRateKhrPerUsd).toLocaleString('en-US') }} KHR
              · 1 KHR ≈ {{ reverseExchangeRate }} USD
            </p>
            <p v-else class="owner-exchange-rate-hint">
              Enter the KHR amount for one USD. The reverse rate is calculated automatically.
            </p>
          </div>
          <div class="owner-account-card__footer">
            <p>Used when filling invoice amounts. You can update it whenever needed.</p>
            <button
              class="btn btn-primary"
              type="submit"
              :disabled="isSavingExchangeRate"
            >
              {{ isSavingExchangeRate ? 'Saving...' : 'Save exchange rate' }}
            </button>
          </div>
        </div>
      </form>

      <section class="card owner-account-card owner-signature-card">
        <header class="owner-account-card__header">
          <div class="owner-account-card__heading">
            <h2>Invoice signature &amp; KHQR</h2>
          </div>
        </header>
        <div class="owner-account-card__body">
          <p
            v-if="signatureErrorMessage"
            class="alert alert-danger owner-signature-message"
            role="alert"
          >
            {{ signatureErrorMessage }}
          </p>
          <p
            v-if="signatureSuccessMessage"
            class="alert alert-success owner-signature-message"
            role="status"
          >
            {{ signatureSuccessMessage }}
          </p>
          <div class="owner-invoice-assets-grid">
            <div class="owner-account-field">
              <label class="form-label" for="owner-signature-file">
                Invoice signature
              </label>
              <input
                id="owner-signature-file"
                ref="signatureFileInput"
                class="visually-hidden"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                :disabled="isSavingSignature"
                @change="handleSignatureFileChange"
              >
              <label
                class="owner-upload-tile"
                for="owner-signature-file"
                @dragover.prevent
                @drop.prevent="handleImageDrop($event, 'signature')"
              >
                <img
                  v-if="signatureDataUrl"
                  :src="signatureDataUrl"
                  alt="Invoice signature preview"
                >
                <svg v-else viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="m14 6 4 4M4 20l4.2-.9L19 8.3a2.1 2.1 0 0 0-3-3L5.2 16.1 4 20Z" />
                  <path d="M12 21h8" />
                </svg>
                <strong>
                  {{ signatureDataUrl
                    ? 'Click to replace signature'
                    : 'Click to upload or drag & drop' }}
                </strong>
                <small>PNG, JPEG or WebP (max 48 KB)</small>
              </label>
            </div>
            <div class="owner-account-field">
              <label class="form-label" for="owner-payment-qr-file">
                Payment QR Code (KHQR / ABA PAY)
              </label>
              <input
                id="owner-payment-qr-file"
                ref="paymentQrFileInput"
                class="visually-hidden"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                :disabled="isSavingSignature"
                @change="handlePaymentQrFileChange"
              >
              <label
                class="owner-upload-tile"
                for="owner-payment-qr-file"
                @dragover.prevent
                @drop.prevent="handleImageDrop($event, 'paymentQr')"
              >
                <img
                  v-if="paymentQrDataUrl"
                  :src="paymentQrDataUrl"
                  alt="Payment QR code preview"
                >
                <svg v-else viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3z" />
                  <path d="M14 14h3v3h-3zM19 14v2m2 2v3h-4m-3 0v-2m7-5v2" />
                </svg>
                <strong>
                  {{ paymentQrDataUrl
                    ? 'Click to replace KHQR image'
                    : 'Click to upload KHQR image' }}
                </strong>
                <small>Shown on printed invoices (max 48 KB)</small>
              </label>
            </div>
          </div>
          <div class="owner-account-card__footer owner-signature-footer">
            <div class="owner-signature-actions">
              <button
                v-if="signatureDataUrl"
                class="btn btn-outline-secondary"
                type="button"
                :disabled="isSavingSignature"
                @click="clearInvoiceImage('signature')"
              >
                Clear signature
              </button>
              <button
                v-if="paymentQrDataUrl"
                class="btn btn-outline-secondary"
                type="button"
                :disabled="isSavingSignature"
                @click="clearInvoiceImage('paymentQr')"
              >
                Clear QR
              </button>
              <button
                class="btn btn-primary"
                type="button"
                :disabled="
                  isSavingSignature ||
                  (
                    signatureDataUrl === savedSignatureDataUrl &&
                    paymentQrDataUrl === savedPaymentQrDataUrl
                  )
                "
                @click="saveInvoiceImages"
              >
                {{ isSavingSignature ? 'Saving...' : 'Save signature & QR' }}
              </button>
            </div>
          </div>
        </div>
      </section>
    </template>
  </main>
</template>

<style scoped>
.owner-account-page {
  max-width: 760px;
}

.owner-account-card {
  gap: 0;
  padding: 0 !important;
  border: 1px solid #e5e8ef;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 3px 12px rgba(27, 38, 74, 0.035);
}

.owner-account-card__header {
  padding: 1rem 1.1rem;
  border-bottom: 1px solid #e8ebf0;
}

.owner-account-card__body {
  padding: 1.1rem;
}

.owner-signature-card {
  margin-top: 1rem;
}

.owner-exchange-rate-card {
  margin-top: 1rem;
}

.owner-exchange-rate-message {
  margin: 0 0 0.85rem;
  font-size: 0.8rem;
}

.owner-exchange-rate-hint {
  margin: 0.45rem 0 0;
  color: #778198;
  font-size: 0.72rem;
}

.owner-account-input-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.owner-account-input-wrap > svg {
  position: absolute;
  left: 0.7rem;
  width: 16px;
  height: 16px;
  color: #8992a3;
  pointer-events: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.6;
}

.owner-account-input-wrap .form-control {
  padding-left: 2.25rem;
}

.owner-signature-message {
  margin: 0 0 0.85rem;
  font-size: 0.8rem;
}

.owner-invoice-assets-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1rem;
}

.owner-account-card__footer.owner-signature-footer {
  justify-content: flex-end;
}

.owner-signature-actions {
  display: flex;
  width: 100%;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.5rem;
}

.owner-account-currency__value {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 0.75rem;
  color: #252e43;
  font-size: 0.95rem;
  font-weight: 500;
}

.owner-account-currency :deep(.styled-select__trigger) {
  min-height: 48px;
  padding: 0.65rem 0.8rem;
  border-color: #dce1e9;
  border-radius: 9px;
  font-size: 0.95rem;
}

.owner-account-currency :deep(.styled-select.is-open .styled-select__trigger),
.owner-account-currency :deep(.styled-select__trigger:focus-visible) {
  border-color: #7256df;
}

.owner-account-currency :deep(.styled-select__menu) {
  top: calc(100% + 8px);
  padding: 0.45rem;
  border-radius: 13px;
}

.owner-account-currency :deep(.styled-select__option) {
  min-height: 48px;
  padding: 0.6rem 0.7rem;
  border-radius: 9px;
  font-size: 0.95rem;
}

.owner-account-currency :deep(.styled-select__option.is-selected) {
  background: #f3f0ff;
}

.owner-upload-tile {
  display: flex;
  min-height: 120px;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 0.25rem;
  padding: 0.75rem;
  border: 1px dashed #d6dce7;
  border-radius: 9px;
  background: #f8f9fc;
  color: #252e43;
  cursor: pointer;
  text-align: center;
  transition: border-color 0.15s ease, background 0.15s ease;
}

.owner-upload-tile:hover {
  border-color: #9c91ed;
  background: #f5f4ff;
}

.owner-upload-tile svg {
  width: 24px;
  height: 24px;
  margin-bottom: 0.2rem;
  color: #6254c8;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.8;
}

.owner-upload-tile img {
  max-width: 100%;
  max-height: 65px;
  object-fit: contain;
}

.owner-upload-tile strong {
  font-size: 0.76rem;
  font-weight: 650;
}

.owner-upload-tile small {
  color: #778198;
  font-size: 0.65rem;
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

  .owner-invoice-assets-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .owner-account-card__footer {
    align-items: stretch;
    flex-direction: column;
  }
}
</style>
