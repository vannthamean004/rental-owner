# M6 Smoke Test

## Validation result

| Check | Result |
|---|---|
| M6 migrations | Passed |
| Maintenance status transitions | Passed |
| Tenant Telegram maintenance creation | Passed |
| Tenant maintenance status query | Passed |
| Owner maintenance list/detail/update | Passed |
| Owner cross-owner isolation | Passed |
| Frontend maintenance UI | Passed |

## Tenant smoke checklist

1. Link a tenant Telegram account.
2. Send `/maintenance Kitchen tap is leaking`.
3. Verify a maintenance request is created with `open` status.
4. Send `/maintenance_status`.
5. Verify only linked-tenant maintenance requests appear.
6. Send `/maintenance_status` from an unlinked account.
7. Verify `UNLINKED_TELEGRAM_ACCOUNT`.

## Owner smoke checklist

1. Open `/maintenance`.
2. Verify only owned-tenant requests are listed.
3. Update a request to `assigned`, `in_progress`, `resolved`, or `cancelled`.
4. Enter resolution text and integer-cent expense.
5. Verify invalid transitions are rejected.
6. Attempt to view or update another owner's request.
7. Verify `NOT_FOUND`.

## Runtime commands

```text
npm test
npm run lint
npm run build
npm audit
```
