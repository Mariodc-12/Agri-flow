# AgriFlow

Direct farmer-to-buyer produce marketplace for Nigeria.

- `apps/api-backend` NestJS API (Render)
- `apps/mobile-farmer` Expo app, web build on Vercel
- `packages/database` Prisma schema (Neon Postgres)

Copy `.env.example` to `.env` and fill it in. Run `npm install`, `npx prisma migrate deploy` (applies the equipment-rental table migration), `npx prisma generate`, `npm run dev:api`, then `npm run dev:mobile`.
