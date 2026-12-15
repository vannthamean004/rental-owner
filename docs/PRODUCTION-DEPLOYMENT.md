# Production Deployment and Runbook

## Secrets

Configure secrets only in Render/Vercel environment settings:

- `SESSION_SECRET`: random high-entropy value.
- `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`.
- `FRONTEND_ORIGIN`: exact Vercel frontend origin.
- `TELEGRAM_WEBHOOK_SECRET`.
- `TELEGRAM_BOT_TOKEN`.
- `ABA_PAYWAY_MERCHANT_ID`, `ABA_PAYWAY_API_KEY`, `ABA_PAYWAY_CALLBACK_URL`, `ABA_PAYWAY_RETURN_URL`.

Never commit real secrets or provider private keys.

## Database migrations

1. Take a database backup.
2. Run migrations with:

```text
npm run migrate --workspace database
```

3. Run migration verification:

```text
npm run migrate:check --workspace database
```

4. Use the migration runner repeatedly safely; it skips applied versions.

## Render backend

1. Deploy `render.yaml`.
2. Set all `sync: false` environment variables.
3. Verify `GET /api/health`.
4. Verify `GET /api/health/database`.
5. When `TELEGRAM_BOT_TOKEN` and `TELEGRAM_WEBHOOK_SECRET` are set, the backend registers its HTTPS Telegram webhook at startup.
6. Configure ABA PayWay callbacks to the deployed HTTPS backend.

## Vercel frontend

1. Deploy `vercel.json`.
2. Set `VITE_API_BASE_URL` to the Render backend HTTPS origin.
3. Set backend `FRONTEND_ORIGIN` to the Vercel frontend origin.
4. Verify login, session cookie and CSRF flow in the browser.

## Rollback

1. Roll back the frontend/backend deployment to the previous release.
2. Do not roll back migrations unless the migration is explicitly reversible.
3. Restore a database backup only if data corruption or a destructive migration requires it.
4. Verify `/api/health`, login, dashboard and webhook routes after rollback.
