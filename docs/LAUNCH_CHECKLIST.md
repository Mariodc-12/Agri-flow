# AgriFlow launch checklist (status as of 31 Dec 2026)

Legend: ✅ done in code · 🟡 partly done / needs a decision · 🔑 needs the owner (accounts, keys, lawyer) · ❌ not done

## Security
| # | Item | Status | Notes |
|---|------|--------|-------|
| 1 | Authentication | ✅ | Email/username/phone + password, phone OTP, JWT. Login is rate limited and uses a dummy hash so timing does not reveal whether an account exists. |
| 2 | Authorization | ✅ | Global JWT guard; identity always comes from the token, never the request body. Owners-only checks on deals, bookings, listings. |
| 3 | Role-based access control | ✅ | Admin routes check `isAdmin` in the service layer; admins can't suspend/delete other admins; every admin action is audit-logged. Roles are simple (user / admin). |
| 4 | API security | ✅ | Helmet security headers, CORS allow-list, body-size limit, global + per-route throttling, 401/403 enforced (e2e tested). |
| 5 | Input validation | 🟡 | Every endpoint validates by hand in the service (types, ranges, lengths, enums, image ownership). There is no central schema (DTO) layer; adding one is a larger refactor. |
| 6 | SQL injection protection | ✅ | Prisma only; no raw SQL with user input (one fixed `SELECT 1` in the health check). |
| 7 | XSS protection | ✅ | React escapes output; no `innerHTML` / `dangerouslySetInnerHTML` anywhere. User text is never rendered as HTML. A strict Content-Security-Policy for the web app is not set yet (could break the Expo bundle; test first). |
| 8 | CSRF protection | ✅ (n/a) | Auth is a bearer token in a header, not a cookie, so browsers never attach it automatically. |
| 9 | CORS configuration | ✅ | Allow-list from `CORS_ORIGINS`, else the site in `PAYMENT_RETURN_URL`. Closed to other sites in production. Set `CORS_ORIGINS` when you add a custom domain. |
| 10 | Rate limiting | ✅ | 120 req/min per IP globally; 5–30/min on login, OTP, payments, uploads, support, admin. Free Render keeps counters in memory (reset on restart). |
| 11 | Secret management | ✅ / 🔑 | No secrets in the repo (`.env*` ignored, history scanned for key patterns). Secrets live only in Render/Vercel dashboards. Rotate the old Termii key. |
| 12 | Environment variables | ✅ | API refuses to start without a strong `JWT_SECRET`; KYC refuses without `KYC_ENCRYPTION_KEY`. All variables documented in README / `.env.example`. |
| 13 | Database permissions | 🔑 | The app uses Neon's owner role. Least privilege (a separate role without DDL rights, migrations run by a different role) is a recommended later step. |
| 14 | Data encryption | ✅ | TLS everywhere; ID numbers AES-256-GCM encrypted at rest; passwords hashed; Neon encrypts disks. Set `KYC_ENCRYPTION_KEY`. |
| 15 | Session management | ✅ | JWT (30 days) with a version number: password change/reset, suspension and account deletion kill existing sessions immediately. |
| 16 | Password hashing | ✅ | bcrypt (cost 10 for sign-up, 12 for changes/resets); minimum 8 characters. |
| 17 | Dependency scanning | ✅ / 🟡 | Dependabot weekly + `npm audit` in CI (report only). Nest core/express updated for the known high issues. Remaining findings are in Expo/Prisma build tooling and need major-version upgrades. |
| 18 | Payment verification | ✅ | Payments are confirmed with the provider server-side, amount and reference are checked, mismatches go to a review state, each payment applies exactly once. |
| 19 | Webhook security | ✅ | Paystack HMAC-SHA512 signature and Flutterwave secret hash verified (constant-time); processing is idempotent. |
| 20 | Error handling | ✅ | Consistent plain-language errors; unexpected errors reported to Sentry (when configured) without request bodies; app shows a recovery screen if a screen crashes. |

## Product quality
| # | Item | Status | Notes |
|---|------|--------|-------|
| 21 | Mobile responsiveness | ✅ | Built for phone widths; layout bugs found by testers fixed (#17, #23). |
| 22 | Cross-browser | 🟡 | Tested in Chromium only. Safari (iPhone) and Firefox should be checked by hand. |
| 23 | Loading states | ✅ | Spinners on lists, forms and payment steps. |
| 24 | Empty states | ✅ | Friendly messages on every list. |
| 25 | Form validation | ✅ | Client messages plus server enforcement. |
| 26 | Accessibility | 🟡 | Labels/roles on main controls, readable contrast, large tap targets. Not audited with a screen reader. |
| 27 | Code optimization | ✅ | Indexed queries, bounded results, no N+1 in listing endpoints (seller badges are batched). |
| 28 | Image optimization | ✅ | Photos are served through Cloudinary as auto-format, auto-quality, width-limited copies. |
| 29 | Lazy loading | 🟡 | Lists render on demand; offscreen `<img>` lazy loading is not available through React Native Web. |
| 30 | Caching | ✅ | Static bundles cached for a year (hashed filenames), icons for a day. API responses are not cached (data changes often). |
| 31 | Database indexing | ✅ | Indexes on all hot lookups (status, owners, references, dates). |
| 32 | Pagination | ✅ | Listings and equipment are capped at 300 per request with `limit`/`offset`; admin lists are capped at 100–200. |
| 33 | SEO | ✅ | Title, description, Open Graph tags, robots.txt (admin hidden). It is a single-page app, so there are no per-listing pages for search engines. |

## Testing and operations
| # | Item | Status | Notes |
|---|------|--------|-------|
| 34 | Unit testing | ✅ | 116 backend tests (auth, payments, payouts, rentals, deals, admin). |
| 35 | Integration testing | ✅ | HTTP-level tests (guards, health, headers) run in CI. Tests against a real database are not set up. |
| 36 | End-to-end testing | 🔑 | Needs a staging environment and real provider test keys; planned for the first live flow test. |
| 37 | Load testing | 🟡 | `scripts/load-test.mjs` is ready. Run it against the live API before launch (the free Render plan will be slow). |
| 38 | Security testing | 🟡 | Code review and automated checks done. An outside penetration test is still recommended before real money. |
| 39 | Database backups | 🔑 | Neon keeps point-in-time history (length depends on plan). See `RUNBOOK.md` for turning on longer retention and taking manual snapshots. |
| 40 | Error logging | 🔑 | Sentry is wired in; add `SENTRY_DSN` on Render to switch it on. |
| 41 | Uptime monitoring | 🔑 | `/health` and `/health/ready` exist; add a free monitor (e.g. UptimeRobot) pinging every 5 minutes, which also stops Render sleeping. |
| 42 | Performance monitoring | 🟡 | Render/Vercel dashboards give basic metrics; Sentry tracing is off. |

## Legal and release
| # | Item | Status | Notes |
|---|------|--------|-------|
| 43 | Privacy policy | 🔑 | Draft is in the app; needs a Nigerian lawyer (NDPA compliance). |
| 44 | Terms of service | 🔑 | Draft is in the app; needs a lawyer. |
| 45 | Account deletion | ✅ | In-app "Delete my account" (password required). Removes personal data; keeps anonymised deal records; blocked while money or a rental is in progress. |
| 46 | HTTPS configuration | ✅ | Render and Vercel serve HTTPS with automatic certificates; HSTS sent by both. |
| 47 | CI/CD pipeline | ✅ | GitHub Actions builds/tests every PR; Render and Vercel deploy `main` automatically. |
| 48 | Staging environment | 🔑 | None yet. Recommended: second Render service + Neon branch. Steps in `RUNBOOK.md`. |
| 49 | Rollback strategy | ✅ | Documented in `RUNBOOK.md` (Render/Vercel one-click rollback; migrations are additive). |
| 50 | Disaster recovery | 🟡 | Plan written in `RUNBOOK.md`; needs a real restore drill once backups are configured. |
