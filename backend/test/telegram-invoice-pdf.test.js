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
    dueDate: '2026-12-20'
  });

  assert.match(html, /&lt;script&gt;run\(\)&lt;\/script&gt;/);
  assert.match(html, /Street &amp; 1/);
  assert.match(html, /ថ្លៃជួល/);
  assert.match(html, /\$2,500\.00/);
  assert.doesNotMatch(html, /<script>run\(\)<\/script>/);
});
