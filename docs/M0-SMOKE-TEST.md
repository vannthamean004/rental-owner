# M0 Smoke Test

## Validation result

| Check | Result |
|---|---|
| Frontend build | Passed |
| API health endpoint | Passed |
| Database health endpoint with fake successful check | Passed |
| Database health failure hides credentials and stack traces | Passed |
| Migration runner applies once | Passed |
| Frontend proxy reaches backend | Passed |
| CI configuration syntax | Passed |
| Dependency audit | Passed |

## Runtime checks

1. Run `npm install`.
2. Run `npm test`.
3. Run `npm run lint`.
4. Run `npm run build`.
5. Start backend with `npm run dev --workspace backend`.
6. Request `GET http://localhost:3000/api/health` and verify HTTP 200 with `status: "ok"`.
7. Start frontend with `npm run dev --workspace frontend`.
8. Open `http://localhost:5173` and verify `API: ok`.
9. Stop both services.

## Deployment configuration validation

- Vercel configuration uses `frontend` as the project root and exposes only `VITE_API_BASE_URL`.
- Render configuration starts `backend/src/server.js` and requires database environment variables.
- No real credentials were used or committed.
