# AgriFlow runbook

## Where things run
- API: Render service `agriflow-api` (deploys `main` automatically).
- Web app + admin: Vercel project `agriflow-web` (deploys `main`).
- Database: Neon Postgres. Photos: Cloudinary.

## Monitoring
1. Create a free uptime monitor (UptimeRobot / Better Stack) on `<API>/health/ready`, every 5 minutes, alert by email/SMS. This also keeps the free Render service awake so timers (payouts, expiry, rental release) keep running.
2. Add `SENTRY_DSN` on Render to get error alerts.
3. After a deploy, open `<API>/health/ready`; it must say `database: up`.

## Rolling back a bad release
- **API:** Render dashboard → agriflow-api → Events/Deploys → pick the last good deploy → *Rollback*.
- **Web/admin:** Vercel → agriflow-web → Deployments → last good one → *Promote to Production* (or *Instant Rollback*).
- **Database:** migrations in this repo only add tables/columns, so older code keeps working with a newer schema. Never run `db push` or destructive SQL on production; if a change must be undone, write a new forward migration.

## Backups and disaster recovery
- Neon keeps point-in-time history for restoring to any moment inside the retention window (Neon console → Project settings → Storage / Restore). Raise retention if your plan allows.
- Before risky changes, create a Neon branch from `main` (a free, instant copy) as a snapshot.
- Restore drill (do this once before launch): create a branch from a past time, point a test API at it, confirm users/deals are there, delete the branch.
- Full-loss plan: (1) restore Neon to the latest good point, (2) redeploy API from `main`, (3) re-enter environment variables from your password manager, (4) check `/health/ready`, (5) run "Check status" on any payout that was mid-flight, (6) compare provider (Paystack/Flutterwave) transaction lists with deals marked paid.
- Keep a copy of `KYC_ENCRYPTION_KEY` and all provider keys in a password manager. Without the KYC key, stored ID numbers cannot be read.

## Staging environment (recommended before real money)
1. Neon: create a branch `staging` from `main`.
2. Render: create a second web service from the same repo, branch `staging` (or `main`), with `DATABASE_URL` pointing at the staging branch and **test** keys for Paystack/Flutterwave.
3. Vercel: set `EXPO_PUBLIC_API_URL` for Preview deployments to the staging API.
4. Run the first end-to-end money test there with test cards, then promote.

## Load test
`node scripts/load-test.mjs https://agriflow-api-7r6r.onrender.com /health 20 20`
Expect `429` responses once one IP passes 120 requests/minute: that's the rate limiter working.

## Dependency updates
Dependabot opens weekly PRs. CI runs build, tests, e2e and `npm audit`. Merge Nest/Prisma/Expo updates one at a time and test the app after.
