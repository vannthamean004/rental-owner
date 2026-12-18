<script setup>
import { computed } from 'vue';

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
      description: electricity
        ? `Electricity Fee (${electricity.previousReading} - ${electricity.currentReading})`
        : 'Electricity Fee',
      khmerDescription: 'ថ្លៃអគ្គិសនី',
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
      description: water
        ? `Water Fee (${water.previousReading} - ${water.currentReading})`
        : 'Water Fee',
      khmerDescription: 'ថ្លៃទឹក',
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
        <p v-if="unitNumber">Unit {{ unitNumber }}</p>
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
      <div>
        <span>Invoice Date / កាលបរិច្ឆេទ</span>
        <strong>{{ invoiceDate }}</strong>
      </div>
      <div>
        <span>Billing Period / រយៈពេល</span>
        <strong>
          {{ billingPeriod
            ? `${formatDate(billingPeriod.periodStart)} - ${formatDate(billingPeriod.periodEnd)}`
            : '—' }}
        </strong>
      </div>
      <div>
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
          <th class="invoice-printout__unit">Unit<br>ឯកតា</th>
          <th class="invoice-printout__price">Unit Price<br>តម្លៃឯកតា</th>
          <th class="invoice-printout__subtotal">Sub-Total<br>សរុបរង</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(row, index) in rows" :key="row.description">
          <td class="invoice-printout__number">{{ index + 1 }}</td>
          <td>{{ row.khmerDescription }} · {{ row.description }}</td>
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

    <div class="invoice-printout__notes">
      <strong>Note / កំណត់សម្គាល់៖</strong>
      <span></span>
    </div>

    <footer class="invoice-printout__footer">
      <div class="invoice-printout__signature">
        <span>Landlord / ម្ចាស់ផ្ទះ៖</span>
        <i></i>
      </div>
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
    color: #161616;
    font-family: Arial, sans-serif;
    font-size: 11pt;
  }

  .invoice-printout__header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 20px;
    margin-bottom: 18px;
  }

  .invoice-printout__header h1 {
    margin: 15px 0 2px;
    color: #278457;
    font-size: 20pt;
    font-weight: 700;
    text-transform: uppercase;
  }

  .invoice-printout__header p {
    margin: 2px 0;
    font-size: 9pt;
  }

  .invoice-printout__identity {
    width: 45%;
    margin: 0;
  }

  .invoice-printout__identity div {
    display: grid;
    grid-template-columns: 90px 1fr;
    margin-bottom: 8px;
  }

  .invoice-printout__identity dt,
  .invoice-printout__identity dd {
    margin: 0;
    padding: 8px;
  }

  .invoice-printout__identity dd {
    background: #dce8ca;
    font-weight: 700;
  }

  .invoice-printout__identity div:last-child dd {
    background: #f5d2b3;
  }

  .invoice-printout__summary {
    display: grid;
    grid-template-columns: 1fr 1.2fr 0.8fr;
    width: 48%;
    margin-bottom: 20px;
    border: 1px solid #222;
  }

  .invoice-printout__summary div {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    padding: 7px;
    border-right: 1px solid #222;
    font-size: 9pt;
  }

  .invoice-printout__summary div:last-child {
    border-right: 0;
  }

  .invoice-printout__summary strong {
    white-space: nowrap;
  }

  .invoice-printout__table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
  }

  .invoice-printout__table th,
  .invoice-printout__table td {
    height: 36px;
    padding: 6px;
    border: 1px solid #222;
    vertical-align: middle;
  }

  .invoice-printout__table th {
    height: 44px;
    text-align: center;
  }

  .invoice-printout__number {
    width: 7%;
    text-align: center;
  }

  .invoice-printout__quantity {
    width: 11%;
    text-align: center;
  }

  .invoice-printout__unit {
    width: 10%;
    text-align: center;
  }

  .invoice-printout__price {
    width: 15%;
    text-align: center;
  }

  .invoice-printout__subtotal {
    width: 17%;
    text-align: right;
  }

  .invoice-printout__total td {
    height: 38px;
    background: #e5e5e5;
    font-size: 12pt;
    font-weight: 700;
    text-align: right;
  }

  .invoice-printout__notes {
    display: flex;
    align-items: flex-end;
    gap: 8px;
    min-height: 55px;
    font-size: 9pt;
  }

  .invoice-printout__notes strong {
    text-decoration: underline;
  }

  .invoice-printout__notes span {
    flex: 1;
    border-bottom: 1px dotted #555;
  }

  .invoice-printout__footer {
    position: relative;
    display: grid;
    grid-template-columns: 1fr 1.2fr;
    gap: 18px;
    min-height: 105px;
    padding-top: 15px;
    border-top: 1px solid #777;
    font-size: 8pt;
  }

  .invoice-printout__signature {
    display: flex;
    align-items: flex-end;
    gap: 8px;
    padding-bottom: 30px;
  }

  .invoice-printout__signature i {
    width: 130px;
    border-bottom: 1px solid #222;
  }

  .invoice-printout__contact {
    display: flex;
    flex-direction: column;
    gap: 3px;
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
