# M4 Smoke Test

## Validation result

| Check | Result |
|---|---|
| Full workspace test suite | Passed |
| Lint | Passed |
| Workspace build | Passed |
| Dependency audit | Passed |
| M4 migrations | Passed |
| Billing period CRUD | Passed |
| Billing period overlap validation | Passed |
| Meter reading calculation | Passed |
| Invoice server total calculation | Passed |
| Invoice CRUD/view ownership | Passed |
| Telegram `/bills` authorization | Passed |
| M4 cross-owner isolation | Passed |

## Billing period smoke checklist

1. Open `/billing-periods`.
2. Select an owned lease.
3. Create a billing period with valid start, end and due dates.
4. Verify the period appears in the table.
5. Create an overlapping period for the same lease.
6. Verify `BILLING_PERIOD_OVERLAP`.
7. Attempt to use another owner's lease.
8. Verify `FORBIDDEN`.

## Meter reading smoke checklist

1. Open `/meter-readings`.
2. Select an owned unit.
3. Choose water or electricity.
4. Enter previous and current readings.
5. Enter a flat rate in integer cents.
6. Verify usage and amount preview.
7. Create the meter reading.
8. Enter current reading lower than previous reading.
9. Verify `INVALID_METER_READING`.
10. Attempt to use another owner's unit.
11. Verify `FORBIDDEN`.

## Invoice smoke checklist

1. Open `/invoices`.
2. Select an owned lease and billing period.
3. Enter invoice number, due date and integer-cent amounts.
4. Verify the preview total equals rent + water + electricity + other.
5. Create the invoice.
6. Verify the server returns the recalculated total.
7. Reuse an invoice number or billing period.
8. Verify `INVOICE_EXISTS`.
9. Attempt to view or create an invoice for another owner.
10. Verify `NOT_FOUND` or `FORBIDDEN`.

## Telegram `/bills` smoke checklist

1. Link a tenant Telegram account.
2. Send `/bills` for that Telegram user.
3. Verify only the linked tenant invoices are returned.
4. Verify rent, water, electricity, other and total amounts.
5. Send `/bills` for an unlinked Telegram user.
6. Verify `UNLINKED_TELEGRAM_ACCOUNT`.
7. Verify no invoice from another tenant appears.

## Ownership isolation smoke checklist

1. Create billing data for Owner A and Owner B.
2. Login as Owner A.
3. Verify billing period, meter and invoice lists contain only Owner A records.
4. Attempt view or update for Owner B billing records.
5. Verify `NOT_FOUND`.
6. Attempt create using Owner B lease/unit/period.
7. Verify `FORBIDDEN`.

## Runtime commands

```text
npm test
npm run lint
npm run build
npm audit
```

No real billing credentials or secrets are required for this smoke test.
