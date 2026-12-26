import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTelegramInvoiceHtml } from
  '../src/services/telegram-invoice-pdf.js';

test('invoice PDF HTML escapes user-controlled fields and includes Khmer details', () => {
  const html = buildTelegramInvoiceHtml({
    invoiceNumber: 'INV-10',
    propertyName: '<script>run()</script>',
    propertyAddress: 'Street & 1',
    tenantName: 'សុខា',
    unitNumber: 'Room 1',
    rentAmount: 250000,
    waterAmount: 10000,
    electricityAmount: 15000,
    otherAmount: 0,
    totalAmount: 275000,
    currency: 'USD',
    status: 'pending',
    dueDate: '2026-12-20',
    billingPeriod: {
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31'
    },
    meterReadings: [{
      utilityType: 'water',
      previousReading: 120,
      currentReading: 125,
      usage: 5,
      amount: 200
    }],
    owner: {
      name: 'Owner',
      paymentQrDataUrl: 'data:image/png;base64,cXItZGF0YQ=='
    }
  });

  assert.match(html, /&lt;script&gt;run\(\)&lt;\/script&gt;/);
  assert.match(html, /Street &amp; 1/);
  assert.match(html, /RENTAL INVOICE · វិក្កយបត្រជួល/);
  assert.match(html, /ថ្លៃជួល/);
  assert.match(html, /\$2,500\.00/);
  assert.match(html, /Billing Period/);
  assert.match(html, /Previous: 120 · Current: 125/);
  assert.match(html, /data:image\/png;base64,cXItZGF0YQ==/);
  assert.doesNotMatch(html, /ស្ថានភាព៖/);
  assert.doesNotMatch(html, /<script>run\(\)<\/script>/);
});
