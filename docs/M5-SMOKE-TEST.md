# M5 Smoke Test

## Validation result

| Check | Result |
|---|---|
| Full workspace test suite | Passed |
| Frontend tests | 48 passed |
| Backend tests | 239 passed |
| Database tests | 6 passed |
| Lint | Passed |
| Workspace build | Passed |
| Dependency audit | 0 vulnerabilities |
| M5 migrations | Passed |
| Payment API owner isolation | Passed |
| ABA PayWay signed webhook | Passed |
| Duplicate webhook replay protection | Passed |
| Manual owner confirmation | Passed |
| Receipt generation | Passed |
| Telegram `/payments` authorization | Passed |
| M5 cross-owner/tenant isolation | Passed |

## Owner payment smoke checklist

1. Open `/payments` as an owner.
2. Select an unpaid invoice and confirm the amount equals the invoice total.
3. Create the ABA PayWay payment request.
4. Verify the payment appears with `pending` status.
5. Verify a duplicate active payment is rejected.
6. Verify another owner's invoice/payment cannot be viewed or created.

## Verified webhook smoke checklist

1. Configure `ABA_PAYWAY_API_KEY` and the webhook callback.
2. Send a signed webhook with `providerReference`, amount and `status: paid`.
3. Verify the payment becomes `processing`, then `paid`.
4. Verify the matching invoice becomes `paid`.
5. Send the same signed webhook again.
6. Verify replay returns success without double-updating.
7. Send an unsigned or invalid-signature webhook.
8. Verify `INVALID_PAYMENT_WEBHOOK_SIGNATURE` and no payment update.
9. Change payload contents under the same event key.
10. Verify `PAYMENT_WEBHOOK_PAYLOAD_MISMATCH`.

## Manual confirmation smoke checklist

1. Open `/payments` for the payment owner.
2. Select a non-paid payment.
3. Choose `Confirm manually`.
4. Enter non-empty evidence.
5. Verify payment status becomes `paid`.
6. Verify invoice status becomes `paid`.
7. Verify confirmer, confirmation time and evidence are stored.
8. Attempt manual confirmation by another owner.
9. Verify `NOT_FOUND`.

## Receipt smoke checklist

1. Pay or manually confirm an invoice.
2. Verify exactly one receipt is stored for the payment.
3. Verify receipt number and itemized rent, water, electricity, other and total values.
4. Verify the receipt total equals the paid payment amount.
5. Send `/payments` from the linked Telegram account.
6. Verify only linked-tenant payment status and receipt number are returned.
7. Send `/payments` from an unlinked Telegram account.
8. Verify `UNLINKED_TELEGRAM_ACCOUNT`.

## Ownership isolation smoke checklist

1. Create payments for Owner A and Owner B.
2. Login as Owner A.
3. Verify Owner A list contains only Owner A payments.
4. Attempt to view or confirm Owner B payment.
5. Verify `NOT_FOUND`.
6. Send a signed webhook for one payment twice.
7. Verify one paid transition and one replay.
8. Send an unsigned webhook.
9. Verify no state or invoice update.

## Runtime commands

```text
npm test
npm run lint
npm run build
npm audit
```

No real ABA PayWay credentials or live Telegram delivery are required for the automated smoke test.
