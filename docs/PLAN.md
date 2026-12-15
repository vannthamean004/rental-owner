# PLAN — Smart House Rental Management System

ឯកសារនេះបែងចែកការអភិវឌ្ឍ V1 ជា vertical slices។ Slice នីមួយៗត្រូវមាន UI + API + database + test ដែលអាចសាកល្បងបាន។

## M0 — Walking Skeleton

**គោលដៅ:** បញ្ជាក់ថា frontend, backend និង database អាចភ្ជាប់បាន។

- Vue 3 SPA មាន health screen។
- Express API មាន `GET /api/health` និង database health check។
- MySQL migration សម្រាប់ schema version។
- CI ដំណើរការ lint, tests និង build។
- Deploy configuration សម្រាប់ Vercel និង Render។

**Demo:** បើក frontend, ហៅ API health endpoint និងបង្ហាញ database connection `ok`។

## M1 — Owner Authentication and Property Ownership

**គោលដៅ:** Owner អាចចូលប្រើ និងគ្រប់គ្រង property/building/unit របស់ខ្លួន។

- Owner registration/login/logout និង secure session។
- Owner authorization middleware។
- Property, building និង unit CRUD។
- Unit status `vacant`, `occupied`, `inactive`។
- Owner dashboard shell។
- Ownership isolation test។

**Demo:** Owner A បង្កើត property/building/unit; Owner B មិនអាចមើល ឬកែ record របស់ Owner A។

## M2 — Tenants and Leases

**គោលដៅ:** Owner អាចបង្កើត tenant និង lease ដែលមាន validation។

- Tenant CRUD របស់ owner។
- Lease create/update/terminate។
- Validate date range និង active lease overlap។
- Unit availability validation។
- Lease list/detail screen។
- Tenant and lease authorization tests។

**Demo:** Owner បង្កើត tenant និង lease សម្រាប់ unit ទទេ; ប្រព័ន្ធបដិសេធ lease overlap។

## M3 — Telegram Account Linking

**គោលដៅ:** Tenant អាចភ្ជាប់ Telegram account ទៅ lease ត្រឹមត្រូវ។

- Generate one-time link code។
- Store only link code hash និង expiry 15 minutes។
- Telegram `/start` និង `/link` webhook.
- Verify code, expiry និង unused status។
- Transaction mark code used និង create Telegram link.
- Bot `/lease` បង្ហាញ lease និង unit របស់ tenant។
- Invalid/expired/reused code tests.

**Demo:** Owner បង្កើត code; tenant បញ្ជូន code ទៅ Bot; Bot បង្ហាញ lease ត្រឹមត្រូវ។

## M4 — Rent, Meter Readings and Invoices

**គោលដៅ:** Owner អាចបង្កើតវិក័យប័ត្រជួល ទឹក និងអគិសនី។

- Billing period create។
- Meter reading create/update។
- Validate current reading >= previous reading.
- Calculate usage និង flat-rate amount.
- Invoice create with rent, water, electricity និង other amount.
- Invoice list/detail screen.
- Bot `/bills` display invoice details.
- Calculation and authorization tests.

**Demo:** Owner កត់ meter readings; ប្រព័ន្ធបង្កើត invoice ដែលបង្ហាញ rent, usage, rate និង total; tenant មើល invoice ក្នុង Bot.

## M5 — Payments and Receipts

**គោលដៅ:** Tenant អាចទូទាត់ invoice ហើយប្រព័ន្ធអាប់ដេតស្ថានភាពដោយសុវត្ថិភាព។

- ABA PayWay adapter និង payment request create.
- Signed payment webhook verification.
- Replay protection និង idempotency.
- Payment status and provider reference.
- Manual confirmation fallback for owner.
- Payment status page and Bot `/payments`.
- Receipt generation និង Telegram receipt notification.
- Payment verification and duplicate webhook tests.

**Demo:** Tenant ចាប់ផ្តើម ABA PayWay payment; webhook ត្រឹមត្រូវកែ invoice paid; Bot ផ្ញើ receipt។ Owner ក៏អាចបញ្ជាក់ payment ដោយដៃបាន។

## M6 — Maintenance Requests

**គោលដៅ:** Tenant អាចបញ្ជូនសំណើជួសជុល ហើយ owner អាចតាមដានដំណោះស្រាយ។

- Tenant maintenance form in Bot.
- Optional image upload with size/MIME validation.
- Maintenance request list/detail for owner.
- Assign responsibility និង status updates.
- Expense and resolution history.
- Tenant status query and Telegram update notification.
- Authorization and status transition tests.

**Demo:** Tenant បញ្ជូន maintenance request ជាមួយរូបភាព; owner update status; tenant ទទួល Telegram notification។

## M7 — Dashboard, Reports and Notifications

**គោលដៅ:** Owner អាចតាមដាន occupancy, overdue invoices និង income។

- Dashboard occupied/vacant/inactive counts.
- Paid, pending និង overdue invoice counts.
- Income report filtered by date range.
- Lease expiry reminder.
- Payment due reminder.
- Maintenance status reminder.
- Notification scheduler and delivery log.
- Dashboard/report query tests.

**Demo:** Owner មើល dashboard និង income report; ប្រព័ន្ធផ្ញើ reminders តាម Telegram។

## M8 — Production Readiness

**គោលដៅ:** Deploy និង verify V1 ក្នុង production-like environment។

- MySQL migrations and backup configuration.
- TLS, secure cookies, CSRF និង secret management.
- Error monitoring and structured logs.
- API and Bot integration tests.
- Security review for auth, input, secrets និង injection.
- Vercel frontend deployment.
- Render backend/webhook deployment.
- ABA PayWay callback configuration.
- Production smoke test and rollback procedure.

**Demo:** Frontend, API, Bot, MySQL និង ABA PayWay callback ដំណើរការនៅ production-like environment។

## Dependencies

```text
M0 -> M1 -> M2 -> M3 -> M4 -> M5
                    \-> M6
M5 + M6 -> M7 -> M8
```

M3 ត្រូវតែដំណើរការមុន M4/M5/M6 ដោយ Bot flows ត្រូវបានភ្ជាប់ទៅ tenant និង lease។ M5 និង M6 អាចអភិវឌ្ឍស្របគ្នាបន្ទាប់ពី M4។

## Requirement Coverage

| Requirement | Milestone |
|---|---|
| FR-1 Owner/property | M1 |
| FR-2 Tenants/leases | M2 |
| FR-3 Bills | M4 |
| FR-4 Payments | M5 |
| FR-5 Telegram | M3 |
| FR-6 Maintenance | M6 |
| FR-7 Dashboard/reports | M7 |
| FR-8 Security | M0–M8; final gate M8 |

## Definition of Done for Every Milestone

- [ ] UI, API និង database changes ត្រូវបាន implement។
- [ ] Tests cover happy path និង edge/error cases។
- [ ] Owner or tenant authorization test passed។
- [ ] Migration reversible or safe to apply.
- [ ] No secrets committed.
- [ ] Lint, tests និង build passed.
- [ ] Demo steps completed។
- [ ] Diff reviewed and assumptions documented.
