# AgriFlow

Direct farmer-to-buyer produce marketplace for Nigeria.

- `apps/api-backend` NestJS API (Render)
- `apps/mobile-farmer` Expo app, web build on Vercel
- `packages/database` Prisma schema (Neon Postgres)

Copy `.env.example` to `.env` and fill it in. Run `npm install`, `npx prisma db push` (this project's database is managed with `db push`; SQL for manual changes is in `packages/database/sql/`), `npx prisma generate`, `npm run dev:api`, then `npm run dev:mobile`.


## Accounts and verification

- Sign in with email or username plus password (JWT, set `JWT_SECRET` on the API).
- Farmers must submit an ID (NIN, voter's card, driver's licence or passport) before they can post listings. Admins review it under Profile → Admin Dashboard → Verify farmers, and can verify, reject or unverify.
- Existing phone-only accounts claim their account by registering once with the same phone number.
