# M1 Smoke Test

## Validation result

| Check | Result |
|---|---|
| Full workspace test suite | Passed |
| Lint | Passed |
| Workspace build | Passed |
| Dependency audit | Passed |
| Owner register/login/logout/me routes | Passed |
| Protected property/building/unit routes | Passed |
| Property CRUD authorization | Passed |
| Building CRUD and property ownership | Passed |
| Unit CRUD and building ownership | Passed |
| Unit status validation | Passed |
| Ownership isolation integration | Passed |

## Authentication smoke checklist

1. Open `/register` and register a valid owner.
2. Verify registration sets the HTTP-only session and CSRF cookies.
3. Open `/login` and login with the same owner.
4. Verify `GET /api/auth/me` returns the owner.
5. Logout and verify auth cookies expire.
6. Verify unauthenticated access redirects to `/login`.

## Property smoke checklist

1. Open `/properties`.
2. Create an active property.
3. Edit the property and change its status.
4. Refresh and verify the property remains visible.
5. Attempt to access another owner's property ID.
6. Verify the API returns `NOT_FOUND` or `FORBIDDEN` without cross-owner data.

## Building smoke checklist

1. Open `/buildings`.
2. Select an owned property.
3. Create an active building.
4. Edit the building name, floor count and status.
5. Attempt to attach the building to another owner's property.
6. Verify the API returns `FORBIDDEN`.

## Unit smoke checklist

1. Open `/units`.
2. Select an owned building.
3. Create a unit with a unique unit number, rental price and status.
4. Edit unit number, rental price and status.
5. Try a second unit with the same unit number in the same building.
6. Verify the API returns `UNIT_NUMBER_EXISTS`.
7. Verify only `vacant`, `occupied` and `inactive` are accepted.

## Ownership isolation smoke checklist

1. Create Owner A and Owner B test accounts.
2. Create one property, building and unit for each owner.
3. Login as Owner A.
4. Verify Owner A list APIs contain only Owner A records.
5. Attempt GET/PATCH for Owner B property, building and unit IDs.
6. Verify cross-owner records return `NOT_FOUND` or `FORBIDDEN`.
7. Verify no cross-owner data appears in the response body.

## Runtime commands

```text
npm test
npm run lint
npm run build
npm audit
```

No real database credentials or secrets are required for this smoke test.
