# Production Deployment and Runbook

## Secrets

Configure secrets only in Render/Vercel environment settings:

- `SESSION_SECRET`: random high-entropy value.
- `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`.
- `FRONTEND_ORIGIN`: exact Vercel frontend origin.
- `TELEGRAM_WEBHOOK_SECRET`.
- `TELEGRAM_BOT_TOKEN`.
- `ABA_PAYWAY_MERCHANT_ID`, `ABA_PAYWAY_API_KEY`, `ABA_PAYWAY_API_URL`, `ABA_PAYWAY_CALLBACK_URL`.
- `ABA_PAYWAY_DEMO_MODE`: set to `true` only for demonstrations. When enabled,
  the Telegram Mini App shows an explicit Demo confirmation button that marks
  a pending invoice payment paid locally. It does not contact PayWay or move
  real money. Set it to `false` before production use.

Never commit real secrets or provider private keys.

## ABA PayWay QR payments

Start with Sandbox credentials and keep `ABA_PAYWAY_API_URL` set to
`https://checkout-sandbox.payway.com.kh`. The ABA-provided Public Key is the
HMAC-SHA512 signing key; configure it as `ABA_PAYWAY_API_KEY` on the backend
only. Never put it in a frontend environment variable.

Set `ABA_PAYWAY_CALLBACK_URL` to
`https://<backend-host>/api/payments/aba-payway/webhook`. If it is unset on
Render, the backend derives this URL from Render's `RENDER_EXTERNAL_URL`.
The callback is only a notification: the backend validates PayWay's
`X-PayWay-Hmac-Sha512` callback signature and checks the transaction with
PayWay before changing payment or invoice status. Confirm the callback domain
is whitelisted with ABA PayWay.

ABA QR transactions use the maximum supported lifetime of 120 days. Once
PayWay confirms payment, the invoice becomes paid and its QR is no longer
available for another payment; the tenant invoice screen shows this status.

Invoices created before currency support are intentionally left without a
currency. Assign USD or KHR from Payments before creating a QR; USD invoice
amounts are stored in cents, while KHR amounts are whole riel.

## Database migrations

1. Take a database backup.
2. Run migrations before deploying code that reads new schema:

```text
npm run migrate --workspace database
```

3. Run migration verification:

```text
npm run migrate:check --workspace database
```

4. Use the migration runner repeatedly safely; it skips applied versions.
5. Migration `019_open_ended_leases` allows `leases.end_date` to be empty. An empty end date means the tenancy continues until the owner terminates it.
6. Migration `021_chat_messages` creates the shared tenant/owner chat history. Apply it before deploying the chat-enabled backend; it is additive and does not change existing tenant or Telegram data.
7. Migration `022_owner_bank_details` adds optional owner bank fields used on printed invoices. Apply it before deploying the owner-account and invoice changes.
8. Migration `023_owner_signature` adds private owner signature storage for invoices. Apply it before deploying the owner-account and invoice changes.
9. Migration `026_telegram_notification_delivery` adds Telegram notification deduplication and delivery tracking. Apply it before deploying automated Telegram notifications.

## Render backend

1. Set the Sandbox credentials and callback URL in Render.
2. Deploy `render.yaml`.
3. Set all `sync: false` environment variables, including `ABA_PAYWAY_API_URL`.
4. Verify `GET /api/health`.
5. Verify `GET /api/health/database`.
6. When `TELEGRAM_BOT_TOKEN` and `TELEGRAM_WEBHOOK_SECRET` are set, the backend registers its HTTPS Telegram webhook at startup.
7. Test QR creation and payment using Sandbox before switching to production credentials and the production API URL.

## Vercel frontend

1. Deploy `frontend/vercel.json`, which proxies `/api/*` to the Render backend before the SPA rewrite.
2. Leave `VITE_API_BASE_URL` unset in Vercel so browser requests use the same-origin proxy and session cookies remain first-party.
3. Set backend `FRONTEND_ORIGIN` to the Vercel frontend origin.
4. Verify login, session cookie and CSRF flow in desktop and mobile browsers.

## Telegram tenant Mini App

1. The Telegram bot opens the Mini App at `/telegram` on the first HTTPS origin in backend `FRONTEND_ORIGIN`.
2. Send `/start` to the bot and open the Mini App from the inline `web_app` button under the bot's message; Telegram supplies the signed launch data used for tenant authentication.
3. `/setdomain` configures the Telegram Login Widget; it is not required for this Mini App.
4. Link the Telegram account to the tenant before loading lease, invoice, payment, or maintenance data.
5. Tenants can message the owner from the Mini App's Messages tab or directly in the bot chat. The owner replies from Messages in the web dashboard; replies are also delivered through Telegram.
6. With migration 026 applied and `TELEGRAM_BOT_TOKEN` configured, invoice creation, confirmed payments, and maintenance status changes send Telegram messages to linked tenants. Due-date reminders are checked at startup and once per minute, for exactly three days before and on the due date.
7. The reminder scheduler runs inside the backend web process; it cannot run while that process is stopped or sleeping. Keep the service continuously available if reminders must be sent on schedule.

## Rollback

1. Roll back the frontend/backend deployment to the previous release.
2. Do not roll back migrations unless the migration is explicitly reversible.
3. Restore a database backup only if data corruption or a destructive migration requires it.
4. Verify `/api/health`, login, dashboard and webhook routes after rollback.
