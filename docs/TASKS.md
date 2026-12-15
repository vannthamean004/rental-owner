# TASKS — M0 គ្រោងដើម

ដំណាក់កាលសំខាន់នេះបញ្ជាក់ថា Vue 3 frontend, Express backend និង MySQL database អាចភ្ជាប់គ្នាបាន ហើយមាន CI និង deployment configuration មូលដ្ឋាន។

## ឯកសារយោង Plan

- `M0.1` — ផ្ទាំង health របស់ Vue 3 SPA
- `M0.2` — API health និង database health check របស់ Express
- `M0.3` — MySQL schema-version migration
- `M0.4` — CI lint, tests និង build
- `M0.5` — ការកំណត់ deploy សម្រាប់ Vercel និង Render

## ដំណាក់កាល 1 — ការរៀបចំ

- [x] T001 [Plan:M0.1,M0.2,M0.3,M0.4] បង្កើត npm workspace structure ក្នុង `package.json`, `frontend/package.json`, `backend/package.json` និង `database/package.json`; បន្ថែម root scripts សម្រាប់ `dev`, `test`, `lint` និង `build`.
  - អាស្រ័យលើ: គ្មាន
  - រួចរាល់នៅពេល: `npm install` ដំណើរការជោគជ័យ; `npm run --workspaces` បង្ហាញ workspace ទាំងបួន; មិនបន្ថែម dependency ដោយគ្មានការអនុម័ត។

- [x] T002 [P] [Plan:M0.1] បង្កើត Vue 3 + Vite + Bootstrap 5 application ក្នុង `frontend/package.json`, `frontend/vite.config.js`, `frontend/src/main.js` និង `frontend/src/App.vue`.
  - អាស្រ័យលើ: T001
  - រួចរាល់នៅពេល: `npm --workspace frontend run build` ដំណើរការជោគជ័យ; application បង្ហាញទំព័រមានចំណងជើង `Rental Owner Health`។

- [x] T003 [P] [Plan:M0.2] បង្កើត Express application ដែលមាន environment loading និង error handling ក្នុង `backend/package.json`, `backend/src/app.js`, `backend/src/server.js` និង `backend/src/middleware/error-handler.js`.
  - អាស្រ័យលើ: T001
  - រួចរាល់នៅពេល: `npm --workspace backend run test` ដំណើរការជោគជ័យ; application ចាប់ផ្តើមបានដោយមិនអាន secrets ពី source files។

- [x] T004 [P] [Plan:M0.3] បន្ថែម MySQL migration runner configuration ក្នុង `database/package.json`, `database/migrations/001_schema_version.sql` និង `database/src/migrate.js`.
  - អាស្រ័យលើ: T001
  - រួចរាល់នៅពេល: migration runner អនុវត្ត `001_schema_version.sql` ម្តងតែម្ដង; ប្រសិនបើរត់ម្ដងទៀត មិនបង្កើត schema-version row ស្ទួន។

## ដំណាក់កាល 2 — លំហូរពិនិត្យសុខភាព

- [x] T005 [Plan:M0.2] បង្កើត `GET /api/health` ក្នុង `backend/src/routes/health.js`, `backend/src/app.js` និង `backend/test/health.test.js`.
  - អាស្រ័យលើ: T003
  - រួចរាល់នៅពេល: API health ត្រឡប់ HTTP 200 ជាមួយ `{ "success": true, "data": { "status": "ok" } }`; test ពិនិត្យ response ដូចគ្នា។

- [x] T006 [Plan:M0.2,M0.3] បង្កើត database health check ក្នុង `backend/src/services/database.js`, `backend/src/routes/health.js` និង `backend/test/database-health.test.js`.
  - អាស្រ័យលើ: T004, T005
  - រួចរាល់នៅពេល: database health ត្រឡប់ `database: "ok"` នៅពេល MySQL connection ជោគជ័យ; ប្រសិនបើ connection បរាជ័យ ត្រឡប់ non-200 response ដោយមិនបង្ហាញ credentials ឬ stack traces។

- [x] T007 [Plan:M0.1,M0.2] បន្ថែម frontend health page និង API client ក្នុង `frontend/src/App.vue`, `frontend/src/services/api.js`, `frontend/src/config.js` និង `frontend/test/App.test.js`.
  - អាស្រ័យលើ: T002, T005
  - រួចរាល់នៅពេល: page ហៅ `GET /api/health`, បង្ហាញ `API: ok` និងបង្ហាញ error state ច្បាស់នៅពេល API request បរាជ័យ។

- [x] T008 [Plan:M0.1,M0.2] បន្ថែម frontend-to-backend development proxy ក្នុង `frontend/vite.config.js`, `backend/src/app.js` និង `backend/test/cors.test.js`.
  - អាស្រ័យលើ: T005, T007
  - រួចរាល់នៅពេល: frontend development server បញ្ជូន `/api/*` ទៅ Express; requests ពី frontend origin ដែលបានកំណត់ឆ្លងកាត់ CORS validation។

## ដំណាក់កាល 3 — CI និង Deployment

- [x] T009 [Plan:M0.4] បន្ថែម root lint និង test scripts ក្នុង `package.json`, `frontend/package.json`, `backend/package.json` និង `database/package.json`.
  - អាស្រ័យលើ: T002, T003, T004
  - រួចរាល់នៅពេល: `npm run lint` និង `npm test` ដំណើរការពី repository root និងត្រឡប់ zero សម្រាប់គ្រោងដើម។

- [x] T010 [Plan:M0.4] បន្ថែម GitHub Actions CI workflow ក្នុង `.github/workflows/ci.yml` និង `package.json`.
  - អាស្រ័យលើ: T009
  - រួចរាល់នៅពេល: CI ដំណើរការ install, migration check, lint, tests និង frontend build; ប្រសិនបើមានជំហានណាមួយបរាជ័យ workflow ត្រូវបញ្ឈប់។

- [x] T011 [Plan:M0.5] បន្ថែម Vercel frontend deployment configuration ក្នុង `frontend/vercel.json`, `frontend/src/config.js` និង `frontend/.env.example`.
  - អាស្រ័យលើ: T007
  - រួចរាល់នៅពេល: Vercel configuration build `frontend` និងបង្ហាញតែ `VITE_API_BASE_URL`; `.env.example` មិនមាន secret។

- [x] T012 [Plan:M0.5] បន្ថែម Render backend deployment configuration ក្នុង `render.yaml`, `backend/.env.example` និង `backend/src/server.js`.
  - អាស្រ័យលើ: T006
  - រួចរាល់នៅពេល: Render config ចាប់ផ្តើម Express service, ទាមទារបរិស្ថាន database environment variables និងមិន commit credential។

- [x] T013 [Plan:M0.1,M0.2,M0.3,M0.4,M0.5] ដំណើរការ M0 smoke test និងកត់ត្រាលទ្ធផលក្នុង `docs/M0-SMOKE-TEST.md` និង `docs/TASKS.md`.
  - អាស្រ័យលើ: T008, T010, T011, T012
  - រួចរាល់នៅពេល: frontend ផ្ទុកបាន, `/api/health` ត្រឡប់ HTTP 200, database health ជា `ok`, migration អនុវត្តម្តងតែម្ដង, CI ឆ្លងកាត់ និង deployment configs ត្រូវបានពិនិត្យដោយមិនប្រើ credentials ពិត។

## ការបញ្ចប់ដំណាក់កាលសំខាន់

- [x] M0 បញ្ចប់: tasks ខាងលើទាំងអស់ត្រូវបានគូសធីក។
- [x] M0 demo: frontend health page បង្ហាញ API និង database status។
- [x] M0 review: files ដែលបានផ្លាស់ប្តូរមានតែក្នុងផ្នែកគ្រោងដើម។
- [ ] M0 commit: commit មួយមានតែការផ្លាស់ប្តូរ M0។

# TASKS — M1 Owner Authentication and Property Ownership

Milestone នេះអនុញ្ញាតឱ្យ Owner ចូលប្រើ និងគ្រប់គ្រង property, building និង unit របស់ខ្លួនដោយមាន ownership isolation។

## ឯកសារយោង Plan

- `M1.1` — Owner registration/login/logout និង secure session
- `M1.2` — Owner authorization middleware
- `M1.3` — Property CRUD
- `M1.4` — Building CRUD
- `M1.5` — Unit CRUD និង unit status
- `M1.6` — Owner dashboard shell
- `M1.7` — Ownership isolation

## ដំណាក់កាល 1 — Database និង Security Foundations

- [x] T014 [Plan:M1.1,M1.3,M1.4,M1.5] បង្កើត M1 schema migrations ក្នុង `database/migrations/002_owners.sql`, `database/migrations/003_properties.sql`, `database/migrations/004_buildings.sql`, `database/migrations/005_units.sql` និង `database/test/migrate.test.js`.
  - អាស្រ័យលើ: T004
  - រួចរាល់នៅពេល: migrations បង្កើត owners, properties, buildings និង units; foreign keys និង unique unit number ត្រូវបានកំណត់; migration runner អនុវត្ត migration នីមួយៗម្តងតែម្ដង។

- [x] T015 [Plan:M1.1] បង្កើត password hashing និង verification utility ក្នុង `backend/src/services/password.js` និង `backend/test/password.test.js`.
  - អាស្រ័យលើ: T003
  - រួចរាល់នៅពេល: password hash មិនស្មើ password ដើម; verification ជោគជ័យសម្រាប់ password ត្រឹមត្រូវ និងបរាជ័យសម្រាប់ password ខុស។

- [x] T016 [Plan:M1.1,M1.2] បង្កើត signed session cookie និង CSRF utility ក្នុង `backend/src/services/session.js`, `backend/test/session.test.js`, `backend/.env.example` និង `render.yaml`.
  - អាស្រ័យលើ: T003
  - រួចរាល់នៅពេល: session cookie មាន HTTP-only, Secure នៅ production, SameSite និង signature; tampered cookie ត្រូវបដិសេធ; CSRF token ត្រូវបានបង្កើត និងផ្ទៀងផ្ទាត់។

- [x] T017 [Plan:M1.1] បង្កើត owner repository ក្នុង `backend/src/repositories/owner-repository.js` និង `backend/test/owner-repository.test.js`.
  - អាស្រ័យលើ: T014, T015
  - រួចរាល់នៅពេល: repository អាច create owner, find owner by email/id និងរក្សាទុក password hash; duplicate email ត្រូវបង្ហាញ error code `EMAIL_EXISTS`។

## ដំណាក់កាល 2 — Owner Authentication

- [x] T018 [Plan:M1.1] បង្កើត owner auth routes ក្នុង `backend/src/routes/auth.js`, `backend/src/app.js` និង `backend/test/auth-api.test.js`.
  - អាស្រ័យលើ: T017, T016
  - រួចរាល់នៅពេល: `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout` និង `GET /api/auth/me` ត្រឡប់ response និង status code ត្រឹមត្រូវ; invalid credentials ត្រឡប់ `AUTH_REQUIRED`។

- [x] T019 [Plan:M1.2] បង្កើត owner authorization middleware ក្នុង `backend/src/middleware/require-owner.js`, `backend/src/app.js` និង `backend/test/require-owner.test.js`.
  - អាស្រ័យលើ: T018
  - រួចរាល់នៅពេល: missing/invalid session ត្រឡប់ `AUTH_REQUIRED`; valid session attach owner ID; protected route មិនអាចចូលប្រើដោយគ្មាន session។

- [x] T020 [Plan:M1.1] បង្កើត frontend auth API client ក្នុង `frontend/src/services/auth-api.js`, `frontend/src/config.js` និង `frontend/test/auth-api.test.js`.
  - អាស្រ័យលើ: T018
  - រួចរាល់នៅពេល: client ផ្ញើ register/login/logout/me requests ដោយ credentials និង CSRF header; request failure ត្រូវបង្ហាញ error message ដោយមិនលាក់ response។

- [x] T021 [Plan:M1.1] បង្កើត Login/Register views និង routing ក្នុង `frontend/src/views/LoginView.vue`, `frontend/src/views/RegisterView.vue`, `frontend/src/router.js`, `frontend/src/App.vue` និង `frontend/test/auth-views.test.js`.
  - អាស្រ័យលើ: T020
  - រួចរាល់នៅពេល: owner អាចបើក login/register views; validation error និង API error បង្ហាញបាន; successful login navigate ទៅ dashboard។

- [x] T022 [Plan:M1.6] បង្កើត owner dashboard shell ក្នុង `frontend/src/views/DashboardView.vue`, `frontend/src/App.vue` និង `frontend/test/dashboard.test.js`.
  - អាស្រ័យលើ: T021
  - រួចរាល់នៅពេល: authenticated owner មើល dashboard shell ដែលមាន navigation ទៅ properties, buildings និង units; unauthenticated owner ត្រូវ redirect ទៅ login។

## ដំណាក់កាល 3 — Property, Building និង Unit CRUD

- [x] T023 [Plan:M1.3] បង្កើត property repository ក្នុង `backend/src/repositories/property-repository.js` និង `backend/test/property-repository.test.js`.
  - អាស្រ័យលើ: T014, T019
  - រួចរាល់នៅពេល: repository list/create/find/update property ដោយ owner ID; query មិនអាចទទួល property របស់ owner ផ្សេង។

- [x] T024 [Plan:M1.3] បង្កើត property API routes ក្នុង `backend/src/routes/properties.js`, `backend/src/app.js` និង `backend/test/property-api.test.js`.
  - អាស្រ័យលើ: T023
  - រួចរាល់នៅពេល: `GET /api/properties`, `POST /api/properties`, `GET /api/properties/:id` និង `PATCH /api/properties/:id` ដំណើរការ; cross-owner access ត្រឡប់ `FORBIDDEN`។

- [x] T025 [Plan:M1.3] បង្កើត property frontend UI ក្នុង `frontend/src/views/PropertiesView.vue`, `frontend/src/services/property-api.js`, `frontend/src/App.vue` និង `frontend/test/properties.test.js`.
  - អាស្រ័យលើ: T024
  - រួចរាល់នៅពេល: owner អាចមើល, create និង edit property; validation errors និង API errors បង្ហាញច្បាស់។

- [x] T026 [Plan:M1.4] បង្កើត building repository ក្នុង `backend/src/repositories/building-repository.js` និង `backend/test/building-repository.test.js`.
  - អាស្រ័យលើ: T023
  - រួចរាល់នៅពេល: repository list/create/find/update building ដោយ owner ID និង property ID; building មិនអាចភ្ជាប់ទៅ property របស់ owner ផ្សេង។

- [x] T027 [Plan:M1.4] បង្កើត building API routes ក្នុង `backend/src/routes/buildings.js`, `backend/src/app.js` និង `backend/test/building-api.test.js`.
  - អាស្រ័យលើ: T026
  - រួចរាល់នៅពេល: `GET /api/buildings`, `POST /api/buildings`, `GET /api/buildings/:id` និង `PATCH /api/buildings/:id` ដំណើរការ; cross-owner access ត្រឡប់ `FORBIDDEN`។

- [x] T028 [Plan:M1.4] បង្កើត building frontend UI ក្នុង `frontend/src/views/BuildingsView.vue`, `frontend/src/services/building-api.js`, `frontend/src/App.vue` និង `frontend/test/buildings.test.js`.
  - អាស្រ័យលើ: T027
  - រួចរាល់នៅពេល: owner អាចមើល, create និង edit building របស់ property ដែលគាត់កាន់កាប់; validation errors និង API errors បង្ហាញច្បាស់។

- [x] T029 [Plan:M1.5] បង្កើត unit repository ក្នុង `backend/src/repositories/unit-repository.js` និង `backend/test/unit-repository.test.js`.
  - អាស្រ័យលើ: T026
  - រួចរាល់នៅពេល: repository list/create/find/update unit ដោយ owner ID; unit number unique ក្នុង building; status ត្រូវមានតែ `vacant`, `occupied` ឬ `inactive`។

- [x] T030 [Plan:M1.5] បង្កើត unit API routes ក្នុង `backend/src/routes/units.js`, `backend/src/app.js` និង `backend/test/unit-api.test.js`.
  - អាស្រ័យលើ: T029
  - រួចរាល់នៅពេល: `GET /api/units`, `POST /api/units`, `GET /api/units/:id` និង `PATCH /api/units/:id` ដំណើរការ; invalid status ត្រឡប់ `VALIDATION_ERROR`។

- [x] T031 [Plan:M1.5] បង្កើត unit frontend UI ក្នុង `frontend/src/views/UnitsView.vue`, `frontend/src/services/unit-api.js`, `frontend/src/App.vue` និង `frontend/test/units.test.js`.
  - អាស្រ័យលើ: T030
  - រួចរាល់នៅពេល: owner អាចមើល, create និង edit unit; status selector មានតែ `vacant`, `occupied` និង `inactive`; validation/API errors បង្ហាញច្បាស់។

## ដំណាក់កាល 4 — Isolation និង M1 Completion

- [x] T032 [Plan:M1.7] បង្កើត ownership isolation integration test ក្នុង `backend/test/ownership-isolation.test.js`, `backend/src/app.js` និង `backend/src/middleware/require-owner.js`.
  - អាស្រ័យលើ: T024, T027, T030
  - រួចរាល់នៅពេល: Owner A មិនអាច list, view ឬ update property/building/unit របស់ Owner B; cross-owner request ត្រឡប់ `FORBIDDEN` ហើយមិនលចេញ data។

- [x] T033 [Plan:M1.1,M1.2,M1.3,M1.4,M1.5,M1.6,M1.7] ដំណើរការ M1 smoke test និងកត់ត្រាលទ្ធផលក្នុង `docs/M1-SMOKE-TEST.md` និង `docs/TASKS.md`.
  - អាស្រ័យលើ: T022, T025, T028, T031, T032
  - រួចរាល់នៅពេល: register/login/logout, protected routes, property/building/unit CRUD, unit statuses និង ownership isolation ឆ្លងកាត់; `npm test`, `npm run lint` និង `npm run build` ជោគជ័យ។

## ការបញ្ចប់ M1

- [x] M1 បញ្ចប់: tasks ខាងលើទាំងអស់ត្រូវបានគូសធីក។
- [x] M1 demo: Owner A បង្កើត property/building/unit; Owner B មិនអាចមើល ឬកែ record របស់ Owner A។
- [x] M1 review: changed files មានតែក្នុងផ្នែក owner authentication និង property ownership។
- [ ] M1 commit: commit មួយមានតែការផ្លាស់ប្តូរ M1។

# TASKS — M2 Tenants and Leases

Milestone នេះអនុញ្ញាតឱ្យ owner គ្រប់គ្រង tenant និង lease ដោយ validate ownership, date range, unit availability និង lease overlap។

## ឯកសារយោង Plan

- `M2.1` — Tenant data model និង owner CRUD
- `M2.2` — Lease data model និង owner CRUD
- `M2.3` — Lease date, unit availability និង overlap validation
- `M2.4` — Tenant និង lease frontend views
- `M2.5` — Tenant និង lease ownership isolation

## ដំណាក់កាល 1 — M2 Database Schema

- [x] T034 [Plan:M2.1,M2.2] បង្កើត M2 schema migrations ក្នុង `database/migrations/006_tenants.sql` និង `database/migrations/007_leases.sql`; បន្ថែម migration tests ក្នុង `database/test/migrate.test.js`.
  - អាស្រ័យលើ: T014
  - រួចរាល់នៅពេល: tenants និង leases tables មាន owner/tenant/unit foreign keys, lease status និង soft-delete timestamps; migration runner អនុវត្ត migration នីមួយៗម្តងតែម្ដង។

- [x] T035 [Plan:M2.1] បង្កើត tenant repository ក្នុង `backend/src/repositories/tenant-repository.js` និង `backend/test/tenant-repository.test.js`.
  - អាស្រ័យលើ: T034
  - រួចរាល់នៅពេល: repository list/create/find/update tenant ដោយ owner ID; tenant email ឬ phone validation ត្រូវដំណើរការ; cross-owner query មិនអាចទទួល tenant ផ្សេង។

- [x] T036 [Plan:M2.1] បង្កើត tenant API routes ក្នុង `backend/src/routes/tenants.js`, `backend/src/app.js` និង `backend/test/tenant-api.test.js`.
  - អាស្រ័យលើ: T035
  - រួចរាល់នៅពេល: `GET /api/tenants`, `POST /api/tenants`, `GET /api/tenants/:id` និង `PATCH /api/tenants/:id` protected ដោយ owner session; cross-owner access ត្រឡប់ `NOT_FOUND`។

- [x] T037 [Plan:M2.1] បង្កើត tenant frontend UI ក្នុង `frontend/src/views/TenantsView.vue`, `frontend/src/services/tenant-api.js`, `frontend/src/router.js` និង `frontend/test/tenants.test.js`.
  - អាស្រ័យលើ: T036
  - រួចរាល់នៅពេល: owner អាចមើល, create និង edit tenant; validation/API errors បង្ហាញច្បាស់។

## ដំណាក់កាល 2 — Lease Core

- [x] T038 [Plan:M2.2,M2.3] បង្កើត lease repository ក្នុង `backend/src/repositories/lease-repository.js` និង `backend/test/lease-repository.test.js`.
  - អាស្រ័យលើ: T034
  - រួចរាល់នៅពេល: repository list/create/find/update/terminate lease ដោយ owner/tenant/unit ownership; validate monthly rent និង deposit ជា integer cents; cross-owner query ត្រូវបដិសេធ។

- [x] T039 [Plan:M2.2,M2.3] បន្ថែម lease overlap និង unit availability validation ក្នុង `backend/src/services/lease-validation.js` និង `backend/test/lease-validation.test.js`.
  - អាស្រ័យលើ: T038
  - រួចរាល់នៅពេល: end date ត្រូវឲ្យធំជាង start date; overlap active/draft lease ត្រឡប់ `LEASE_OVERLAP`; unavailable unit ត្រឡប់ `UNIT_NOT_AVAILABLE`។

- [x] T040 [Plan:M2.2,M2.3] បង្កើត lease API routes ក្នុង `backend/src/routes/leases.js`, `backend/src/app.js` និង `backend/test/lease-api.test.js`.
  - អាស្រ័យលើ: T038,T039
  - រួចរាល់នៅពេល: `GET /api/leases`, `POST /api/leases`, `GET /api/leases/:id` និង `PATCH /api/leases/:id` protected ដោយ owner session; invalid date, overlap និង unit availability ត្រឡប់ error codes ត្រឹមត្រូវ។

- [x] T041 [Plan:M2.2,M2.4] បង្កើត lease frontend UI ក្នុង `frontend/src/views/LeasesView.vue`, `frontend/src/services/lease-api.js`, `frontend/src/router.js` និង `frontend/test/leases.test.js`.
  - អាស្រ័យលើ: T040,T037
  - រួចរាល់នៅពេល: owner អាចមើល/create/edit/terminate lease ជាមួយ tenant និង unit selectors; date overlap និង API errors បង្ហាញច្បាស់។

## ដំណាក់កាល 3 — M2 Isolation និង Smoke Test

- [x] T042 [Plan:M2.1,M2.2,M2.3,M2.5] បង្កើត tenant/lease ownership isolation test ក្នុង `backend/test/tenant-lease-isolation.test.js`, `backend/src/app.js` និង `backend/src/middleware/require-owner.js`.
  - អាស្រ័យលើ: T036,T040
  - រួចរាល់នៅពេល: Owner A មិនអាច list/view/update tenant ឬ lease របស់ Owner B; cross-owner tenant/unit/lease ត្រូវបដិសេធដោយ `NOT_FOUND`/`FORBIDDEN` និងមិន leak data។

- [x] T043 [Plan:M2.1,M2.2,M2.3,M2.4,M2.5] ដំណើរការ M2 smoke test និងកត់ត្រាលទ្ធផលក្នុង `docs/M2-SMOKE-TEST.md` និង `docs/TASKS.md`.
  - អាស្រ័យលើ: T041,T042
  - រួចរាល់នៅពេល: tenant CRUD, lease CRUD, date/overlap/unit validation និង ownership isolation ឆ្លងកាត់; `npm test`, `npm run lint` និង `npm run build` ជោគជ័យ។

## ការបញ្ចប់ M2

- [x] M2 បញ្ចប់: tasks ខាងលើទាំងអស់ត្រូវបានគូសធីក។
- [x] M2 demo: Owner បង្កើត tenant និង lease សម្រាប់ unit ទទេ; ប្រព័ន្ធបដិសេធ overlap lease។
- [x] M2 review: changed files មានតែក្នុងផ្នែក tenant និង lease management។
- [ ] M2 commit: commit មួយមានតែការផ្លាស់ប្តូរ M2។

# TASKS — M3 Telegram Account Linking

Milestone នេះភ្ជាប់ tenant Telegram account ទៅ lease/tenant record ដោយ one-time link code ដែលមាន 15-minute expiry។

## ឯកសារយោង Plan

- `M3.1` — Telegram link data model
- `M3.2` — One-time code generation និង expiry
- `M3.3` — Owner link-code API
- `M3.4` — Telegram `/start` និង `/link` webhook
- `M3.5` — `/lease` tenant data view
- `M3.6` — Linking isolation និង smoke test

## ដំណាក់កាល 1 — Telegram Link Schema និង Service

- [x] T044 [Plan:M3.1] បង្កើត M3 Telegram link migration ក្នុង `database/migrations/008_telegram_links.sql` និង migration test ក្នុង `database/test/migrate.test.js`.
  - អាស្រ័យលើ: T034,T035,T038
  - រួចរាល់នៅពេល: `telegram_links` table មាន tenant_id, telegram_user_id, link_code_hash, expires_at, used_at, status និង unique constraints; migration runner អនុវត្ត migration ម្តងតែម្ដង។

- [x] T045 [Plan:M3.2] បង្កើត one-time Telegram code service ក្នុង `backend/src/services/telegram-link.js` និង `backend/test/telegram-link.test.js`.
  - អាស្រ័យលើ: T044
  - រួចរាល់នៅពេល: code មាន 15-minute expiry, random secure code, stored hash only; invalid, expired, reused និង duplicate Telegram account ត្រូវបដិសេធ។

- [x] T046 [Plan:M3.2,M3.3] បង្កើត Telegram link repository ក្នុង `backend/src/repositories/telegram-link-repository.js` និង `backend/test/telegram-link-repository.test.js`.
  - អាស្រ័យលើ: T045
  - រួចរាល់នៅពេល: repository create/find/consume link record ដោយ owner/tenant ownership; transaction mark code used និង create Telegram link; cross-owner tenant ត្រូវបដិសេធ។

## ដំណាក់កាល 2 — Owner and Telegram APIs

- [x] T047 [Plan:M3.3] បង្កើត owner Telegram linking API ក្នុង `backend/src/routes/telegram-links.js`, `backend/src/app.js` និង `backend/test/telegram-links-api.test.js`.
  - អាស្រ័យលើ: T046
  - រួចរាល់នៅពេល: owner protected endpoint បង្កើត one-time code សម្រាប់ tenant; cross-owner tenant ត្រឡប់ `FORBIDDEN`; response មិនផ្ទុក stored hash.

- [x] T048 [Plan:M3.4] បន្ថែម Telegram webhook និង `/start` `/link` processing ក្នុង `backend/src/routes/telegram-webhook.js`, `backend/src/services/telegram-api.js`, `backend/src/app.js` និង `backend/test/telegram-webhook.test.js`.
  - អាស្រ័យលើ: T046
  - រួចរាល់នៅពេល: webhook secret ត្រូវបានផ្ទៀងផ្ទាត់; `/start` និង `/link` បង្ហាញជំហានត្រឹមត្រូវ; valid code links Telegram user, invalid/expired/reused code ត្រឡប់ code-specific error។

- [x] T049 [Plan:M3.5] បន្ថែម Bot `/lease` authorization និង unit/lease detail response ក្នុង `backend/src/services/telegram-lease.js`, `backend/src/routes/telegram-webhook.js` និង `backend/test/telegram-lease.test.js`.
  - អាស្រ័យលើ: T048
  - រួចរាល់នៅពេល: `/lease` ត្រូវតែបង្ហាញ lease/unit ដែល linked tenant owns; unlinked Telegram user និង cross-tenant request ត្រូវបដិសេធមិន leak data។

- [x] T050 [Plan:M3.3] បន្ថែម owner tenant detail linking UI ក្នុង `frontend/src/views/TenantsView.vue`, `frontend/src/services/tenant-api.js`, `frontend/src/test/tenants.test.js` និង `frontend/src/views/LeasesView.vue`.
  - អាស្រ័យលើ: T047
  - រួចរាល់នៅពេល: owner អាច generate និង copy/send 15-minute Telegram link code; expiry និង API error បង្ហាញច្បាស់; UI មិនបង្ហាញ link code hash។

## ដំណាក់កាល 3 — M3 Isolation និង Smoke Test

- [x] T051 [Plan:M3.2,M3.4,M3.5,M3.6] បង្កើត Telegram linking isolation test ក្នុង `backend/test/telegram-link-isolation.test.js`, `backend/src/app.js` និង `backend/test/telegram-webhook.test.js`.
  - អាស្រ័យលើ: T047,T048,T049
  - រួចរាល់នៅពេល: code ពី tenant មួយមិនអាច link tenant ផ្សេង; reused/expired/invalid code ត្រូវបដិសេធ; `/lease` មិន leak cross-tenant data។

- [x] T052 [Plan:M3.1,M3.2,M3.3,M3.4,M3.5,M3.6] ដំណើរការ M3 smoke test និងកត់ត្រាលទ្ធផលក្នុង `docs/M3-SMOKE-TEST.md` និង `docs/TASKS.md`.
  - អាស្រ័យលើ: T050,T051
  - រួចរាល់នៅពេល: owner generate code, tenant `/start` `/link`, valid link, `/lease` detail និង invalid/expired/reused code cases ឆ្លងកាត់; `npm test`, `npm run lint` និង `npm run build` ជោគជ័យ។

## ការបញ្ចប់ M3

- [x] M3 បញ្ចប់: tasks ខាងលើទាំងអស់ត្រូវបានគូសធីក។
- [x] M3 demo: Owner បង្កើត code; tenant links Telegram; Bot `/lease` បង្ហាញ unit/lease ត្រឹមត្រូវ។
- [x] M3 review: changed files មានតែក្នុង Telegram linking និង Bot command scope។
- [ ] M3 commit: commit មួយមានតែការផ្លាស់ប្តូរ M3។

# TASKS — M4 Rent, Meter Readings and Invoices

Milestone នេះអនុញ្ញាតឱ្យ owner បង្កើត billing period, meter readings, rent/utility invoices និងមើល invoice details តាម owner UI និង Telegram `/bills`.

## ឯកសារយោង Plan

- `M4.1` — Billing period data model និង owner API
- `M4.2` — Water/electricity meter readings
- `M4.3` — Flat-rate utility calculation
- `M4.4` — Rent and utility invoice creation
- `M4.5` — Invoice owner UI and tenant Bot `/bills`
- `M4.6` — Invoice/owner/tenant isolation

## ដំណាក់កាល 1 — M4 Database Schema

- [x] T053 [Plan:M4.1,M4.2,M4.4] បង្កើត M4 schema migrations ក្នុង `database/migrations/009_billing_periods.sql`, `database/migrations/010_meter_readings.sql`, `database/migrations/011_invoices.sql` និង migration test ក្នុង `database/test/migrate.test.js`.
  - អាស្រ័យលើ: T034,T038,T044
  - រួចរាល់នៅពេល: billing_periods, meter_readings និង invoices tables មាន foreign keys, integer-cent amounts, status និង indexes; migration runner អនុវត្ត migration ម្តងតែម្ដង។

- [x] T054 [Plan:M4.1] បង្កើត billing period repository និង service ក្នុង `backend/src/repositories/billing-period-repository.js`, `backend/src/services/billing-period.js` និង `backend/test/billing-period.test.js`.
  - អាស្រ័យលើ: T053
  - រួចរាល់នៅពេល: owner អាច create/find/list billing periods ដោយ owned lease; period dates valid និងមិន overlap; cross-owner lease ត្រឡប់ `FORBIDDEN`។

- [x] T055 [Plan:M4.1] បង្កើត billing period API និង owner UI ក្នុង `backend/src/routes/billing-periods.js`, `backend/src/app.js`, `backend/test/billing-period-api.test.js`, `frontend/src/services/billing-period-api.js`, `frontend/src/views/BillingPeriodsView.vue`, `frontend/src/router.js` និង `frontend/test/billing-periods.test.js`.
  - អាស្រ័យលើ: T054
  - រួចរាល់នៅពេល: owner protected routes list/create billing periods; UI បង្ហាញ period, due date និង validation/API errors។

## ដំណាក់កាល 2 — Meter Readings និង Calculation

- [x] T056 [Plan:M4.2,M4.3] បង្កើត meter reading repository និង calculation service ក្នុង `backend/src/repositories/meter-reading-repository.js`, `backend/src/services/utility-calculation.js` និង `backend/test/meter-reading.test.js`.
  - អាស្រ័យលើ: T053
  - រួចរាល់នៅពេល: unit/water/electricity meter reading មាន previous/current/usage/flat-rate/amount; current reading >= previous; usage និង amount integer cents ត្រូវបានគណនា។

- [x] T057 [Plan:M4.2,M4.3] បង្កើត meter reading API និង owner UI ក្នុង `backend/src/routes/meter-readings.js`, `backend/src/app.js`, `backend/test/meter-reading-api.test.js`, `frontend/src/services/meter-reading-api.js`, `frontend/src/views/MeterReadingsView.vue`, `frontend/src/router.js` និង `frontend/test/meter-readings.test.js`.
  - អាស្រ័យលើ: T056
  - រួចរាល់នៅពេល: owner create/update meter readings សម្រាប់ owned unit; invalid reading, utility type និង flat rate ត្រឡប់ `VALIDATION_ERROR`; UI បង្ហាញ usage និង calculated amount។

## ដំណាក់កាល 3 — Invoice និង Bot `/bills`

- [x] T058 [Plan:M4.4] បង្កើត invoice repository និង creation service ក្នុង `backend/src/repositories/invoice-repository.js`, `backend/src/services/invoice-calculation.js` និង `backend/test/invoice.test.js`.
  - អាស្រ័យលើ: T054,T056
  - រួចរាល់នៅពេល: invoice ត្រូវភ្ជាប់ lease/billing period, monthly rent, water/electricity/other amounts; total = rent + utilities + other; amounts integer cents; invalid/duplicate invoice ត្រូវបាន reject។

- [x] T059 [Plan:M4.4] បង្កើត invoice API និង owner UI ក្នុង `backend/src/routes/invoices.js`, `backend/src/app.js`, `backend/test/invoice-api.test.js`, `frontend/src/services/invoice-api.js`, `frontend/src/views/InvoicesView.vue`, `frontend/src/router.js` និង `frontend/test/invoices.test.js`.
  - អាស្រ័យលើ: T058
  - រួចរាល់នៅពេល: owner create/list/view invoice; owner only sees own invoices; server recalculates total; invalid data ត្រឡប់ `VALIDATION_ERROR` ឬ `NOT_FOUND`។

- [x] T060 [Plan:M4.5] បន្ថែម Telegram `/bills` authorization និង invoice detail response ក្នុង `backend/src/services/telegram-bills.js`, `backend/src/routes/telegram-webhook.js` និង `backend/test/telegram-bills.test.js`.
  - អាស្រ័យលើ: T058,T059
  - រួចរាល់ដោយ: linked Telegram user ត្រូវតែមើលបានតែ invoices ដែលភ្ជាប់ tenant/lease របស់គេ; unlinked user និង cross-tenant request មិន leak data។

## ដំណាក់កាល 4 — M4 Isolation និង Smoke Test

- [x] T061 [Plan:M4.6] បង្កើត M4 invoice/meter/owner isolation test ក្នុង `backend/test/m4-billing-isolation.test.js`, `backend/src/app.js` និង `backend/src/middleware/require-owner.js`.
  - អាស្រ័យលើ: T055,T057,T059
  - រួចរាល់នៅពេល: Owner A មិនអាច list/view/create/update billing, meter ឬ invoice របស់ Owner B; cross-owner unit/lease ត្រឡប់ `FORBIDDEN/NOT_FOUND`។

- [x] T062 [Plan:M4.1,M4.2,M4.3,M4.4,M4.5,M4.6] ដំណើរការ M4 smoke test និងកត់ត្រាលទ្ធផលក្នុង `docs/M4-SMOKE-TEST.md` និង `docs/TASKS.md`.
  - អាស្រ័យលើ: T060,T061
  - រួចរាល់នៅពេល: billing period, meter reading, flat-rate calculation, invoice UI, `/bills` និង isolation ឆ្លងកាត់; `npm test`, `npm run lint` និង `npm run build` ជោគជ័យ។

## ការបញ្ចប់ M4

- [x] M4 បញ្ចប់: tasks ខាងលើទាំងអស់ត្រូវបានគូសធីក។
- [x] M4 demo: Owner កត់ meter readings និងបង្កើត invoice; Telegram `/bills` បង្ហាញ rent, usage និង total។
- [x] M4 review: changed files មានតែក្នុង billing/meter/invoice scope។
- [ ] M4 commit: commit មួយមានតែការផ្លាស់ប្តូរ M4។

# TASKS — M5 Payments and Receipts

Milestone នេះអនុញ្ញាតឱ្យ tenant ទូទាត់ invoice និង owner តាមដាន/បញ្ជាក់ payment ដោយមាន ABA PayWay webhook verification, idempotency និង receipt.

## ឯកសារយោង Plan

- `M5.1` — Payment and webhook data model
- `M5.2` — ABA PayWay payment request adapter
- `M5.3` — Signed webhook verification និង replay protection
- `M5.4` — Owner manual payment confirmation
- `M5.5` — Payment status UI និង Bot `/payments`
- `M5.6` — Receipt generation និង Telegram notification
- `M5.7` — Payment isolation និង smoke test

## ដំណាក់កាល 1 — Payment Schema និង Domain

- [x] T063 [Plan:M5.1] បង្កើត M5 schema migrations ក្នុង `database/migrations/012_payments.sql` និង `database/migrations/013_payment_webhook_events.sql`; បន្ថែម migration test ក្នុង `database/test/migrate.test.js`.
  - អាស្រ័យលើ: T053,T058
  - រួចរាល់នៅពេល: payments and payment_webhook_events tables មាន invoice/provider/reference/status/confirmation/audit fields; foreign keys និង unique provider event keys; migration runner អនុវត្តម្តងតែម្ដង។

- [x] T064 [Plan:M5.1,M5.4] បង្កើត payment repository និង state service ក្នុង `backend/src/repositories/payment-repository.js`, `backend/src/services/payment-state.js` និង `backend/test/payment.test.js`.
  - អាស្រ័យលើ: T063
  - រួចរាល់នៅពេល: payment states `pending`, `processing`, `paid`, `failed`, `cancelled`, `refunded` validate; owner/tenant/ invoice ownership និង amount matching ត្រូវបានពិនិត្យ; duplicate payment ត្រូវបាន reject។

- [x] T065 [Plan:M5.2] បង្កើត ABA PayWay adapter និង payment request service ក្នុង `backend/src/services/aba-payway.js`, `backend/test/aba-payway.test.js` និង `backend/.env.example`.
  - អាស្រ័យលើ: T064
  - រួចរាល់នៅពេល: adapter បង្កើត signed payment request/redirect URL, no credential client-side, amount integer cents, provider reference និង callback payload; missing merchant credentials មាន safe error។

## ដំណាក់កាល 2 — Payment API និង Webhook

- [x] T066 [Plan:M5.2] បង្កើត payment create/status API និង owner UI ក្នុង `backend/src/routes/payments.js`, `backend/src/app.js`, `backend/test/payment-api.test.js`, `frontend/src/services/payment-api.js`, `frontend/src/views/PaymentsView.vue`, `frontend/src/router.js` និង `frontend/test/payments.test.js`.
  - អាស្រ័យលើ: T064,T065
  - រួចរាល់នៅពេល: protected API បង្កើត payment request, GET status និង owner list/view; owner/tenant isolation និង invalid invoice/status ត្រឡប់ validation error។

- [x] T067 [Plan:M5.3] បង្កើត signed ABA PayWay webhook/replay protection ក្នុង `backend/src/routes/payment-webhook.js`, `backend/src/repositories/payment-webhook-repository.js`, `backend/test/payment-webhook.test.js` និង `backend/test/payment-webhook-repository.test.js`.
  - អាស្រ័យលើ: T064,T065
  - រួចរាល់នៅពេល: verify signature, event key, payload hash និង idempotency; duplicate webhook no double update; failed signature/error events មិនកែ invoice paid។

- [x] T068 [Plan:M5.3,M5.4] ភ្ជាប់ verified webhook និង manual confirmation ទៅ invoice/payment state ក្នុង `backend/src/services/payment-transition.js`, `backend/src/routes/payments.js`, `backend/test/payment-transition.test.js` និង `backend/test/manual-payment-confirmation.test.js`.
  - អាស្រ័យលើ: T066,T067
  - រួចរាល់នៅពេល: verified paid webhook ប្រែ invoice paid once; manual owner confirmation records confirmer/time/evidence; invalid transition ត្រូវ reject និង audit log។

## ដំណាក់កាល 3 — Receipt និង Telegram

- [x] T069 [Plan:M5.6] បង្កើត receipt repository/service និង Telegram notification ក្នុង `backend/src/repositories/receipt-repository.js`, `backend/src/services/receipt.js`, `backend/src/services/telegram-payments.js`, `backend/src/routes/telegram-webhook.js`, `backend/test/receipt.test.js` និង `backend/test/telegram-payments.test.js`.
  - អាស្រ័យលើ: T068
  - រួចរាល់នៅពេល: receipt number និង server-calculated itemized receipt are stored once; paid payment sends/queues Telegram receipt; unlinked/cross-tenant account មិន leak.

- [x] T070 [Plan:M5.5,M5.6] បន្ថែម Bot `/payments` និង receipt status UI ក្នុង `frontend/src/services/payment-api.js`, `frontend/src/views/PaymentsView.vue`, `frontend/src/test/payments.test.js`, `backend/src/routes/telegram-webhook.js` និង `backend/test/telegram-payments.test.js`.
  - អាស្រ័យលើ: T066,T069
  - រួចរាល់នៅពេល: tenant `/payments` បង្ហាញ payment status និង receipt; owner UI បង្ហាញ pending/paid/failed and manual confirmation; UI មិនបង្ហាញ provider secrets។

## ដំណាក់កាល 4 — M5 Isolation និង Smoke Test

- [x] T071 [Plan:M5.7] បង្កើត M5 payment ownership/isolation test ក្នុង `backend/test/m5-payment-isolation.test.js`, `backend/src/app.js` និង `backend/test/payment-webhook.test.js`.
  - អាស្រ័យលើ: T068,T069
  - រួចរាល់ដោយ: owner/tenant មិនអាច view/update cross-owner payment, receipt ឬ invoice; duplicate webhook no double-paid; only verified signed event updates payment.

- [x] T072 [Plan:M5.1,M5.2,M5.3,M5.4,M5.5,M5.6,M5.7] ដំណើរការ M5 smoke test និងកត់ត្រាលទ្ធផលក្នុង `docs/M5-SMOKE-TEST.md` និង `docs/TASKS.md`.
  - អាស្រ័យលើ: T070,T071
  - រួចរាល់នៅពេល: payment request, webhook, manual confirmation, `/payments`, receipt និង isolation ឆ្លងកាត់; `npm test`, `npm run lint` និង `npm run build` ជោគជ័យ។

## ការបញ្ចប់ M5

- [x] M5 បញ្ចប់: tasks ខាងលើទាំងអស់ត្រូវបានគូសធីក។
- [x] M5 demo: Tenant ចាប់ផ្តើម ABA PayWay payment; verified webhook ប្រែ invoice paid និង Bot ផ្ញើ receipt។
- [x] M5 review: changed files មានតែក្នុង payment, webhook, receipt និង invoice status scope។
- [ ] M5 commit: commit មួយមានតែការផ្លាស់ប្តូរ M5។

## M6 — Maintenance Requests

- [x] T073 [Plan:M6.1] បង្កើត maintenance schema និង repository ក្នុង `database/migrations/016_maintenance_requests.sql`, `backend/src/repositories/maintenance-request-repository.js` និង `backend/test/maintenance-request.test.js`.
- [x] T074 [Plan:M6.2] បង្កើត protected owner maintenance API និង UI ក្នុង `backend/src/routes/maintenance-requests.js`, `frontend/src/services/maintenance-api.js`, `frontend/src/views/MaintenanceView.vue` និង `frontend/test/maintenance.test.js`.
- [x] T075 [Plan:M6.1,M6.3] បង្កើត tenant maintenance Telegram flows `/maintenance` និង `/maintenance_status` ក្នុង `backend/src/services/telegram-maintenance.js`, `backend/src/routes/telegram-webhook.js` និង `backend/test/telegram-maintenance.test.js`.
- [x] T076 [Plan:M6.4] បន្ថែម status/assignment/expense/resolution transitions និង notification audit ក្នុង `backend/src/services/maintenance-state.js`, `backend/src/routes/maintenance-requests.js` និង `backend/test/maintenance-state.test.js`.
- [x] T077 [Plan:M6.5] បង្កើត M6 ownership/isolation/smoke test ក្នុង `backend/test/m6-maintenance-isolation.test.js` និង `docs/M6-SMOKE-TEST.md`។

## ការបញ្ចប់ M6

- [x] M6 បញ្ចប់: Maintenance requests, Telegram flows, owner UI និង isolation tests បានគ្រប់គ្រាន់។
- [x] M6 demo: Tenant បញ្ជូន request; owner update status/expense/resolution; tenant មើល status។

## M7 — Dashboard, Reports and Notifications

- [x] T078 [Plan:M7.1] បង្កើត M7 notification migration និង repository ក្នុង `database/migrations/017_notifications.sql` និង `backend/src/repositories/notification-repository.js`។
- [x] T079 [Plan:M7.2] បង្កើត owner dashboard repository/service និង protected API ក្នុង `backend/src/services/dashboard.js`, `backend/src/routes/dashboard.js` និង `backend/test/dashboard.test.js`។
- [x] T080 [Plan:M7.3] បង្កើត income report API និង owner UI date filter ក្នុង `backend/src/routes/reports.js`, `frontend/src/services/report-api.js`, `frontend/src/views/ReportsView.vue` និង `frontend/test/reports.test.js`។
- [x] T081 [Plan:M7.4] បង្កើត reminder scheduler/service សម្រាប់ lease expiry, payment due និង maintenance status ក្នុង `backend/src/services/reminder-service.js`, `backend/src/routes/notifications.js` និង `backend/test/reminder.test.js`។
- [x] T082 [Plan:M7.5] បង្កើត M7 isolation/smoke test និង documentation ក្នុង `backend/test/m7-dashboard-isolation.test.js` និង `docs/M7-SMOKE-TEST.md`។

## ការបញ្ចប់ M7

- [x] M7 បញ្ចប់: Dashboard, reports, notifications និង reminder generation បានបញ្ចប់។
- [x] M7 demo: Owner មើល occupancy/invoice/maintenance metrics និង income report។

## M8 — Production Readiness

- [x] T083 [Plan:M8.1] បន្ថែម production deployment config សម្រាប់ Vercel និង Render ក្នុង `vercel.json`, `render.yaml` និង `backend/.env.example`។
- [x] T084 [Plan:M8.2] បន្ថែម secure cookie/CSRF/header policy និង secret validation ក្នុង `backend/src/middleware/require-owner.js`, `backend/src/services/session.js` និង `backend/src/app.js`។
- [x] T085 [Plan:M8.3] បន្ថែម structured error/request logging និង graceful shutdown ក្នុង `backend/src/services/logger.js`, `backend/src/middleware/error-handler.js` និង `backend/src/server.js`។
- [x] T086 [Plan:M8.4] បន្ថែម migration/backup/runbook documentation និង migration entrypoint ក្នុង `database/src/migrate.js`, `database/package.json` និង `docs/PRODUCTION-DEPLOYMENT.md`។
- [x] T087 [Plan:M8.5] បន្ថែម production smoke/security review និង rollback checklist ក្នុង `backend/test/m8-production.test.js` និង `docs/M8-SMOKE-TEST.md`。

## ការបញ្ចប់ M8

- [x] M8 បញ្ចប់: Production config, security, logging, migration និង release runbook។

## Production Deployment Status

- [x] Public source repository pushed.
- [x] Vercel frontend production deployment completed.
- [ ] Render backend provisioning waiting for credentials.
- [ ] External MySQL connection waiting for credentials.
