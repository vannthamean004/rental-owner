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
- Aiven MySQL service:
  - `mysql-374c4ff9-rental-owner.d.aivencloud.com`
  - Database `defaultdb`
  - SSL `REQUIRED`
- Render Web Service:
  - https://rental-owner.onrender.com
- Live backend health:
  - https://rental-owner.onrender.com/api/health
- Live database health:
  - https://rental-owner.onrender.com/api/health/database
- Correct Vercel production alias:
  - https://frontend-seven-wine-qatfsti70q.vercel.app
- SPA routes:
  - `/register`
  - `/login`
  - `/dashboard`
- Database migrations:
  - All 17 migrations applied successfully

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
  - `ABA_PAYWAY_API_URL`
  - `ABA_PAYWAY_CALLBACK_URL`
- Vercel must set:
  - `VITE_API_BASE_URL=https://<render-backend-origin>`

## Remaining deployment actions
 
1. Configure Telegram webhook credentials and callback URL.
2. Configure ABA PayWay Sandbox credentials, API URL and callback URL.
3. Run the complete M8 smoke test.

## Current blocker
 
- Live backend, database, migrations, CORS, frontend SPA routing, and registration smoke are resolved.
- Telegram and ABA PayWay production credentials remain optional external integrations.
