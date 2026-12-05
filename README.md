# Thai Exchange Guide (`thaiexchangeguide.com`)

Currency comparison, nearby Thailand exchange branch finder, rate booking & QR coupon platform built with **React + Vite + Tailwind CSS**, **Cloudflare Pages Functions** (`/functions/api`), **Cloudflare R2**, and **Turso (`@libsql/client/web`)**.

## Routes

- `/` — Instant THB converter (`USD`, `EUR`, `GBP`, `BDT`, `INR`), bank vs. local shop payout comparisons, and ExchangeRate-API cached reference board.
- `/shops` — Area-filtered Thailand exchange booths (`Bangkok`, `Sukhumvit`, `Phuket`, `Pattaya`), optional distance sorting, Google Maps directions, and featured listings.
- `/shops/:slug` — Branch details, fee-inclusive payout breakdown, QR coupon claim, and rate booking submission with one-tap WhatsApp, LINE, and copy booking links.
- `/online` — Online money transfer comparison (e.g. Wise, Remitly, Revolut) with affiliate disclosure and outbound click attribution.
- `/booking/:token` & `/coupon/:token` — Live booking status / rate-lock slip and QR coupon pass.
- `/partner` — Cashier portal using branch selection + branch-specific PIN (`cashier_pin`) for coupon QR/code redemption, rate locking, and visit marking.
- `/admin` — Owner SaaS control center authenticated via `ADMIN_PASSWORD` (`HttpOnly; Secure; SameSite=Strict` HMAC-SHA256 session cookie).

## Environment Variables & Bindings (Cloudflare Pages)

Configure these environment variables / secrets in Cloudflare Pages (**Settings → Environment variables**) and `.dev.vars` for local Wrangler testing, plus the `IMAGES_BUCKET` R2 binding defined in `wrangler.toml`:

| Variable / Binding | Purpose |
| --- | --- |
| `TURSO_DATABASE_URL` | Turso libSQL database URL (`libsql://...` or `https://...`) |
| `TURSO_AUTH_TOKEN` | Turso database auth token |
| `FX_API_KEY` | ExchangeRate-API v6 API key (`https://v6.exchangerate-api.com/v6/${FX_API_KEY}/latest/THB`) |
| `R2_PUBLIC_URL` | Public custom domain or R2 dev URL serving uploaded shop images (e.g., `https://img.thaiexchangeguide.com`) |
| `IMAGES_BUCKET` | Cloudflare R2 bucket binding (`[[r2_buckets]]` in `wrangler.toml`) storing `< 70 KB` WebP shop photos |
| `ADMIN_PASSWORD` | Owner admin console password & HMAC session signing secret |

> No AI keys, Cloudinary keys, Cloudflare Access, Resend, LINE API, or WhatsApp Business tokens are required.

## Database Setup & Migrations

1. Apply `/migrations/0001_initial.sql` to your Turso database (or let the server auto-initialize on first request / click **Initialize/Sync DB** in `/admin`):
   ```bash
   turso db shell <your-db-name> < migrations/0001_initial.sql
   ```
2. Sign in at `/admin` using `ADMIN_PASSWORD` to:
   - Verify/sync schema (`Initialize/Sync DB`)
   - Fetch fresh reference rates (`Sync FX Rates`)
   - Add exchange branches, assign each branch a **Cashier PIN** for `/partner`, and upload compressed `< 70 KB` WebP storefront photos directly into Cloudflare R2 (`shops/<timestamp>-<random>.webp`)
   - Manage cash quotes, coupons, affiliate offers, sponsored listings, and export monthly `Asia/Bangkok` commission reports (CSV).

## Local Development & Verification

```bash
npm install
npm run dev        # Runs Express + Vite dev server
npm test           # Runs domain, FX, R2 upload, auth, concurrency, and isolation tests
npm run build      # Builds production frontend to dist/
```

For full Cloudflare Pages + R2 simulation locally:

```bash
npx wrangler pages dev dist --compatibility-date=2025-01-01
```

## Cloudflare Pages Deployment

1. Push repository to GitHub and connect it to **Cloudflare Pages**.
2. Set build command to `npm run build` and output directory to `dist`.
3. Create an R2 bucket (`thai-exchange-images`) with public domain `R2_PUBLIC_URL` and keep `[[r2_buckets]]` (`binding = "IMAGES_BUCKET"`) in `wrangler.toml` / Cloudflare Pages R2 bindings.
4. Add `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `FX_API_KEY`, `R2_PUBLIC_URL`, and `ADMIN_PASSWORD` in Cloudflare Pages settings.
5. Cloudflare automatically routes `/api/*` requests through `/functions/api/[[path]].ts` and serves SPA routes cleanly on edge infrastructure.
