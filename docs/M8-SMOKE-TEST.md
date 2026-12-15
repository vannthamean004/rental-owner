# M8 Smoke Test

## Validation result

| Check | Result |
|---|---|
| Security headers/request ID | Passed |
| Secure production cookies | Passed |
| Origin and CSRF policy | Passed |
| Migration entrypoint | Added |
| Render deployment config | Added |
| Vercel deployment config | Added |
| Dependency audit | Target: 0 vulnerabilities |
| Structured logging/shutdown | Added |

## Production smoke checklist

1. Deploy frontend and backend.
2. Configure exact frontend origin and HTTPS API URL.
3. Verify health and database health endpoints.
4. Register/login and verify Secure/HttpOnly cookies.
5. Verify mutating API requests include CSRF token.
6. Verify disallowed origins return `FORBIDDEN_ORIGIN`.
7. Configure Telegram webhook and ABA PayWay callback.
8. Send signed/unsigned webhook probes.
9. Verify one signed duplicate event does not double-update.
10. Verify structured error logs contain request IDs, no secrets.

## Rollback checklist

1. Record deployed frontend and backend revision.
2. Record migration version and database backup.
3. Revert frontend/backend releases.
4. Stop traffic if database rollback is required.
5. Restore backup and verify migration state.
6. Re-run health/login/dashboard/webhook smoke checks.

## Runtime commands

```text
npm test
npm run lint
npm run build
npm audit
npm run migrate:check --workspace database
```
