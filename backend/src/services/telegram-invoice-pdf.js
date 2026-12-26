import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import sparticuzChromium from '@sparticuz/chromium';
import { chromium } from 'playwright-core';

const require = createRequire(import.meta.url);
const khmerFont = readFileSync(require.resolve(
  '@fontsource/noto-sans-khmer/files/noto-sans-khmer-khmer-400-normal.woff2'
)).toString('base64');
const localChromiumPaths = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
];

async function getChromiumExecutablePath() {
  if (process.env.CHROMIUM_EXECUTABLE_PATH) {
    return process.env.CHROMIUM_EXECUTABLE_PATH;
  }
  if (process.platform === 'win32') {
    const localBrowser = localChromiumPaths.find((path) => existsSync(path));
    if (localBrowser) {
      return localBrowser;
    }
  }
  return sparticuzChromium.executablePath();
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatAmount(amount, currency) {
  if (currency === 'USD') {
    return `$${(Number(amount) / 100).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    })}`;
  }
  if (currency === 'KHR') {
    return `${Number(amount).toLocaleString('en-US')} ៛`;
  }
  return 'រង់ចាំកំណត់រូបិយប័ណ្ណ';
}

function formatInvoiceDate(value) {
  if (!value) {
    return '—';
  }
  const dateOnly = value instanceof Date
    ? value.toISOString().slice(0, 10)
    : String(value).slice(0, 10);
  const date = new Date(`${dateOnly}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) {
    return escapeHtml(value);
  }
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(date);
}

function formatReading(value) {
  return value === null || value === undefined
    ? '—'
    : Number(value).toLocaleString('en-US', {
        maximumFractionDigits: 3
      });
}

function formatRoomLabel(value) {
  const roomNumber = String(value ?? '')
    .trim()
    .replace(/^(?:unit|room)(?:\s*(?:no\.?|number))?\s*/i, '')
    .trim();
  return roomNumber ? `Room ${roomNumber}` : 'Room —';
}

function safeImageDataUrl(value) {
  const dataUrl = String(value || '');
  return /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/]+={0,2}$/i
    .test(dataUrl)
    ? dataUrl
    : '';
}

export function buildTelegramInvoiceHtml(invoice) {
  const readings = invoice.meterReadings || [];
  const readingFor = (utilityType) =>
    readings.find((reading) => reading.utilityType === utilityType);
  const water = readingFor('water');
  const electricity = readingFor('electricity');
  const lineItems = [
    {
      label: 'Rental Fee · ថ្លៃជួល',
      quantity: '1',
      unit: 'Month',
      unitPrice: formatAmount(invoice.rentAmount, invoice.currency),
      subtotal: formatAmount(invoice.rentAmount, invoice.currency)
    },
    {
      label: 'Electricity Fee · ថ្លៃអគ្គិសនី',
      reading: electricity,
      quantity: electricity ? formatReading(electricity.usage) : '',
      unit: 'KWh',
      unitPrice: electricity?.usage
        ? formatAmount(
            Number(electricity.amount) / Number(electricity.usage),
            invoice.currency
          )
        : '',
      subtotal: formatAmount(invoice.electricityAmount, invoice.currency)
    },
    {
      label: 'Water Fee · ថ្លៃទឹក',
      reading: water,
      quantity: water ? formatReading(water.usage) : '',
      unit: 'm³',
      unitPrice: water?.usage
        ? formatAmount(
            Number(water.amount) / Number(water.usage),
            invoice.currency
          )
        : '',
      subtotal: formatAmount(invoice.waterAmount, invoice.currency)
    },
    {
      label: 'Other Fee · ថ្លៃផ្សេងៗ',
      quantity: '',
      unit: '',
      unitPrice: '',
      subtotal: formatAmount(invoice.otherAmount, invoice.currency)
    }
  ];
  const owner = invoice.owner || {};
  const qrImage = ['pending', 'overdue'].includes(invoice.status)
    ? safeImageDataUrl(
        invoice.activePaymentQr || owner.paymentQrDataUrl
      )
    : '';
  const signatureImage = safeImageDataUrl(owner.signatureDataUrl);
  const hasBankDetails = Boolean(
    owner.bankName ||
    owner.bankAccountName ||
    owner.bankAccountNumber
  );
  const bankDetails = hasBankDetails
    ? [
        owner.bankName && `Bank: ${escapeHtml(owner.bankName)}`,
        owner.bankAccountName &&
          `Account name: ${escapeHtml(owner.bankAccountName)}`,
        owner.bankAccountNumber &&
          `Account number: ${escapeHtml(owner.bankAccountNumber)}`,
        owner.bankCurrency && `Currency: ${escapeHtml(owner.bankCurrency)}`
      ].filter(Boolean)
    : [];

  return `<!doctype html>
<html lang="km">
<head>
  <meta charset="utf-8">
  <style>
    @font-face {
      font-family: "Noto Sans Khmer";
      src: url(data:font/woff2;base64,${khmerFont}) format("woff2");
      font-style: normal;
      font-weight: 100 900;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      color: #161616;
      font-family: "Noto Sans Khmer", sans-serif;
      font-size: 10px;
      line-height: 1.35;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .invoice { width: 100%; }
    .header {
      display: flex;
      min-height: 100px;
      align-items: flex-start;
      justify-content: space-between;
      gap: 24px;
      margin-bottom: 12px;
    }
    .property { width: 52%; }
    .eyebrow {
      color: #278457;
      font-size: 8px;
      font-weight: 700;
      letter-spacing: 0.6px;
    }
    h1 {
      margin: 4px 0;
      color: #278457;
      font-size: 19px;
      text-transform: uppercase;
    }
    .property p { margin: 3px 0; }
    .identity { width: 44%; }
    .identity-row {
      display: grid;
      grid-template-columns: 31% minmax(0, 1fr);
      min-height: 44px;
      margin-bottom: 6px;
    }
    .identity-row > * {
      display: flex;
      align-items: center;
      margin: 0;
      padding: 7px;
    }
    .identity-value {
      overflow-wrap: anywhere;
      background: #dce8ca;
      font-weight: 700;
    }
    .identity-row:last-child .identity-value { background: #f5d2b3; }
    .summary {
      display: flex;
      width: 51%;
      flex-direction: column;
      margin-bottom: 18px;
    }
    .summary-row {
      display: flex;
      min-height: 30px;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 5px 8px;
      border: 1px solid #222;
      border-bottom: 0;
    }
    .summary-row:last-child { border-bottom: 1px solid #222; }
    .summary-total strong {
      min-width: 76px;
      padding: 3px 6px;
      background: #e5e5e5;
      text-align: right;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      break-inside: avoid;
    }
    th, td {
      height: 38px;
      padding: 6px;
      border: 1px solid #222;
      vertical-align: middle;
    }
    th {
      height: 45px;
      background: #f5f6f4;
      text-align: center;
    }
    th:nth-child(1) { width: 7%; }
    th:nth-child(2) { width: 40%; }
    th:nth-child(3), th:nth-child(4) { width: 10%; }
    th:nth-child(5) { width: 16%; }
    th:nth-child(6) { width: 17%; }
    .center { text-align: center; }
    .right { text-align: right; }
    .reading {
      display: block;
      margin-top: 1px;
      font-size: 8px;
      line-height: 1.15;
    }
    .total td {
      height: 38px;
      background: #e5e5e5;
      font-size: 11px;
      font-weight: 700;
      text-align: right;
    }
    .post-table {
      display: grid;
      min-height: 150px;
      grid-template-columns: minmax(0, 1fr) 120px;
      gap: 12px;
      padding-top: 9px;
      break-inside: avoid;
    }
    .post-left {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .note, .signature {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      min-height: 25px;
    }
    .note span {
      flex: 1;
      border-bottom: 1px dotted #555;
    }
    .signature-line {
      position: relative;
      width: 150px;
      height: 24px;
      border-bottom: 1px solid #555;
    }
    .signature-line img {
      position: absolute;
      bottom: 1px;
      left: 4px;
      max-width: 140px;
      max-height: 34px;
    }
    .bank-details { display: grid; gap: 2px; font-size: 8px; }
    .qr {
      display: flex;
      align-items: center;
      flex-direction: column;
      gap: 3px;
      text-align: center;
    }
    .qr img { width: 74px; height: 92px; object-fit: contain; }
    .footer {
      display: flex;
      min-height: 60px;
      align-items: flex-end;
      justify-content: space-between;
      gap: 16px;
      border-top: 1px solid #777;
      padding-top: 7px;
      font-size: 8px;
    }
    .contact { display: grid; gap: 2px; }
    .due { white-space: nowrap; }
  </style>
</head>
<body>
  <main class="invoice">
    <header class="header">
      <div class="property">
        <div class="eyebrow">RENTAL INVOICE · វិក្កយបត្រជួល</div>
        <h1>${escapeHtml(invoice.propertyName || 'វិក្កយបត្រជួល')}</h1>
        <p>${escapeHtml(invoice.propertyAddress || '')}</p>
        <p>${escapeHtml(formatRoomLabel(invoice.unitNumber))}</p>
      </div>
      <dl class="identity">
        <div class="identity-row">
          <dt>Invoice No. / លេខវិក្កយបត្រ</dt>
          <dd class="identity-value">${escapeHtml(invoice.invoiceNumber)}</dd>
        </div>
        <div class="identity-row">
          <dt>Invoice To / ជូន</dt>
          <dd class="identity-value">${escapeHtml(invoice.tenantName || 'អ្នកជួល')}</dd>
        </div>
      </dl>
    </header>
    <section class="summary">
      <div class="summary-row">
        <span>Invoice Date / កាលបរិច្ឆេទ</span>
        <strong>${formatInvoiceDate(invoice.createdAt || invoice.dueDate)}</strong>
      </div>
      <div class="summary-row">
        <span>Billing Period / រយៈពេល</span>
        <strong>
          ${formatInvoiceDate(invoice.billingPeriod?.periodStart)} -
          ${formatInvoiceDate(invoice.billingPeriod?.periodEnd)}
        </strong>
      </div>
      <div class="summary-row summary-total">
        <span>Total Due / សរុបត្រូវបង់</span>
        <strong>${escapeHtml(formatAmount(invoice.totalAmount, invoice.currency))}</strong>
      </div>
    </section>
    <table>
      <thead>
        <tr>
          <th>Item<br>ល.រ.</th>
          <th>Description<br>បរិយាយ</th>
          <th>Quantity<br>បរិមាណ</th>
          <th>Unit<br>ឯកតា</th>
          <th>Unit Price<br>តម្លៃឯកតា</th>
          <th>Sub-Total<br>សរុបរង</th>
        </tr>
      </thead>
      <tbody>
        ${lineItems.map((item, index) => `
          <tr>
            <td class="center">${index + 1}</td>
            <td>
              ${item.label}
              ${item.reading
                ? `<small class="reading">Previous: ${formatReading(item.reading.previousReading)} · Current: ${formatReading(item.reading.currentReading)}</small>`
                : ''}
            </td>
            <td class="center">${escapeHtml(item.quantity)}</td>
            <td class="center">${escapeHtml(item.unit)}</td>
            <td class="center">${escapeHtml(item.unitPrice)}</td>
            <td class="right">${escapeHtml(item.subtotal)}</td>
          </tr>`).join('')}
        ${[5, 6].map((number) => `
          <tr>
            <td class="center">${number}</td>
            <td></td><td></td><td></td><td></td><td></td>
          </tr>`).join('')}
        <tr class="total">
          <td colspan="5">TOTAL DUE / សរុបត្រូវបង់</td>
          <td>${escapeHtml(formatAmount(invoice.totalAmount, invoice.currency))}</td>
        </tr>
      </tbody>
    </table>
    <section class="post-table">
      <div class="post-left">
        <div class="note"><strong>Note / កំណត់សម្គាល់៖</strong><span></span></div>
        <div class="signature">
          <span>Landlord / ម្ចាស់ផ្ទះ៖</span>
          <div class="signature-line">
            ${signatureImage
              ? `<img src="${escapeHtml(signatureImage)}" alt="">`
              : ''}
          </div>
        </div>
        ${bankDetails.length
          ? `<div class="bank-details"><strong>BANK DETAILS / ព័ត៌មានធនាគារ</strong>${bankDetails.map((detail) => `<span>${detail}</span>`).join('')}</div>`
          : ''}
      </div>
      ${qrImage
        ? `<aside class="qr">
            <strong>សូមស្កេន QR ដើម្បីបង់ប្រាក់</strong>
            <span>Scan to pay</span>
            <img src="${escapeHtml(qrImage)}" alt="Payment QR">
            <small>${escapeHtml(formatAmount(invoice.totalAmount, invoice.currency))}</small>
          </aside>`
        : ''}
    </section>
    <footer class="footer">
      <div class="contact">
        <strong>${escapeHtml(invoice.propertyName || owner.name || 'Rental Owner')}</strong>
        <span>${escapeHtml(invoice.propertyAddress || '')}</span>
        ${owner.phone ? `<span>Tel: ${escapeHtml(owner.phone)}</span>` : ''}
        ${owner.email ? `<span>Email: ${escapeHtml(owner.email)}</span>` : ''}
      </div>
      <span class="due">Payment due: ${formatInvoiceDate(invoice.dueDate)}</span>
    </footer>
  </main>
</body>
</html>`;
}

export async function renderTelegramInvoicePdf(invoice) {
  const browser = await chromium.launch({
    args: sparticuzChromium.args,
    executablePath: await getChromiumExecutablePath(),
    headless: true
  });

  try {
    const page = await browser.newPage();
    await page.setContent(buildTelegramInvoiceHtml(invoice), {
      waitUntil: 'networkidle'
    });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(
        Array.from(document.images, (image) => image.decode())
      );
    });
    const pdf = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '12mm', right: '12mm', bottom: '12mm', left: '12mm' }
    });
    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}
