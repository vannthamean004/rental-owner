import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import sparticuzChromium from '@sparticuz/chromium';
import { chromium } from 'playwright-core';
import { formatTelegramDate, formatTelegramStatus } from
  './telegram-format.js';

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

export function buildTelegramInvoiceHtml(invoice) {
  const lineItems = [
    ['ថ្លៃជួល', invoice.rentAmount],
    ['ទឹក', invoice.waterAmount],
    ['ភ្លើង', invoice.electricityAmount],
    ['ផ្សេងៗ', invoice.otherAmount]
  ];
  const status = formatTelegramStatus(invoice.status);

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
      color: #172437;
      font-family: "Noto Sans Khmer", sans-serif;
      font-size: 13px;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .invoice {
      border: 1px solid #d8e0e9;
      border-radius: 14px;
      padding: 30px;
    }
    .top {
      border-bottom: 2px solid #1769aa;
      padding-bottom: 18px;
      margin-bottom: 22px;
    }
    .eyebrow {
      color: #1769aa;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 1px;
    }
    h1 { font-size: 24px; margin: 8px 0; }
    .muted { color: #637287; }
    .meta, .row, .total {
      display: flex;
      justify-content: space-between;
      gap: 16px;
    }
    .meta { margin-top: 16px; }
    .meta > div { min-width: 0; }
    .meta strong { display: block; margin-top: 4px; }
    .items { margin-top: 24px; }
    .row {
      border-bottom: 1px solid #e8edf2;
      padding: 12px 0;
    }
    .total {
      background: #eef6ff;
      border-radius: 10px;
      margin-top: 16px;
      padding: 16px;
      font-size: 15px;
      font-weight: 700;
    }
    .status { margin-top: 20px; text-align: right; }
  </style>
</head>
<body>
  <main class="invoice">
    <header class="top">
      <div class="eyebrow">RENTAL INVOICE · វិក្កយបត្រជួល</div>
      <h1>${escapeHtml(invoice.propertyName || 'វិក្កយបត្រ')}</h1>
      ${invoice.propertyAddress
        ? `<div class="muted">${escapeHtml(invoice.propertyAddress)}</div>`
        : ''}
      <div class="meta">
        <div>
          <span class="muted">លេខវិក្កយបត្រ</span>
          <strong>${escapeHtml(invoice.invoiceNumber)}</strong>
        </div>
        <div>
          <span class="muted">បន្ទប់</span>
          <strong>${escapeHtml(invoice.unitNumber || '—')}</strong>
        </div>
      </div>
      <div class="meta">
        <div>
          <span class="muted">អ្នកជួល</span>
          <strong>${escapeHtml(invoice.tenantName || 'អ្នកជួល')}</strong>
        </div>
        <div>
          <span class="muted">កាលកំណត់</span>
          <strong>${escapeHtml(formatTelegramDate(invoice.dueDate))}</strong>
        </div>
      </div>
    </header>
    <section class="items">
      ${lineItems.map(([label, amount]) => `
        <div class="row">
          <span>${label}</span>
          <strong>${escapeHtml(formatAmount(amount, invoice.currency))}</strong>
        </div>`).join('')}
      <div class="total">
        <span>ចំនួនសរុប</span>
        <span>${escapeHtml(formatAmount(invoice.totalAmount, invoice.currency))}</span>
      </div>
      <div class="status muted">ស្ថានភាព៖ ${escapeHtml(status)}</div>
    </section>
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
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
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
