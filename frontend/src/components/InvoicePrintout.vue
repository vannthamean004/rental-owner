<script setup>
import { computed } from 'vue';

import { formatRoomLabel } from '../utils/room-label.js';

const props = defineProps({
  invoice: {
    type: Object,
    required: true
  },
  tenant: {
    type: Object,
    default: null
  },
  property: {
    type: Object,
    default: null
  },
  unitNumber: {
    type: String,
    default: ''
  },
  unitId: {
    type: Number,
    default: 0
  },
  billingPeriod: {
    type: Object,
    default: null
  },
  owner: {
    type: Object,
    default: null
  },
  meterReadings: {
    type: Array,
    default: () => []
  },
  payment: {
    type: Object,
    default: null
  }
});

function formatAmount(amount, currency) {
  const value = Number(amount) || 0;
  if (currency === 'USD') {
    return `$${(value / 100).toFixed(2)}`;
  }
  if (currency === 'KHR') {
    return `${value.toLocaleString('en-US')} ៛`;
  }
  return value.toLocaleString('en-US');
}

function formatDate(value) {
  if (!value) return '—';
  const dateValue = String(value).slice(0, 10);
  const date = new Date(`${dateValue}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return dateValue;
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(date);
}

const readings = computed(() => {
  const dateOnly = (value) => String(value || '').slice(0, 10);
  const match = (type) => props.meterReadings.find((reading) =>
    reading.unitId === props.unitId &&
    reading.utilityType === type &&
    dateOnly(reading.periodStart) ===
      dateOnly(props.billingPeriod?.periodStart) &&
    dateOnly(reading.periodEnd) === dateOnly(props.billingPeriod?.periodEnd)
  );
  return {
    water: match('water'),
    electricity: match('electricity')
  };
});

const rows = computed(() => {
  const currency = props.invoice.currency;
  const electricity = readings.value.electricity;
  const water = readings.value.water;
  return [
    {
      description: 'Rental Fee',
      khmerDescription: 'ថ្លៃជួល',
      quantity: '1',
      unit: 'Month',
      unitPrice: formatAmount(props.invoice.rentAmount, currency),
      subtotal: formatAmount(props.invoice.rentAmount, currency)
    },
    {
      description: 'Electricity Fee',
      khmerDescription: 'ថ្លៃអគ្គិសនី',
      meterReading: {
        previous: electricity?.previousReading ?? '—',
        current: electricity?.currentReading ?? '—'
      },
      quantity: electricity?.usage ?? '',
      unit: 'KWh',
      unitPrice: electricity?.usage
        ? formatAmount(
            Number(electricity.amount) / Number(electricity.usage),
            currency
          )
        : '',
      subtotal: formatAmount(props.invoice.electricityAmount, currency)
    },
    {
      description: 'Water Fee',
      khmerDescription: 'ថ្លៃទឹក',
      meterReading: {
        previous: water?.previousReading ?? '—',
        current: water?.currentReading ?? '—'
      },
      quantity: water?.usage ?? '',
      unit: 'm³',
      unitPrice: water?.usage
        ? formatAmount(Number(water.amount) / Number(water.usage), currency)
        : '',
      subtotal: formatAmount(props.invoice.waterAmount, currency)
    },
    {
      description: 'Other Fee',
      khmerDescription: 'ថ្លៃផ្សេងៗ',
      quantity: '',
      unit: '',
      unitPrice: '',
      subtotal: formatAmount(props.invoice.otherAmount, currency)
    }
  ];
});

const invoiceDate = computed(() =>
  formatDate(props.invoice.createdAt || props.invoice.dueDate)
);
</script>

<template>
  <article class="invoice-printout">
    <header class="invoice-printout__header">
      <div>
        <h1>{{ property?.name || 'Rental Invoice' }}</h1>
        <p>{{ property?.address || '' }}</p>
        <p v-if="unitNumber">{{ formatRoomLabel(unitNumber) }}</p>
      </div>
      <dl class="invoice-printout__identity">
        <div>
          <dt>Invoice No. / លេខវិក្កយបត្រ៖</dt>
          <dd>{{ invoice.invoiceNumber }}</dd>
        </div>
        <div>
          <dt>Invoice To / ជូន៖</dt>
          <dd>{{ tenant?.fullName || 'Tenant' }}</dd>
        </div>
      </dl>
    </header>

    <section class="invoice-printout__summary">
      <div class="invoice-printout__summary-row">
        <span>Invoice Date / កាលបរិច្ឆេទ</span>
        <strong>{{ invoiceDate }}</strong>
      </div>
      <div class="invoice-printout__summary-row">
        <span>Billing Period / រយៈពេល</span>
        <strong>
          {{ billingPeriod
            ? `${formatDate(billingPeriod.periodStart)} - ${formatDate(billingPeriod.periodEnd)}`
            : '—' }}
        </strong>
      </div>
      <div class="invoice-printout__summary-row invoice-printout__summary-total">
        <span>Total Due / សរុបត្រូវបង់</span>
        <strong>{{ formatAmount(invoice.totalAmount, invoice.currency) }}</strong>
      </div>
    </section>

    <table class="invoice-printout__table">
      <thead>
        <tr>
          <th class="invoice-printout__number">Item<br>ល.រ.</th>
          <th>Description<br>បរិយាយ</th>
          <th class="invoice-printout__quantity">Quantity<br>បរិមាណ</th>
          <th class="invoice-printout__unit">Usage unit<br>ឯកតាប្រើប្រាស់</th>
          <th class="invoice-printout__price">Unit Price<br>តម្លៃឯកតា</th>
          <th class="invoice-printout__subtotal">Sub-Total<br>សរុបរង</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(row, index) in rows" :key="row.description">
          <td class="invoice-printout__number">{{ index + 1 }}</td>
          <td>
            <span>{{ row.khmerDescription }} · {{ row.description }}</span>
            <small
              v-if="row.meterReading"
              class="invoice-printout__reading"
            >
              Previous: {{ row.meterReading.previous }} ·
              Current: {{ row.meterReading.current }}
            </small>
          </td>
          <td class="invoice-printout__quantity">{{ row.quantity }}</td>
          <td class="invoice-printout__unit">{{ row.unit }}</td>
          <td class="invoice-printout__price">{{ row.unitPrice }}</td>
          <td class="invoice-printout__subtotal">{{ row.subtotal }}</td>
        </tr>
        <tr v-for="number in 2" :key="`blank-${number}`">
          <td class="invoice-printout__number">{{ rows.length + number }}</td>
          <td></td>
          <td class="invoice-printout__quantity"></td>
          <td class="invoice-printout__unit"></td>
          <td class="invoice-printout__price"></td>
          <td class="invoice-printout__subtotal"></td>
        </tr>
        <tr class="invoice-printout__total">
          <td colspan="5">TOTAL DUE / សរុបត្រូវបង់</td>
          <td>{{ formatAmount(invoice.totalAmount, invoice.currency) }}</td>
        </tr>
      </tbody>
    </table>

    <section class="invoice-printout__post-table">
      <div class="invoice-printout__post-table-left">
        <div class="invoice-printout__notes">
          <strong>Note / កំណត់សម្គាល់៖</strong>
          <span></span>
        </div>
        <div class="invoice-printout__signature">
          <span>Landlord / ម្ចាស់ផ្ទះ៖</span>
          <div class="invoice-printout__signature-line">
            <img
              v-if="owner?.signatureDataUrl"
              :src="owner.signatureDataUrl"
              alt="Landlord signature"
            >
            <i></i>
          </div>
        </div>
        <div
          v-if="owner?.bankName || owner?.bankAccountName || owner?.bankAccountNumber"
          class="invoice-printout__bank-details"
        >
          <strong>BANK DETAILS / ព័ត៌មានធនាគារ</strong>
          <span v-if="owner?.bankName">Bank: {{ owner.bankName }}</span>
          <span v-if="owner?.bankAccountName">
            Account name: {{ owner.bankAccountName }}
          </span>
          <span v-if="owner?.bankAccountNumber">
            Account number: {{ owner.bankAccountNumber }}
          </span>
          <span v-if="owner?.bankCurrency">
            Currency: {{ owner.bankCurrency }}
          </span>
        </div>
      </div>
      <aside
        v-if="payment?.qrImage || owner?.paymentQrDataUrl"
        class="invoice-printout__qr"
      >
        <strong>សូមស្កេន QR ដើម្បីបង់ប្រាក់</strong>
        <span>Scan to pay</span>
        <img
          :src="payment?.qrImage || owner.paymentQrDataUrl"
          alt="Payment QR code"
        >
        <small>
          {{ formatAmount(
            payment?.amount ?? invoice.totalAmount,
            payment?.currency ?? invoice.currency
          ) }}
        </small>
      </aside>
    </section>

    <footer class="invoice-printout__footer">
      <div class="invoice-printout__contact">
        <strong>{{ property?.name || 'Rental Owner' }}</strong>
        <span>{{ property?.address || '' }}</span>
        <span v-if="owner?.phone">Tel: {{ owner.phone }}</span>
        <span v-if="owner?.email">Email: {{ owner.email }}</span>
      </div>
      <span class="invoice-printout__due">
        Payment due: {{ formatDate(invoice.dueDate) }}
      </span>
    </footer>
  </article>
</template>

<style scoped>
.invoice-printout {
  display: none;
}

@media print {
  @page {
    size: A4 portrait;
    margin: 14mm;
  }

  :global(body *) {
    visibility: hidden !important;
  }

  :global(body) {
    margin: 0;
    background: white !important;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  .invoice-printout,
  .invoice-printout * {
    visibility: visible !important;
  }

  .invoice-printout {
    position: absolute;
    inset: 0;
    display: block;
    width: 100%;
    box-sizing: border-box;
    color: #161616;
    font-family: Arial, "Noto Sans Khmer", sans-serif;
    font-size: 10pt;
    line-height: 1.35;
  }

  .invoice-printout__header {
    display: flex;
    min-height: 112px;
    align-items: flex-start;
    justify-content: space-between;
    gap: 28px;
    margin-bottom: 12px;
    break-inside: avoid;
  }

  .invoice-printout__header h1 {
    margin: 20px 0 4px;
    color: #278457;
    font-size: 19pt;
    font-weight: 700;
    letter-spacing: 0.02em;
    text-transform: uppercase;
  }

  .invoice-printout__header p {
    margin: 3px 0;
    font-size: 9pt;
  }

  .invoice-printout__identity {
    width: 44%;
    margin: 0;
  }

  .invoice-printout__identity div {
    display: grid;
    grid-template-columns: 31% minmax(0, 1fr);
    min-height: 52px;
    margin-bottom: 8px;
  }

  .invoice-printout__identity dt,
  .invoice-printout__identity dd {
    margin: 0;
    padding: 10px;
    font-size: 9pt;
  }

  .invoice-printout__identity dd {
    display: flex;
    min-width: 0;
    align-items: center;
    background: #dce8ca;
    font-weight: 700;
    overflow-wrap: anywhere;
  }

  .invoice-printout__identity div:last-child dd {
    background: #f5d2b3;
  }

  .invoice-printout__summary {
    display: flex;
    width: 51%;
    flex-direction: column;
    margin-bottom: 22px;
    break-inside: avoid;
  }

  .invoice-printout__summary-row {
    display: flex;
    min-height: 35px;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    padding: 6px 9px;
    border: 1px solid #222;
    border-bottom: 0;
    font-size: 9pt;
  }

  .invoice-printout__summary-row:last-child {
    border-bottom: 1px solid #222;
  }

  .invoice-printout__summary-row strong {
    white-space: nowrap;
  }

  .invoice-printout__summary-total strong {
    min-width: 90px;
    padding: 4px 8px;
    background: #e5e5e5;
    text-align: right;
  }

  .invoice-printout__table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    break-inside: avoid;
  }

  .invoice-printout__table th,
  .invoice-printout__table td {
    box-sizing: border-box;
    height: 42px;
    padding: 7px;
    border: 1px solid #222;
    vertical-align: middle;
  }

  .invoice-printout__table th {
    height: 50px;
    background: #f5f6f4;
    text-align: center;
  }

  .invoice-printout__number {
    width: 7%;
    text-align: center;
  }

  .invoice-printout__table th:nth-child(2) {
    width: 40%;
  }

  .invoice-printout__quantity {
    width: 10%;
    text-align: center;
  }

  .invoice-printout__unit {
    width: 10%;
    text-align: center;
  }

  .invoice-printout__price {
    width: 16%;
    text-align: center;
  }

  .invoice-printout__subtotal {
    width: 17%;
    text-align: right;
  }

  .invoice-printout__reading {
    display: block;
    margin-top: 1px;
    font-size: 8pt;
    line-height: 1.15;
  }

  .invoice-printout__total td {
    height: 42px;
    background: #e5e5e5;
    font-size: 11pt;
    font-weight: 700;
    text-align: right;
  }

  .invoice-printout__post-table {
    display: grid;
    min-height: 180px;
    grid-template-columns: minmax(0, 1fr) 130px;
    gap: 12px;
    padding-top: 10px;
    break-inside: avoid;
  }

  .invoice-printout__post-table-left {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }

  .invoice-printout__notes {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    min-height: 30px;
    padding-top: 4px;
    font-size: 9pt;
  }

  .invoice-printout__notes strong {
    text-decoration: underline;
  }

  .invoice-printout__notes span {
    flex: 1;
    border-bottom: 1px dotted #555;
  }

  .invoice-printout__qr {
    display: flex;
    width: 125px;
    align-items: center;
    flex-direction: column;
    gap: 4px;
    font-size: 8pt;
    text-align: center;
  }

  .invoice-printout__qr img {
    display: block;
    width: 100px;
    height: 100px;
    object-fit: contain;
  }

  .invoice-printout__qr small {
    font-size: 9pt;
    font-weight: 700;
  }

  .invoice-printout__footer {
    position: relative;
    display: flex;
    min-height: 70px;
    align-items: flex-start;
    justify-content: flex-start;
    gap: 18px;
    padding-top: 8px;
    border-top: 1px solid #777;
    font-size: 8pt;
    break-inside: avoid;
  }

  .invoice-printout__signature {
    display: flex;
    align-items: flex-end;
    gap: 8px;
    padding-bottom: 5px;
  }

  .invoice-printout__signature-line {
    position: relative;
    width: 120px;
    height: 38px;
  }

  .invoice-printout__signature-line img {
    position: absolute;
    bottom: 1px;
    left: 6px;
    max-width: calc(100% - 12px);
    max-height: 36px;
    object-fit: contain;
    object-position: bottom left;
  }

  .invoice-printout__signature-line i {
    position: absolute;
    right: 0;
    bottom: 0;
    left: 0;
    border-bottom: 1px solid #222;
  }

  .invoice-printout__bank-details {
    display: flex;
    width: max-content;
    max-width: 280px;
    flex-direction: column;
    gap: 3px;
    padding: 9px 11px;
    border: 1px solid #cfd4d8;
    background: #f8f9fa;
    font-size: 8pt;
    line-height: 1.35;
  }

  .invoice-printout__bank-details strong {
    margin-bottom: 2px;
    font-size: 8.5pt;
  }

  .invoice-printout__contact {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 4px 0;
  }

  .invoice-printout__contact strong {
    color: #278457;
  }

  .invoice-printout__due {
    position: absolute;
    right: 0;
    bottom: 4px;
  }
}
</style>
