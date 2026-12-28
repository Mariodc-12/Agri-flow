# AgriFlow Admin Portal

A separate Vite + React administration portal for AgriFlow.

## Local development

From the repository root:

```bash
npm install
npm run dev:admin
```

Create `apps/admin/.env.local`:

```env
VITE_API_URL=http://localhost:3000
```

The portal uses the existing AgriFlow account system. An administrator signs in with the email/username and password of an account whose `Farmer.isAdmin` flag is true. There is no public admin registration.

## Deploy to Vercel

Create a new Vercel project from this repository with:

- Root Directory: `apps/admin`
- Framework Preset: Vite
- Build Command: `npm run build`
- Output Directory: `dist`
- Environment Variable: `VITE_API_URL` = the deployed AgriFlow API base URL, without a trailing slash.

After the portal is deployed, add its exact origin to the backend's `CORS_ORIGINS` environment variable. Preserve any existing origins used by the farmer app, comma-separated. Example:

```env
CORS_ORIGINS=https://your-admin-portal.vercel.app,https://agriflow-web-rust.vercel.app
```

Redeploy the backend after changing the environment variable.

## Granting administrator access

1. Register a normal AgriFlow account using the email address that should own the admin identity.
2. In the production PostgreSQL database, promote that exact account using a trusted database console:

```sql
UPDATE "Farmer"
SET "isAdmin" = TRUE
WHERE LOWER("email") = LOWER('admin@example.com');

SELECT "id", "name", "email", "isAdmin"
FROM "Farmer"
WHERE LOWER("email") = LOWER('admin@example.com');
```

3. Confirm the query returns exactly one row and `isAdmin = true`.
4. Sign in at the separate admin portal with that account's email and password.

Do not expose a public endpoint for granting administrator privileges. Only trusted database operators should promote or revoke administrator access.

## Security model

- Admin sign-in checks the account password and `isAdmin` flag on the server.
- Every admin data endpoint requires a valid JWT and rechecks the administrator role against the database.
- Ordinary farmer accounts cannot access admin data by changing the browser UI or local storage.
- The portal never returns password hashes or identity-document numbers in its management lists.
