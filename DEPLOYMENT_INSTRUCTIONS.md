# Forex Pulse — current deployment instructions

## Production settings

- App URL: https://chambe-forex-pulse-v2-dsk7.vercel.app
- OAuth App ID: 34yYmvMto9OabbxhKj2Rz
- PAT App ID: 34BUeZOMUdRe2DRWNrGkt
- OAuth callback: https://chambe-forex-pulse-v2-dsk7.vercel.app/api/deriv/callback
- GitHub repository: chambemichaelt/chambe-forex-pulse-v2

Set DERIV_APP_ID, NEXT_PUBLIC_DERIV_APP_ID, NEXT_PUBLIC_APP_URL, NEXT_PUBLIC_DERIV_REDIRECT_URI, DERIV_PAT_APP_ID, DATABASE_URL, DERIV_TOKEN_SECRET, OWNER_DERIV_ACCOUNT_ID, OWNER_EMAIL, and OWNER_NAME in Vercel. Never commit secrets.

The platform demo kill switch is:
- Preview: FOREXPULSE_DEMO_EXECUTION_ENABLED=true
- Production/Development: FOREXPULSE_DEMO_EXECUTION_ENABLED=false

## Database

From a trusted environment with DATABASE_URL set:

```powershell
npm install
node scripts/setup-trading-schema.mjs
```

This creates the durable customer, account, relationship, execution-settings, execution-run, execution-order, and daily stake reservation tables. The migration is additive and safe to re-run; back up production before schema changes.

## Customer onboarding

1. Customer creates a Forex Pulse profile.
2. A follower enters the broadcaster's Forex Pulse ID.
3. Customer connects Deriv using OAuth or PAT.
4. All active Deriv Options accounts are linked to the profile.
5. Customer can switch or disconnect their own accounts.
6. Customer must enable demo copy individually for each demo account.

OAuth tokens expire and do not have refresh tokens; customers must reconnect after expiry or 401.

## Deriv Options contract coverage

The engine supports contract types beyond CALL/PUT: Rise/Fall, Higher/Lower, Multipliers, Vanilla Long Call/Put, Accumulators, Turbos, Touch/No Touch, In/Out, Asians, Digits, Tick High/Low, Reset, Run and Expiry contracts. Use `GET /api/deriv/contracts?symbol=<SYMBOL>` to discover the contracts Deriv currently offers for each underlying. Broadcast using `contractType` plus the contract-specific `contractParameters` object. Deriv's proposal response validates required parameters and market availability.

## Demo execution

The Preview environment supports demo-only copy execution:
- PAT accounts use Deriv Bulk Purchase Beta (up to 100 PAT/account pairs per request).
- OAuth accounts use a per-account OTP and authenticated demo WebSocket.
- Only enabled demo accounts owned by the broadcaster or explicitly linked followers can receive a signal.
- Max stake per trade is 1.00 account-currency unit and daily reserved stake is 5.00 by default.
- One open Forex Pulse-managed demo contract per account.
- Unique signal IDs prevent duplicate submissions.
- If a buy response is lost, the engine checks the account statement before retrying; unresolved outcomes remain pending and block another order on that account.
- Dashboard reconciles pending purchases and demo contracts approximately once per minute.

Real-money accounts are rejected in code. Production demo execution is disabled by the server-side kill switch. Do not turn it on.

## API smoke checks

- GET /api/health
- GET /api/deriv/accounts
- GET /api/deriv/execution-settings
- POST /api/deriv/execution-settings
- POST /api/trade/broadcast (demo only; owner/broadcaster)
- POST /api/trade/reconcile
- GET /api/trade/executions
- GET /api/followers/list

A successful build does not prove OAuth, account isolation, or live API execution. Test at least two separate demo customer profiles before rollout.
