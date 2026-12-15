# M7 Smoke Test

## Validation result

| Check | Result |
|---|---|
| M7 notifications migration | Passed |
| Owner dashboard aggregation | Passed |
| Income date-range report | Passed |
| Reminder generation | Passed |
| Owner dashboard/report isolation | Passed |
| Frontend reports UI | Passed |

## Dashboard smoke checklist

1. Open `/reports`.
2. Verify occupied, vacant and inactive unit counts.
3. Verify paid, pending and overdue invoice counts.
4. Verify open, assigned and in-progress maintenance counts.
5. Login as a different owner.
6. Verify dashboard values belong only to that owner.

## Income report smoke checklist

1. Enter a valid start and end date.
2. Generate the income report.
3. Verify income is returned as integer cents.
4. Verify payment count is returned.
5. Enter reversed or missing dates.
6. Verify `VALIDATION_ERROR`.

## Reminder smoke checklist

1. Call `POST /api/notifications/generate` as an owner.
2. Verify lease expiry reminders for active leases due within seven days.
3. Verify payment due reminders for unpaid invoices due within seven days.
4. Verify maintenance status reminders for active maintenance requests.
5. Open `GET /api/notifications`.
6. Verify notifications belong only to the owner.

## Runtime commands

```text
npm test
npm run lint
npm run build
npm audit
```
