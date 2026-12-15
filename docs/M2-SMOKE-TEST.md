# M2 Smoke Test

## Validation result

| Check | Result |
|---|---|
| Full workspace test suite | Passed |
| Lint | Passed |
| Workspace build | Passed |
| Dependency audit | Passed |
| Tenant CRUD | Passed |
| Lease CRUD and terminate | Passed |
| Date range validation | Passed |
| Active/draft lease overlap validation | Passed |
| Unit availability validation | Passed |
| Tenant/lease ownership isolation | Passed |

## Tenant smoke checklist

1. Open `/tenants`.
2. Create a tenant with full name, optional phone and optional email.
3. Verify active status.
4. Edit tenant contact data and status.
5. Attempt to view or update a tenant belonging to another owner.
6. Verify `NOT_FOUND` response and no cross-owner tenant data.

## Lease smoke checklist

1. Open `/leases`.
2. Select an owned tenant and owned unit.
3. Create a draft lease with a valid date range.
4. Verify monthly rent and deposit are saved as integer cents.
5. Edit the lease and change status to active.
6. Attempt to create an overlapping draft or active lease for the same unit.
7. Verify `LEASE_OVERLAP`.
8. Attempt to create a lease for an inactive or missing unit.
9. Verify `UNIT_NOT_AVAILABLE`.
10. Terminate an owned lease and verify status becomes `terminated`.

## Date validation smoke checklist

1. Submit end date equal to or before start date.
2. Verify `VALIDATION_ERROR`.
3. Submit an invalid date format.
4. Verify `VALIDATION_ERROR`.
5. Submit adjacent date ranges for the same unit.
6. Verify adjacent ranges do not overlap.

## Ownership isolation smoke checklist

1. Create Owner A and Owner B tenants and units.
2. Create one lease for each owner.
3. Login as Owner A.
4. Verify `/api/tenants` and `/api/leases` contain only Owner A records.
5. Attempt view, update or terminate for Owner B tenant or lease IDs.
6. Attempt to create a lease using Owner B tenant or unit.
7. Verify `NOT_FOUND` or `FORBIDDEN` and no cross-owner data.

## Runtime commands

```text
npm test
npm run lint
npm run build
npm audit
```

No real database credentials or secrets are required for this smoke test.
