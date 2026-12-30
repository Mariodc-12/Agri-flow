# AgriFlow

Direct farmer-to-buyer produce marketplace for Nigeria.

- `apps/api-backend` NestJS API (Render)
- `apps/mobile-farmer` Expo app, web build on Vercel. The admin portal (`apps/admin`) is served from the same Vercel project at `/admin/` (see `scripts/build-web.sh`)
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
npx prisma migrate resolve --applied 202612290004_payments
npx prisma migrate resolve --applied 202612290005_batch_a
npx prisma migrate resolve --applied 202612290006_negotiation_chat
npx prisma migrate resolve --applied 202612290007_equipment_booking
npx prisma migrate resolve --applied 202612290008_auto_payout
npx prisma migrate resolve --applied 202612300001_batch_d
npx prisma migrate resolve --applied 202612300002_batch_e
npx prisma migrate resolve --applied 202612300003_rental_payments
```

(Migrations after the ones above are applied by hand to the Neon database and recorded in `_prisma_migrations`.)

After that, `npx prisma migrate deploy` applies only new migrations.


## Payments and escrow

Buyers pay after the farmer accepts an offer. Three methods, each active only when configured (see `.env.example`):
Paystack, Flutterwave (card/bank checkout, confirmed server-side via the provider API and webhooks) and manual bank
transfer (an admin confirms the money arrived in the Payments page of the admin portal).

Flow: AWAITING_PAYMENT, then LOCKED (paid, held), then the buyer confirms delivery (COMPLETED, payout pending) and an
admin sends the farmer their payout (total minus the 3% fee) and marks it sent in Payouts & refunds. If the buyer
reports a problem, the deal is frozen until an admin resolves the dispute (pay the farmer or refund the buyer).
Money that arrives for a deal that has already closed, or with the wrong amount, is flagged in Payments for a refund.
Payouts and refunds are manual for now.

## Automatic payouts and refunds

Set `PAYOUT_PROVIDER` (`PAYSTACK` or `FLUTTERWAVE`, whose secret key must be set) and the Payouts page gets a "Send
automatically" button. AgriFlow looks up the farmer's bank, checks the account name with the bank, then sends the amount
minus the 3% fee. Each payout is claimed before sending, so it can never go out twice, and a timeout stays "Sending" until
"Check status" asks the provider. Set `AUTO_PAYOUT=true` to send without a click (only up to `AUTO_PAYOUT_MAX_NAIRA`,
default 500,000, and never with an open dispute). Failed payouts are never retried by themselves.
In the provider dashboard: add the same webhook URLs and subscribe to transfer events; Paystack also needs "Confirm
transfers before sending" (OTP) turned off and a funded balance. Card payments can be refunded to the card from the admin
page; bank-transfer refunds stay manual. Test with a small deal in test mode before using live keys.


## Rental payments

When any payment method is set up, equipment rentals are paid through AgriFlow too:

1. The owner approves a booking (they must have bank details saved). The renter then has up to 48 hours to pay by card (Paystack/Flutterwave) or bank transfer.
2. AgriFlow holds the money. Unpaid bookings are cancelled automatically when the time runs out.
3. The owner is paid (minus 3%) when the renter taps "Confirm rental went fine", or automatically `RENTAL_AUTO_RELEASE_DAYS` (default 3) days after the rental ends.
4. If the renter reports a problem, the payout is frozen until an admin resolves it (release to owner or refund to renter) in the admin Disputes page.
5. Cancelling a paid booking (owner anytime, renter at least 24h before start) queues a refund. Card refunds are automatic; bank-transfer refunds are manual.

Payouts reuse the same admin Payouts page and `PAYOUT_PROVIDER` / `AUTO_PAYOUT` settings as crop deals. With no payment method configured, rentals work as before (pay the owner directly).

## Price alerts, near-me search and buyer requests

Price alerts (Prices screen): "tell me when maize goes below/above ₦X". They are checked whenever a new listing for that
crop is posted, fire once, then switch off (10 active alerts per person). Sellers can add an optional map pin when listing
produce; it is rounded to about 1 km, and buyers can sort by "Near me" (listings without a pin appear last).
Buyer requests: buyers post what they need; verified farmers reply with a price and the buyer sees their phone number
to call. Requests close after 30 days, 5 open per buyer.

## Languages

English, Hausa, Yoruba and Igbo. Pick one in Profile or on the login screen; it is remembered on the phone. The main screens
(navigation, market, deals, machinery, sell, profile menu, login) are translated. Anything not yet translated shows in
English. To add a string, wrap it as `t('English text')` and add it to `apps/mobile-farmer/src/i18n.tsx`.
**The translations are a first draft: have native speakers review them before launch.**

## Delivery, dashboard and support

After payment the seller can set a delivery date and tap "Mark as delivered". The buyer gets a reminder after 48 hours and
the deal is confirmed automatically `DELIVERY_AUTO_CONFIRM_DAYS` (default 5) days after delivery unless the buyer confirms
or reports a problem. Auto-confirming only queues the payout; an admin still sends the money. Bank-transfer buyers can
attach a receipt photo (needs the Cloudinary variables). Users can message support from Profile > Help & support; admins
reply from the Support page. The Terms and Privacy texts are plain-language drafts: have a lawyer review them.

## Negotiation, chat and search

Buyers can offer the asking price or any price from 30% of it up to it. The seller (or, after a counter, the buyer) can
accept, counter or decline; the person who made the current price can withdraw it. Accepting starts the payment window.
Each deal has a private buyer/seller chat (500 characters per message, 200 per deal). The marketplace can be sorted by
price and filtered by price range and verified sellers.

## Machinery booking

Renters request equipment from a start date and a number of hours, days or weeks. The owner approves or declines (approving
automatically declines clashing requests). Confirmed dates are shown to other renters. Rental payments are agreed directly
between renter and owner; AgriFlow does not hold them yet.
