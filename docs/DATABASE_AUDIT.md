# AgriFlow database integrity audit

Date: 31 Dec 2026 · Scope: live Neon database (read-only queries: structure and aggregate counts only), `schema.prisma`, all 16 migrations, and every code path that writes data.
Nothing was changed in the database and no migration was run. No personal data appears in this report. The live data is small and early (9 accounts, 7 deals, 0 payments, 0 rentals), so **most risks are about what will happen at scale and with real money, not damage that already exists.**

---

## 1. Structure and relationships

18 tables. Money flows: `Farmer` (also acts as buyer through a mirror `Buyer` row with the same id) → `Product` → `Transaction` (deal, with payment / settlement / dispute state in the same row) → `Payment` (one deal can have several attempts) → payout. Rentals: `Equipment` → `EquipmentBooking` (same payment/settlement/dispute columns) → `Payment` (kind `BOOKING`, whose `transactionId` column holds a booking id). Supporting: `Rating`, `DealMessage`, `Notification`, `PriceAlert`, `BuyRequest` → `BuyRequestReply`, `SupportTicket`, `AdminAuditLog`, `PasswordResetToken`, `PhoneVerification`, `MarketPrice`.

What the live database actually enforces:
- **7 foreign keys** (Product→Farmer, Equipment→Farmer, Notification→Farmer, Transaction→Farmer/Buyer/Product, BuyRequestReply→BuyRequest) and **2 CHECK constraints** (account type, rating 1–5).
- Unique indexes on phone, email, username, payment references, rating-per-deal, reset token hash, one reply per request per farmer, one market price per crop+location.
- Everything else (12 relationships, all status values, all amounts) is enforced only by application code.

Done well (keep it): every money transition uses a guarded `updateMany` ("claim before acting"); card payments apply exactly once; duplicate ratings are blocked by the database; deals can't be deleted from under a payment (`RESTRICT`); every migration is recorded as applied.

---

## 2. Confirmed findings

"Evidence" says how each was proven. Severity reflects impact once real money flows.

### C1 · HIGH · One product can be reserved by two buyers at once
- **What can go wrong:** two accept actions at the same moment (seller accepts offer A while a buyer accepts a counter on offer B, or a double tap) both succeed. Two buyers then hold an "awaiting payment" deal for the same goods and both can pay. One must be refunded.
- **Why:** `acceptOffer` reads `product.status === 'AVAILABLE'`, later writes `product.update(RESERVED)` without re-checking, and the deal update does not require it to still be `PENDING`. Default Postgres isolation lets both transactions pass the check. The database has no rule limiting a product to one open deal.
- **Evidence:** `product.service.ts` `acceptOffer`; no unique index on `Transaction.productId`. Live data: 0 products with two open deals.
- **Fix:** in code, `product.updateMany({ where: { id, status: 'AVAILABLE' } })` and fail if `count !== 1`, and make the deal update conditional on `PENDING`; in the database, a partial unique index (section 6, step 5).

### C2 · HIGH · Listing creation trusts the phone app completely
- **What can go wrong:** anyone with an account can call the API directly and create a listing with price 0 or negative, quantity −5, a huge description, empty crop, or "images" pointing at any website.
- **Why:** `ProductService.create` copies `crop`, `quantity`, `price`, `unit`, `location`, `images` from the request body straight into the database. Only the mobile form validates. (Equipment, bookings, requests and alerts do validate on the server.)
- **Evidence:** `product.service.ts` `create`; controller passes `body` as is. Live: 0 rows with price or quantity ≤ 0, so the app form has protected it so far.
- **Fix:** server validation (trim and length-limit text, numeric ranges, unit from the allowed list, at most 5 images and only your own Cloudinary URLs) plus CHECK constraints `price > 0`, `quantity > 0`.

### C3 · HIGH · Admin "delete account" can orphan paid rentals
- **What can go wrong:** deleting a user (or their equipment) who has rental bookings leaves booking rows pointing at nothing, including bookings with money held or a payout pending.
- **Why:** `deleteUser` only checks for crop deals; it deletes the user's equipment and never looks at `EquipmentBooking`. Bookings and rental payments have **no foreign keys**, so the database does not stop it.
- **Evidence:** `admin.service.ts` `deleteUser`; constraint list shows no FK on `EquipmentBooking` or `Payment`. Live: 0 bookings, nothing orphaned yet.
- **Fix:** block deletion when the user has any booking (as for deals) and add `RESTRICT` foreign keys.

### C4 · MEDIUM · Equipment can be double-booked
- **What can go wrong:** the owner approves two overlapping requests at once (two devices, double tap); both succeed. Two renters pay for the same dates.
- **Why:** `approve` checks for overlapping approved bookings, then updates in a separate statement that only checks this booking is still `REQUESTED`.
- **Evidence:** `bookings.service.ts` `approve`; no constraint on `EquipmentBooking`. Live: 0 overlaps.
- **Fix:** a Postgres exclusion constraint on (equipment, date range) for approved bookings (step 6), or lock the equipment row inside a transaction.

### C5 · MEDIUM · Messages are sent from inside database transactions
- **What can go wrong:** the buyer is texted "your offer was accepted" and then the database rolls back (a slow SMS call can exceed the 5-second transaction limit). Also in-app notifications are written on a separate connection, so they can survive a rollback.
- **Why:** `acceptOffer` calls `sms.sendSms` and `notifications.create` (normal connection, not `tx`) inside `$transaction`.
- **Fix:** collect the messages, commit, then send them (the payment code already does this correctly).

### C6 · MEDIUM · Multi-step operations that can partly succeed
- `completeTransaction` marks the deal `COMPLETED` (guarded), then updates the product to `SOLD` in a **separate** call. A failure in between leaves a completed deal with a product stuck in its old status. Use one transaction.
- `removeListing` / `markAsSold` change the product but leave any `PENDING` offers open forever. Close them in the same transaction.
- `markAsSold` and `acceptOffer` can race (same root cause as C1).

### C7 · MEDIUM · One stuck deal from a retired code path
- **What it is:** one live deal is `LOCKED` ("money held") but `UNPAID` with no payment record, and its product is `PENDING_DELIVERY`. It can never complete (needs `PAID`), never be cancelled (needs `AWAITING_PAYMENT`) and never expire, so that product is blocked forever.
- **Why:** `transactions/transactions.service.ts` (`commitToBuy`) is an old, unused service that created `LOCKED` deals without payment. It is imported nowhere but would recreate the problem if re-enabled.
- **Evidence:** live query (1 row, created Sept 2026); no imports of the service.
- **Fix:** an admin should cancel that deal and release the product after checking with the two users (a one-off reviewed change, not applied here); delete the dead service.

### C8 · MEDIUM · Money is stored as floating-point numbers
- **What can go wrong:** rounding drift. A 3% fee on ₦1,234.57 is stored as 37.0371; summed fees (the admin revenue figure) can differ from what was actually charged by a few kobo. Deal fees are not rounded when written but rental fees are. Payment amounts are compared with a ₦0.50 tolerance to hide this.
- **Why:** every money column (`totalAmount`, `serviceFee`, `amount`, `price`, `rentalRate`, `maxPrice`, `target`) is `double precision`.
- **Fix (short term):** round every fee to 2 decimals when written, in one shared helper. **Proper fix:** move to `NUMERIC(14,2)` in stages (step 7).

### C9 · MEDIUM · Live database differs from the Prisma schema
- `Product.images` and `Transaction.disputeImages` are **nullable** in the live database but declared required in the schema. Code like `products.flatMap(p => p.images)` crashes on a NULL. Cause: the migrations add them without `NOT NULL`. Live: 0 NULLs, so a latent crash, not an active one.
- The two CHECK constraints exist in migrations but not in `schema.prisma`, so `prisma migrate diff` will always report drift.
- `@prisma/client` and `prisma` are pinned to `latest`, so a fresh install can silently change versions.
- Compared programmatically: every other column, type and nullability matches; all 16 migrations are applied and recorded; no extra or missing tables or columns.

### C10 · MEDIUM · Twelve relationships have no foreign key
`Rating`→Transaction/Farmer/Buyer, `DealMessage`→Transaction/Farmer, `Payment`→Transaction or Booking (shared column), `EquipmentBooking`→Equipment/Farmer×2, `BuyRequest`→Farmer, `BuyRequestReply`→Farmer/Product, `PriceAlert`→Farmer, `PasswordResetToken`→Farmer, `SupportTicket`→Farmer. Today there are **0 orphans** in all of them (counted), so adding the constraints is safe now and will not be later. `AdminAuditLog.adminId` should stay without a FK so history survives.

### C11 · LOW-MEDIUM · Duplicate copy of name and phone in `Buyer`; and a privacy bug in account deletion
`Buyer` mirrors `Farmer.name` and `Farmer.phone`, refreshed only when that user next makes an offer, so later name or number changes can show stale details to the other party. Live: 0 stale rows; 3 accounts have no `Buyer` row (created before dual roles, harmless).
**Bug I introduced and found here:** the new in-app "Delete my account" anonymises `Farmer` but not the `Buyer` copy, so a deleted user's real name and phone would still appear on the other party's deal screen. The fix (one line plus a test) is written but **not merged** (see the note at the end).

### C12 · LOW-MEDIUM · Date and time boundary bugs (rentals)
Dates are stored as 00:00 UTC; Nigeria is UTC+1.
- "Start date cannot be in the past" uses the UTC day, so between 00:00 and 01:00 Lagos time yesterday is still accepted.
- A booking's `endDate` is the **start** of its last day, so automatic payout release ("3 days after the rental ends") fires about a day earlier than described, and the 24-hour cancellation rule counts from 01:00 Lagos on the start day.
- All columns are `timestamp without time zone`: correct only while the database and server stay on UTC (Neon's default; no mismatch found), but nothing enforces it.
- **Fix:** store the last moment of the final day as `endDate`, compute "today" in Africa/Lagos, document UTC storage.

### C13 · LOW · Missing indexes (fine now, slow later)
`Product` and `Transaction` have only primary keys and unique indexes. Queries filter on `Product.status`/`farmerId`, `Transaction.farmerId`/`buyerId`/`productId+status`/`status+paymentDueAt`/`settlementStatus`, `Notification.farmerId`.

### C14 · LOW · Statuses are free text
Every status column accepts any string. Today all values are inside the known sets (checked for products, deals, payments, bookings, KYC, tickets), but a typo in code would be stored silently.

---

## 3. Potential risks (no live evidence yet; depend on configuration or timing)

- **P1 · Takeover of old accounts (high if SMS codes aren't enforced).** Sign-up lets anyone claim an existing account that has no password just by registering with its phone number. 5 such accounts exist; 3 have deal history. If phone-code verification is off or not enforced for this path, a stranger who knows the number can take the account and its history. Fix: require a verified code for claiming, or retire the path and send those users a reset.
- **P2 · Duplicate national ID across accounts.** The "ID already used" check is a read followed by a write on a non-unique index, so two simultaneous submissions can both pass. A farmer re-submitting while an admin approves can overwrite the new status with `PENDING`. Fix: partial unique index on the ID hash; make status changes conditional on the expected current status.
- **P3 · Soft caps that can be exceeded.** "Max 10 alerts", "max 5 open requests", "one pending offer per buyer per product", "one pending request per renter per equipment" are count-then-insert, so fast double taps can add an extra row. Harmless but untidy.
- **P4 · Several payment attempts per deal.** Handled safely today (the later payment is flagged `NEEDS_REFUND`); make sure an admin report surfaces them.
- **P5 · Growth.** Notifications, phone codes, reset tokens and audit logs are never purged.
- **P6 · Audit wording.** Self-deletion is logged with the user's id in the `adminId` column.
- **P7 · No status history** and no `updatedAt`/`completedAt` on deals or products, so "when did this deal complete?" can't be answered from the database.

---

## 4. Duplicate, orphaned and inconsistent data (live results)

| Check | Result |
|---|---|
| Orphaned rows in 15 relationships | 0 |
| Duplicate phone / email / username (case and format-insensitive) | 0 |
| Duplicate ID numbers | 0 |
| Products with two open deals | 0 |
| Deals with two successful payments | 0 |
| Overlapping approved bookings | 0 |
| Zero/negative amounts, wrong fee, booking end before start | 0 |
| Paid without paid-at date; paid-out without settled date; completed but unpaid | 0 |
| Payment amount ≠ deal amount | 0 |
| Ratings not matching their deal's parties, or on unfinished deals | 0 |
| Products reserved with no open deal | 0 |
| Deal stuck in `LOCKED` + `UNPAID` (legacy) | **1** (C7) |
| Passwordless legacy accounts | **5** (P1) |
| Accounts without a `Buyer` row | 3 (harmless) |
| Products marked sold with no recorded sale | 2 (made with "Mark as sold"; intended, but SOLD doesn't always mean a recorded sale) |

Deletion behaviour: listings are hard-deleted only when they have no deals, otherwise marked `REMOVED`; users with deals can't be hard-deleted by an admin; self-service deletion anonymises; notifications and tokens are hard-deleted with the user. Rentals are not covered (C3).

---

## 5. Impact on real users and business

- Overselling or double-renting means a refund, a disappointed customer and admin time (C1, C4).
- Bad listings (C2) distort prices and alerts and can break screens.
- Deleting an account with rentals loses the trail needed to pay or refund someone (C3).
- Fee rounding (C8) makes your revenue report differ slightly from your provider statements.
- A user can be told something that didn't happen (C5).

---

## 6. Prioritised fixes and safe migration plan

**Rules for every database change:** create a Neon branch as a backup first; run the check query and confirm 0 violating rows; apply on the branch first; add constraints `NOT VALID` then `VALIDATE` so nothing locks; create indexes `CONCURRENTLY` as a manual SQL file (not inside Prisma's transaction); keep each change additive and reversible (dropping the constraint undoes it).

**Code fixes first (no migration):** C1 (conditional updates), C2 validation, C3 delete guard, C5/C6 transaction and message ordering, C8 fee rounding helper, C12 date handling, P1 claim path, P2 conditional updates, delete the dead service (C7), the Buyer-copy privacy fix (C11).

| Step | Change | Check first (must return 0) |
|---|---|---|
| 1 | `UPDATE "Product" SET images='{}' WHERE images IS NULL;` then `ALTER COLUMN images SET NOT NULL` (same for `Transaction.disputeImages`) | NULL counts |
| 2 | CHECKs (`NOT VALID` then `VALIDATE`): `Product(price>0, quantity>0)`, `Transaction(totalAmount>0, serviceFee>=0)`, `EquipmentBooking(units>0, totalAmount>0, endDate>=startDate)`, `Equipment(rentalRate>0)`, `Payment(amount>0)` | violating-row counts (all 0 today) |
| 3 | Foreign keys `ON DELETE RESTRICT`, `NOT VALID` then `VALIDATE`: Rating, DealMessage, EquipmentBooking, BuyRequest, BuyRequestReply, PriceAlert, PasswordResetToken, SupportTicket. Leave `Payment` (shared id column; add a `bookingId` column later) and `AdminAuditLog` without FKs | orphan counts (all 0 today) |
| 4 | Indexes: `Product(status, createdAt)`, `Product(farmerId)`, `Transaction(farmerId)`, `(buyerId)`, `(productId, status)`, `(status, paymentDueAt)`, `(settlementStatus)`, `Notification(farmerId, createdAt)` | none |
| 5 | `CREATE UNIQUE INDEX CONCURRENTLY "Transaction_one_open_per_product" ON "Transaction"("productId") WHERE status IN ('AWAITING_PAYMENT','LOCKED');` and a partial unique index on `Farmer("kycNinHash")` for `PENDING`/`VERIFIED` | products with two open deals; duplicate hashes (0 and 0 today). **Resolve the stuck LOCKED deal (C7) first or it holds its product's slot.** |
| 6 | `CREATE EXTENSION IF NOT EXISTS btree_gist;` then an `EXCLUDE USING gist ("equipmentId" WITH =, tsrange("startDate","endDate",'[]') WITH &&) WHERE (status = 'APPROVED')` constraint on `EquipmentBooking` | overlapping approved bookings (0 today) |
| 7 | Money to exact numbers: add `NUMERIC(14,2)` columns next to the old ones, write both, backfill, switch reads, drop the old columns one release later | staged; needs a quiet window |
| 8 | Status values: `CHECK (status IN (...))` per table once the lists are final | distinct status values |
| 9 | Pin `prisma` and `@prisma/client` versions; add the CHECKs to the schema notes so drift is visible | n/a |

Add every step as a **new** migration file (never edit old ones) and record it in `_prisma_migrations`, as was done for earlier ones.

---

## 7. Tests to add so these never come back

1. **Concurrent accept:** two simultaneous `acceptOffer` calls on different offers for one product → exactly one succeeds, product reserved once.
2. **Accept vs mark-sold race:** run together → never ends `SOLD` with an `AWAITING_PAYMENT` deal.
3. **Double approve:** two overlapping booking requests approved together → exactly one `APPROVED`.
4. **Listing validation:** price 0, −1, "abc", 1e12; quantity 0; empty crop; 20 images; an image URL from another site → all rejected with 400.
5. **Delete guards:** admin delete of a user with a booking, or self-delete with a booking in progress → refused; self-delete anonymises `Farmer` **and** `Buyer`; the other party's deal view shows "Deleted user".
6. **Completion atomicity:** simulate failure after the deal update in `completeTransaction` → neither deal nor product changes.
7. **Message ordering:** SMS provider throws or is slow during accept → deal state is correct and no notification exists for a rolled-back action.
8. **Fees:** for amounts like 1234.57, 0.01, 999999.99 the stored fee has at most 2 decimals and `total − fee` equals the payout.
9. **Boundaries:** a start date of "yesterday in Lagos" at 00:30 Lagos is rejected; auto-release happens N full days after the last rental day ends (fake clock).
10. **Migration tests (CI already applies all migrations to a clean Postgres):** after each new migration, insert a violating row and assert it is rejected (negative price, orphan rating, second open deal for a product, overlapping booking, duplicate ID hash).
11. **Schema drift check in CI:** `prisma migrate diff` from migrations to schema must report nothing.
12. **Legacy claim:** claiming a passwordless account without a valid phone code → rejected.
13. **Nightly integrity query:** the orphan / duplicate / inconsistency counts from section 4 as a SQL file; any non-zero result fails loudly.

## Status after the fixes (2026-12-31)

Applied to the live database and merged: `202612310001_integrity_constraints` (CHECKs, 14 foreign keys, indexes, one open deal per product, no overlapping approved bookings, one live KYC ID), `202612310002_status_checks` (valid status values for Product, settlement, dispute and KYC), `202612310003_money_two_decimals` (money columns hold at most 2 decimals). Prisma packages are pinned. `packages/database/tests/constraints.sql` runs in CI and fails if any of these rules stops rejecting bad data.

Deliberately not done: converting money columns to `NUMERIC(14,2)` / Prisma `Decimal`. The 2-decimal CHECK gives the same protection without changing every amount in the API and apps to a string-serialised type. Revisit if amounts ever need more than ~15 significant digits. Transaction.status / paymentStatus and other free-text statuses are not yet locked (too many code paths to confirm safely); the legacy stuck LOCKED+UNPAID deal still needs a human decision.
