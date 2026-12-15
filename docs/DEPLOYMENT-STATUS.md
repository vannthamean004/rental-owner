# Deployment Status

## Completed

- GitHub public repository:
  - https://github.com/vannthamean004/rental-owner
- Vercel frontend project:
  - https://frontend-vanntha-mean.vercel.app
- Vercel production deployment:
  - https://frontend-seven-wine-qatfsti70q.vercel.app
- Repository commit:
  - `03b2c87 feat: complete Smart House Rental M0-M8`

## Required before backend can run

- Render API credentials must be available to the deployment shell.
- Existing MySQL host, port, database name, user and password are required.
- MySQL TLS policy must be confirmed by the database provider.
- Backend environment variables must include:
  - `NODE_ENV=production`
  - `DB_HOST`
  - `DB_PORT`
  - `DB_USER`
  - `DB_PASSWORD`
  - `DB_NAME`
  - `FRONTEND_ORIGIN=https://frontend-vanntha-mean.vercel.app`
  - `SESSION_SECRET`
  - `TELEGRAM_WEBHOOK_SECRET`
  - `ABA_PAYWAY_MERCHANT_ID`
  - `ABA_PAYWAY_API_KEY`
  - `ABA_PAYWAY_CALLBACK_URL`
  - `ABA_PAYWAY_RETURN_URL`
- Vercel must set:
  - `VITE_API_BASE_URL=https://<render-backend-origin>`

## Remaining deployment actions

1. Create the Render web service from:
   https://github.com/vannthamean004/rental-owner
2. Configure the existing external MySQL database.
3. Run database migrations after the backend environment is configured.
4. Set the Render origin in Vercel.
5. Redeploy the frontend.
6. Configure Telegram and ABA PayWay callbacks.
7. Run `docs/M8-SMOKE-TEST.md`.

## Current blocker

- Aiven requires interactive account login and service credential access.
- Render GitHub authorization is pending/disabled on the shared authorization page.
- `RENDER_API_KEY` and database environment variables are absent from the local process.
- The live backend cannot be deployed or migrated until these credentials are available.
