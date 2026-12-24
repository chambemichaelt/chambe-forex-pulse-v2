# Forex Pulse — current deployment instructions

The previous deployment checklist described obsolete OAuth scopes, deprecated trade endpoints, and live copy-trading behavior that is not enabled. Use this guide instead.

## Production settings

- App URL: https://chambe-forex-pulse-v2-dsk7.vercel.app
- Deriv OAuth App ID: 34yYmvMto9OabbxhKj2Rz
- Exact callback: https://chambe-forex-pulse-v2-dsk7.vercel.app/api/deriv/callback
- GitHub repository: chambemichaelt/chambe-forex-pulse-v2

Required Vercel environment variables:
- DERIV_APP_ID
- NEXT_PUBLIC_DERIV_APP_ID
- NEXT_PUBLIC_APP_URL
- NEXT_PUBLIC_DERIV_REDIRECT_URI
- DATABASE_URL
- DERIV_TOKEN_SECRET (unique random value, at least 32 characters)
- OWNER_DERIV_ACCOUNT_ID (the owner Deriv account ID)
- OWNER_EMAIL (the email for the Forex Pulse owner profile)
- OWNER_NAME (defaults to Michael T Chambe)

For PAT onboarding, configure DERIV_PAT_APP_ID with the ID of the separate Deriv PAT app. Do not copy secret values into GitHub.

## Initialize the database

From a trusted machine with Node.js installed and DATABASE_URL set:

```powershell
npm install
node scripts/setup-trading-schema.mjs
```

Back up an existing production database before applying schema changes.

## Connect a customer

1. Customer registers with a name, email, and either broadcaster or follower role.
2. A follower supplies the broadcaster's Forex Pulse ID.
3. Customer connects Deriv through OAuth (recommended) or PAT.
4. OAuth uses Authorization Code + PKCE and the callback validates state before exchanging the code on the server.
5. Every active Deriv Options account returned by Deriv is linked to that Forex Pulse profile.
6. The customer can inspect their linked accounts at GET /api/deriv/accounts.

Deriv OAuth does not issue refresh tokens. Reconnect the account after expiry or an API 401.

## Trading status

Live trade broadcasting is currently disabled. Do not follow old instructions to send a real-money trade or follower sync request. The old route was based on obsolete endpoints and used a session token that is now intentionally removed.

The replacement execution engine must be implemented and verified against Deriv's current API before any real-money execution is enabled. Required gates include account-specific selection, independent customer authorization, demo testing, risk limits, duplicate protection, per-customer pause/disconnect, global emergency stop, and correct per-account trade/commission records.

## API smoke checks

- GET /api/health — deployment health
- GET /api/deriv/accounts — requires a logged-in customer and lists only that customer's accounts
- GET /api/followers/list — requires an owner or broadcaster session
- POST /api/trade/broadcast — deliberately returns 423 while live execution is disabled
- POST /api/followers/sync — accepts only dryRun=true and never sends orders

Do not describe a successful health response as proof that OAuth, database persistence, or trading has passed.
