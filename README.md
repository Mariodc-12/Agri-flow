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

## Database migrations

Migrations live in `packages/database/prisma/migrations` and now build a clean database from scratch (CI checks this against a throwaway Postgres). Production was created with `db push`, so its history is not recorded. Once, against production, mark the existing migrations as applied (this changes no data):

```
npx prisma migrate resolve --applied 202612270000_baseline
npx prisma migrate resolve --applied 202612280001_add_equipment
npx prisma migrate resolve --applied 202612280001_production_readiness
npx prisma migrate resolve --applied 202612280002_kyc_authenticated_assets
npx prisma migrate resolve --applied 202612280003_account_types
npx prisma migrate resolve --applied 202612290001_kyc_encryption_reservation_expiry
npx prisma migrate resolve --applied 202612290002_token_version_avatar_phone_verification
npx prisma migrate resolve --applied 202612290003_ratings
```

After that, `npx prisma migrate deploy` applies only new migrations.
