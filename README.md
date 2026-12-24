# Chambe Forex Pulse

Multi-customer Deriv account connection and demo copy-trading platform.

## Stack
- Next.js 16.5.3 / React 19.2.3
- Neon PostgreSQL
- Deriv OAuth 2.0 Authorization Code + PKCE
- Deriv REST API for account authorization, OTP, and PAT bulk purchase
- Deriv authenticated WebSocket API for OAuth demo execution

## Production configuration
See .env.example, DERIV_SETUP.md, and DEPLOYMENT.md.
Production OAuth callback:
https://chambe-forex-pulse-v2-dsk7.vercel.app/api/deriv/callback

Server-only secrets include DATABASE_URL and DERIV_TOKEN_SECRET. Never prefix secrets or customer tokens with NEXT_PUBLIC_.

## Multi-account model
- One Forex Pulse profile can link multiple Deriv Options accounts.
- Each customer authorizes their own accounts through OAuth or PAT.
- Each account token is encrypted at rest and never returned to browser code.
- Broadcaster-to-follower links are explicit and stored in PostgreSQL.
- Customers can select or disconnect their own accounts.
- Customers opt in separately for each demo account.

## Demo execution
- PAT-connected demo accounts use Deriv's Bulk Purchase Beta endpoint (up to 100 account/PAT pairs per request).
- OAuth-connected demo accounts use account-specific OTP and authenticated demo WebSocket connections.
- Only the broadcaster's own opted-in demo accounts and explicitly linked, opted-in follower demo accounts are eligible.
- Per-account max stake is capped at 1.00 account-currency unit and daily reserved stake at 5.00 by default.
- One open Forex Pulse-managed demo contract is allowed per account; the dashboard reconciles contract status periodically.
- Unique signal IDs prevent duplicate submissions.
- Real-money accounts are rejected by the execution engine.

## Safety
Preview demo execution is enabled for testing. Production and Development demo execution remain disabled by a server-side kill switch. Real-money execution, payment operations, and commission settlement are not enabled. Do not switch on production trading without a separate reviewed live-execution implementation and end-to-end acceptance process.
