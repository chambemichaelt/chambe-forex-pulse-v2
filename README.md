# Chambe Forex Pulse

Multi-customer Deriv account connection and copy-trading platform.

## Stack
- Next.js 15.5.31 / React 19.2.3
- Neon PostgreSQL
- Deriv OAuth 2.0 Authorization Code + PKCE
- Deriv REST API for account authorization and OTP
- Deriv WebSocket API for live trading and account updates

## Production configuration
See .env.example and DERIV_SETUP.md.
The production OAuth callback is:
https://chambe-forex-pulse-v2-dsk7.vercel.app/api/deriv/callback

Set DATABASE_URL, DERIV_TOKEN_SECRET (at least 32 random characters), DERIV_APP_ID, NEXT_PUBLIC_APP_URL, and NEXT_PUBLIC_DERIV_REDIRECT_URI in Vercel. Server secrets must never use the NEXT_PUBLIC_ prefix.

## Account model
- One Forex Pulse profile can link multiple Deriv accounts.
- Each customer authorizes their own account through Deriv OAuth.
- Deriv credentials are stored server-side, encrypted at rest, and never sent to browser code.
- Broadcaster-to-follower links are explicit and stored in PostgreSQL.
- Each linked account can be paused or disconnected independently.

## Safety
Live trading must remain disabled until OAuth, per-account permissions, account isolation, risk limits, duplicate protection, and demo-account end-to-end tests pass. Never use customer tokens for an account other than the one that authorized them.
