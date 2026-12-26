# DESIGN — ប្រព័ន្ធគ្រប់គ្រងការជួលផ្ទះឆ្លាតវៃជាមួយ Telegram Bot

## 1. គោលបំណង

ឯកសារនេះបញ្ជាក់របៀបអភិវឌ្ឍ V1 ដោយផ្អែកលើ [PRD.md](./PRD.md)។

### 1.1 ការសម្រេចចិត្ត stack

- Frontend: Vue 3 + Bootstrap 5
- Backend: Node.js + Express.js
- Database: MySQL
- Telegram: Telegram Bot API + webhook
- Payment gateway: ABA PayWay
- Frontend deployment: Vercel
- Backend/webhook deployment: Render
- Database hosting: managed MySQL provider; ជ្រើសរើសមុន deploy

### 1.2 ការសម្រេចចិត្ត V1

- Payment: ABA PayWay និង manual confirmation fallback
- Utility billing: flat rate per unit
- Owner-configured KHR per USD exchange rate is used to convert invoice amounts in either direction; no default rate is assumed
- Telegram link code: ផុតកំណត់ក្នុង 15 នាទី និងប្រើបានម្ដងទៀតតែម្តង
- Bot: បង្ហាញវិធីទូទាត់ដែលម្ចាស់កំណត់

## 2. Architecture

```text
Owner Browser -> Vue SPA -> Express API -> MySQL
Telegram Tenant -> Telegram API -> Express webhook -> MySQL
ABA PayWay -> signed webhook -> Express -> MySQL
Express -> Telegram API -> tenant notifications
```

- Bot មិនភ្ជាប់ដោយផ្ទាល់ទៅ MySQL។
- Frontend មិនផ្ទុក Bot token, payment secret, ឬ database credential។
- Backend ផ្ទៀងផ្ទាត់ authorization សម្រាប់សំណើទាំងអស់។
- Payment webhook ផ្ទៀងផ្ទាត់ signature និង idempotency key។
- ការកែប្រែទិន្នន័យសំខាន់មាន audit trail។

## 3. Components

### 3.1 Frontend — Vue 3

- Authentication និង session handling
- Property, building និង unit management
- Tenant និង lease management
- Billing period, meter reading និង invoice creation
- Payment review និង manual confirmation
- Maintenance request review
- Dashboard និង reports
- ABA PayWay configuration

### 3.2 Backend — Express.js

- REST API
- Owner authentication និង authorization
- Tenant Telegram linking
- Telegram webhook
- Invoice និង utility bill calculation
- Payment gateway adapter
- Payment webhook verification
- Notification scheduler
- Audit logging

### 3.3 Database — MySQL

- MySQL 8.x
- UTF-8MB4
- Foreign keys និង transaction សម្រាប់ invoice/payment
- Index លើ owner_id, tenant_id, unit_id, lease_id, status និង date fields
- Soft delete សម្រាប់ record សំខាន់

### 3.4 Telegram Bot

- `/start`
- `/link`
- `/lease`
- `/bills`
- `/payments`
- `/pay` ដើម្បីជ្រើសវិក្កយបត្រមិនទាន់បង់ និងទទួល ABA QR តាម Telegram
- `/maintenance`
- Inline keyboard សម្រាប់សកម្មភាពទូទាត់ និងសំណើ

## 4. Data Model

### 4.1 Core tables

#### `owners`

- `id`, `name`, `email`, `password_hash`, `phone`, `status`
- `created_at`, `updated_at`

#### `properties`

- `id`, `owner_id`, `name`, `address`, `status`
- `created_at`, `updated_at`

#### `buildings`

- `id`, `property_id`, `name`, `floor_count`, `status`

#### `units`

- `id`, `building_id`, `unit_number`, `rental_price`
- `status` (`vacant`, `occupied`, `inactive`)
- `created_at`, `updated_at`

#### `tenants`

- `id`, `owner_id`, `full_name`, `phone`, `email`, `status`
- `created_at`, `updated_at`

#### `leases`

- `id`, `tenant_id`, `unit_id`, `start_date`, `end_date`
- `monthly_rent`, `deposit_amount`, `status`
- `created_at`, `updated_at`

#### `telegram_links`

- `id`, `tenant_id`, `telegram_user_id`, `link_code_hash`
- `expires_at`, `used_at`, `status`

Telegram `user_id` ត្រូវ unique សម្រាប់ tenant ដែលបានភ្ជាប់។ Link code ត្រូវផ្ទុក hash ប៉ុណ្ណោះ។

#### `billing_periods`

- `id`, `lease_id`, `period_start`, `period_end`, `due_date`, `status`

#### `invoices`

- `id`, `lease_id`, `billing_period_id`, `invoice_number`
- `rent_amount`, `water_amount`, `electricity_amount`, `other_amount`
- `total_amount`, `status`, `due_date`
- `created_at`, `updated_at`

#### `meter_readings`

- `id`, `unit_id`, `utility_type` (`water`, `electricity`)
- `period_start`, `period_end`, `previous_reading`, `current_reading`
- `usage`, `flat_rate`, `amount`

V1 គណនា `usage = current - previous` និង `amount = usage * flat_rate`។
ទម្រង់ meter readings បំពេញ previous reading និង flat rate ពីកំណត់ត្រាចុងក្រោយ
របស់បន្ទប់/utility ដូចគ្នា ហើយអាចកែតម្រូវដោយដៃបាន។ Period start/end បំពេញពី
billing period បច្ចុប្បន្នរបស់ lease សកម្មក្នុងបន្ទប់ ហើយអាចកែតម្រូវបាន។
Invoice form បំពេញ rent និង utility charges ជា USD ពី lease និង meter readings
ដែលត្រូវនឹង billing period; owner-configured KHR/USD exchange rate ប្រើសម្រាប់
បម្លែងចំនួនវិក្កយបត្រទាំងពីរទិស។

#### `payments`

- `id`, `invoice_id`, `amount`, `method`, `status`
- `provider`, `provider_reference`, `confirmed_by`, `confirmed_at`
- `created_at`, `updated_at`

#### `payment_webhook_events`

- `id`, `provider`, `event_key`, `payload_hash`, `status`
- `received_at`, `processed_at`

#### `maintenance_requests`

- `id`, `tenant_id`, `unit_id`, `description`, `image_url`
- `status`, `assigned_to`, `resolution`, `expense`
- `created_at`, `updated_at`

#### `notifications`

- `id`, `tenant_id`, `type`, `channel`, `payload`, `status`
- `sent_at`, `created_at`

#### `audit_logs`

- `id`, `actor_type`, `actor_id`, `action`, `entity_type`
- `entity_id`, `before_data`, `after_data`, `created_at`

### 4.2 Relationships

- Owner 1—N Properties
- Property 1—N Buildings
- Building 1—N Units
- Tenant 1—N Leases
- Unit 1—N Leases
- Lease 1—N BillingPeriods
- BillingPeriod 1—N Invoices
- Invoice 1—N Payments
- Tenant 1—N MaintenanceRequests
- Tenant 1—1 active TelegramLink

## 5. API Contract

### 5.1 Owner API

- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/properties`
- `POST /api/properties`
- `GET /api/properties/:id`
- `PATCH /api/properties/:id`
- `GET /api/units`
- `POST /api/units`
- `PATCH /api/units/:id`
- `POST /api/tenants`
- `POST /api/leases`
- `POST /api/billing-periods`
- `POST /api/meter-readings`
- `POST /api/invoices`
- `POST /api/payments/:invoiceId/manual-confirm`
- `GET /api/maintenance-requests`
- `PATCH /api/maintenance-requests/:id`
- `GET /api/dashboard`
- `GET /api/reports/income`

### 5.2 Tenant / Telegram API

- `POST /api/telegram/webhook`
- `POST /api/telegram/mini-app/session`
- `GET /api/telegram/mini-app/invoices/:invoiceId/pdf` (signed session token, valid for one hour)
- `POST /api/telegram/link`
- `GET /api/telegram/me`
- `GET /api/telegram/lease`
- `GET /api/telegram/invoices`
- `GET /api/telegram/payments`
- `POST /api/telegram/maintenance`
- `GET /api/telegram/maintenance/:id`

The rental invoice PDF contains the billing period, utility-meter readings, charges, and payment QR when available. Payment status and transaction history are shown separately in the tenant payment view.

### 5.3 ABA PayWay API

- `POST /api/payments/aba-payway/create`
- `POST /api/payments/aba-payway/webhook`
- `GET /api/payments/:id/status`

### 5.4 Response format

```json
{
  "success": true,
  "data": {},
  "error": null
}
```

Error:

```json
{
  "success": false,
  "data": null,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "..."
  }
}
```

## 6. Main Workflows

### 6.1 Owner creates lease and Telegram link

1. Owner authenticates.
2. Backend validates owner ownership.
3. Owner creates tenant និង lease.
4. Backend validates unit availability និង date range.
5. Backend creates one-time link code.
6. Backend stores hash និង expiry.
7. Owner sends code to tenant.

### 6.2 Tenant links Telegram

1. Tenant sends `/start` or `/link`.
2. Bot prompts for code.
3. Tenant submits code.
4. Backend verifies hash, expiry និង unused status.
5. Transaction marks code used និង creates Telegram link.
6. Bot confirms active lease.

### 6.3 Utility invoice

1. Owner enters previous និង current readings.
2. Backend validates current >= previous.
3. Backend calculates usage និង amount.
4. Backend creates invoice.
5. Transaction stores invoice និង line items.
6. Backend sends bill notification.

### 6.4 ABA PayWay payment

1. Tenant requests `/pay` in Bot and selects an unpaid invoice.
2. Backend verifies the invoice belongs to the linked tenant and has USD or KHR currency.
3. Backend creates a payment request and provider reference, then sends the ABA QR image to that tenant's private Telegram chat.
4. ABA PayWay sends a signed webhook.
5. Backend verifies the signature, event key, and provider reference.
6. Transaction updates payment status.
7. Backend sends the receipt.

### 6.5 Manual fallback

1. Owner reviews payment evidence.
2. Owner confirms amount និង invoice.
3. Transaction sets payment status paid និង records `confirmed_by`.
4. Backend sends receipt.

### 6.6 Maintenance request

1. Tenant submits description និង optional image.
2. Backend validates tenant ownership និង file type.
3. Backend stores request.
4. Owner assigns responsibility និង updates status.
5. Backend sends status update.

### 6.7 General chat separation

1. General chat is owned by the `chat_messages` data model.
2. Tenant general chat is available only through the tenant Mini App.
3. Plain text sent directly to the Telegram bot is redirected to the Mini App's
   General Chat or Maintenance tab; it is not stored as a general chat message.
4. Maintenance descriptions are stored only in `maintenance_requests` and do
   not appear in general chat history.
5. The owner views general chat in Messages/General Chat and maintenance
   requests in the separate Maintenance page.

## 7. Security and Authorization

- Passwords: Argon2id or bcrypt
- Session: secure HTTP-only cookie, CSRF protection និង expiration
- API: validation schema សម្រាប់ body, params និង query
- SQL: parameterized queries
- Owner authorization: every resource query includes `owner_id`
- Tenant authorization: every Bot query includes linked `tenant_id`
- Telegram: verify webhook secret
- ABA PayWay: verify signature, replay protection និង idempotency
- Secrets: environment variables on Render
- File upload: size limit, MIME validation
- Error response: មិនបង្ហាញ stack trace
- Audit log: owner, tenant, payment, lease និង maintenance changes

## 8. Validation and Error Cases

- Unit number unique within building
- Lease date range valid និងមិន overlap active lease
- Rental price និង deposit >= 0
- Current meter reading >= previous reading
- Flat rate > 0
- Invoice amount និង payment amount use integer cents
- Link code valid, unused និង not expired
- Telegram user can link only one active tenant

Error codes:

- `AUTH_REQUIRED`
- `FORBIDDEN`
- `NOT_FOUND`
- `VALIDATION_ERROR`
- `LEASE_OVERLAP`
- `UNIT_NOT_AVAILABLE`
- `INVALID_LINK_CODE`
- `LINK_CODE_EXPIRED`
- `INVALID_METER_READING`
- `PAYMENT_VERIFICATION_FAILED`
- `DUPLICATE_WEBHOOK_EVENT`

## 9. Deployment

### 9.1 Frontend

- Build Vue SPA និង deploy to Vercel
- Environment: API base URL only

### 9.2 Backend

- Deploy Express service to Render
- Production environment variables
- Configure Telegram webhook URL
- Configure ABA PayWay credentials និង callback URL

### 9.3 Database

- Managed MySQL provider
- TLS
- Daily backup និង point-in-time recovery where available
- Run migrations before application deployment

### 9.4 CI

- Lint
- Unit tests
- Integration tests
- Build frontend
- Migration check
- Security dependency scan

## 10. Requirement Mapping

| Requirement | Frontend | Backend | Database | Telegram |
|---|---|---|---|---|
| FR-1 Owner/property | Property/unit screens | Owner authorization and CRUD | owners, properties, buildings, units | - |
| FR-2 Tenants/leases | Tenant and lease screens | Lease validation | tenants, leases | Link flow |
| FR-3 Bills | Meter and invoice screens | Meter calculation | meter_readings, invoices | Bill display |
| FR-4 Payments | Payment review | ABA PayWay + manual fallback | payments, webhook events | Status/receipt |
| FR-5 Telegram | - | Webhook + authorization | telegram_links | Bot commands |
| FR-6 Maintenance | Request review | Request lifecycle | maintenance_requests | Submit/status |
| FR-7 Dashboard | Dashboard and reports | Aggregation queries | invoices, leases, units | Reminders |
| FR-8 Security | Secure session | Validation and authorization | audit_logs | Bot token backend only |

## 11. Open Decisions

1. ជ្រើសរើស managed MySQL provider។
2. បញ្ជាក់ ABA PayWay merchant account និង callback requirements។
3. បញ្ជាក់ maintenance image storage។
4. បញ្ជាក់ timezone និង date format។
5. បញ្ជាក់ reminder schedule។

> Decisions ទាំងនេះត្រូវសម្រេចមុន implementation task ដែលពាក់ព័ន្ធ។
