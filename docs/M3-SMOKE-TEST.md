# M3 Smoke Test

## Validation result

| Check | Result |
|---|---|
| Full workspace test suite | Passed |
| Lint | Passed |
| Workspace build | Passed |
| Dependency audit | Passed |
| Telegram link migration | Passed |
| 15-minute code generation | Passed |
| Owner generate-link API | Passed |
| Telegram `/start` command | Passed |
| Telegram `/link` command | Passed |
| Telegram `/lease` command | Passed |
| Invalid/expired/reused code handling | Passed |
| Telegram linking isolation | Passed |

## Owner linking smoke checklist

1. Open `/tenants`.
2. Select an owned tenant.
3. Generate a Telegram link code.
4. Verify the code is 12 characters and expires in 15 minutes.
5. Copy the `/link <code>` command.
6. Verify the UI does not expose `linkCodeHash`.
7. Attempt to generate a code for another owner's tenant.
8. Verify `FORBIDDEN`.

## Telegram `/start` smoke checklist

1. Configure `TELEGRAM_WEBHOOK_SECRET`.
2. Send `/start` with the configured webhook secret.
3. Verify the Bot returns Telegram account-link instructions.
4. Send an update without the correct secret.
5. Verify `INVALID_TELEGRAM_WEBHOOK_SECRET`.

## Telegram `/link` smoke checklist

1. Send `/link <valid-code>` for a Telegram user.
2. Verify the code is consumed once.
3. Verify the Telegram user is linked to the correct tenant.
4. Reuse the same code for another Telegram user.
5. Verify `LINK_CODE_REUSED`.
6. Use an expired code.
7. Verify `LINK_CODE_EXPIRED`.
8. Use a malformed or unknown code.
9. Verify `INVALID_LINK_CODE`.
10. Try to link one Telegram user to a second tenant.
11. Verify `TELEGRAM_ACCOUNT_LINKED`.

## Telegram `/lease` smoke checklist

1. Send `/lease` using a Telegram user with a used link.
2. Verify the Bot returns the linked tenant's unit and active/draft lease.
3. Verify the response includes unit number, date range, rent, deposit and status.
4. Send `/lease` using an unlinked Telegram user.
5. Verify `UNLINKED_TELEGRAM_ACCOUNT`.
6. Send `/lease` for a user with no lease.
7. Verify `LEASE_NOT_FOUND`.
8. Verify no cross-tenant unit or lease data appears.

## Isolation smoke checklist

1. Create one tenant and lease for Owner A.
2. Create one tenant and lease for Owner B.
3. Generate link code A as Owner A.
4. Generate link code B as Owner B.
5. Attempt to use link code A for the wrong tenant mapping.
6. Verify the Telegram account links only to tenant A.
7. Use reused, expired and invalid codes.
8. Verify `/lease` for Telegram user A returns only Tenant A data.

## Runtime commands

```text
npm test
npm run lint
npm run build
npm audit
```

No real Telegram token, webhook secret or database credentials are required for this smoke test.
