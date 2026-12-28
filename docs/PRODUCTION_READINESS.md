# Production-readiness implementation notes

This branch introduces the first backend safeguards. It is not a production deployment approval.

## Payment and transaction state

AgriFlow intentionally has no payment provider configured yet. Accepting an offer now produces `AWAITING_PAYMENT` and `RESERVED_AWAITING_PAYMENT`; it does not claim that money is held. The buyer and seller are told that in-app payment is unavailable. Either participant can cancel an unpaid accepted offer, which releases the product reservation. Delivery completion is blocked unless a future verified payment integration has set `paymentStatus=PAID` and the transaction is in the expected paid state.

Do not manually change payment status in the database to simulate payment. The future provider adapter must verify signed webhooks, amount, currency, transaction reference and idempotency before it can set payment state. Refunds, disputes, settlement, reconciliation and a proper ledger are still outstanding.

## Password reset

The API exposes:
- `POST /farmer/password/forgot` with `{ "email": "..." }`
- `POST /farmer/password/reset` with `{ "token": "...", "newPassword": "..." }`

Reset tokens are random 256-bit values, stored only as SHA-256 hashes, expire after 30 minutes and are single-use. Email delivery uses Resend. Configure `RESEND_API_KEY`, `RESEND_FROM_EMAIL` and `APP_WEB_URL`. The web/mobile client still needs a forgot-password screen and a reset-password screen at `/reset-password`. Until those client screens and provider configuration are live, password recovery is not end-to-end complete.

## Admin controls and audit

Admin API routes:
- `PATCH /admin/users/:id/suspend` with optional `{ "reason": "..." }`
- `PATCH /admin/users/:id/reinstate`
- `DELETE /admin/listings/:id` with optional reason
- `GET /admin/audit-logs?limit=100`

Suspension is enforced on every authenticated API request and login. Admins cannot suspend themselves or another administrator through this route. Admin listing removal is a soft status change and only applies to available listings. KYC decisions, user suspension/reinstatement and listing removal write audit records. The admin UI exposes user suspension/reinstatement, listing removal and audit-history viewing.

## Identity document privacy — NOT COMPLETE

The current database still stores the legacy `kycIdUrl` field and existing Cloudinary uploads may still use public delivery. The admin verification API no longer returns raw document URLs, and the admin UI no longer links directly to them. This reduces accidental exposure through the admin portal but does NOT make already-public Cloudinary assets private.

New KYC uploads now request a server-issued signature for a unique `kyc/<farmerId>/<uuid>` asset with Cloudinary delivery type `authenticated`. The API secret remains backend-only; the API checks the authenticated Cloudinary resource and confirms the asset belongs to the signed-in farmer before accepting the KYC submission. New submissions store `kycIdPublicId`; `kycIdUrl` is set to null for those submissions. Upload-ticket issuance is rate-limited and signed with `overwrite=false`.

Still required before KYC can be considered production-ready:
1. Add an admin-only server endpoint that grants short-lived authorized access to the exact authenticated document, and connect it to the admin review UI.
2. Inventory existing KYC assets and convert/migrate them to authenticated delivery; verify anonymous delivery is denied for originals and derivatives before removing legacy URLs.
3. Remove the old `kycIdUrl` field only after migration and verification.
4. Test the upload signature against the configured Cloudinary account, including anonymous-access denial and the Cloudinary Admin API asset lookup.
5. Configure `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET` on the backend only. Never expose the API secret to mobile or web clients.

Admin KYC review remains paused until secure document viewing is implemented. Do not treat the new upload path as completion of the entire KYC privacy requirement.

Cloudinary authenticated delivery protects originals and transformed derivatives; the standard private delivery type alone is insufficient if transformed derivatives remain publicly accessible. See Cloudinary's access-control documentation: https://cloudinary.com/documentation/control_access_to_media

## Database migrations

The new SQL migration adds payment tracking, account suspension, audit logs and reset tokens. It is incremental and assumes the existing AgriFlow tables already exist in the shape represented by the current Prisma schema. It is not a fresh-database bootstrap migration.

Before production deployment:
- Back up the production database.
- Confirm the live schema matches the pre-migration Prisma schema.
- Generate the Prisma client using the updated schema.
- Apply the migration in a staging copy first and verify all existing data.
- Establish a complete baseline migration for clean database provisioning.
- Do not run `db push` against production.

Scripts are available in the database workspace: `prisma:generate`, `migrate:deploy`, and `migrate:dev`.

## CI status

The first CI run failed at `npm ci` because the committed workspace lockfile is inconsistent with package manifests (missing and mismatched package entries). The workflow now uses `npm install` as a temporary unblocker so builds can be evaluated; the lockfile still needs to be regenerated and committed, then CI should return to `npm ci` for reproducible installs.

## Still outstanding

- Buyer role model and authorization design. Existing farmer accounts intentionally act as buyers too; do not split them without a data migration plan.
- Admin-only short-lived access for authenticated KYC documents and legacy document conversion.
- Client-side forgot/reset password screens in the farmer app.
- Payment provider adapter, verified webhooks, ledger, settlement, refunds, disputes and reconciliation.
- Automated backend tests for auth, KYC-gated listing creation, admin-only routes, suspension, reset-token expiry/reuse and payment-state transitions.
- Prisma migration baseline for fresh databases.
- Sentry (or equivalent) instrumentation and alert routing. `SENTRY_DSN` is documented but not wired yet.
- Full backend/admin/mobile builds and integration tests against a staging database.

## ID number encryption and reservation expiry

- ID numbers are stored AES-256-GCM encrypted (`kycNin`), with the last four digits (`kycNinLast4`) and a keyed hash (`kycNinHash`, used to reject the same ID on two accounts) in separate columns. Set `KYC_ENCRYPTION_KEY` (64 hex chars) on the API only. KYC submission is refused until it is set. Existing plaintext values are encrypted automatically at the first startup with the key present.
- Accepted offers carry `paymentDueAt` (`PAYMENT_WINDOW_HOURS`, default 24). Unpaid deals past the deadline become `EXPIRED`, the product returns to `AVAILABLE`, and both sides are notified. The sweep runs every 10 minutes and on marketplace/deal loads. A future payment provider must reject payments for `EXPIRED` deals.
