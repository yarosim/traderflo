# Security policy

TraderFlo (https://yarosim.github.io/traderflo/) is a static GitHub Pages site with a Supabase backend (auth + Postgres with row-level security) and a Cloudflare Worker API (`worker/`).

## Reporting a vulnerability
Please report privately via **Security > Report a vulnerability** on this repository (GitHub private vulnerability reporting). Do not open a public issue. We acknowledge within 7 days and aim to fix within 14 days.

## Design notes
- No secrets in this repo. The Supabase *publishable* key in `assets/js/config.js` is public by design; every user table has RLS and plan limits are enforced in the database and the Worker.
- Worker secrets (Stripe key, Stripe webhook secret, billing RPC secret) live only in Cloudflare Worker secrets.
- Stripe webhooks are verified with HMAC-SHA256 via WebCrypto `verify` (constant-time) and a 5-minute tolerance.
- CSP: `script-src 'self'`, no inline scripts or styles, no third-party scripts. Market widgets are TradingView iframes only (`frame-src https://www.tradingview-widget.com`).
- CI: gitleaks (full history), secret-pattern block, CodeQL, lychee, Worker unit tests. Actions pinned to commit SHAs; `permissions: contents: read`.
