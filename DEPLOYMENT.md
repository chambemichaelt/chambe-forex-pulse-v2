# Forex Pulse — safe deployment and acceptance guide

## Production configuration

Production app URL:
https://chambe-forex-pulse-v2-dsk7.vercel.app

Deriv OAuth callback:
https://chambe-forex-pulse-v2-dsk7.vercel.app/api/deriv/callback

Deriv OAuth App ID: 34yYmvMto9OabbxhKj2Rz
Deriv PAT App ID: 34BUeZOMUdRe2DRWNrGkt

Required Vercel environment variables:
- DERIV_APP_ID
- NEXT_PUBLIC_DERIV_APP_ID
- NEXT_PUBLIC_APP_URL
- NEXT_PUBLIC_DERIV_REDIRECT_URI
- DERIV_PAT_APP_ID
- DATABASE_URL
- DERIV_TOKEN_SECRET (unique random value, 32+ characters)
- OWNER_DERIV_ACCOUNT_ID
- OWNER_EMAIL
- OWNER_NAME

Execution kill switch:
- Preview: FOREXPULSE_DEMO_EXECUTION_ENABLED=true
- Production and Development: FOREXPULSE_DEMO_EXECUTION_ENABLED=false

Never expose DATABASE_URL, DERIV_TOKEN_SECRET, OAuth tokens, or PATs through NEXT_PUBLIC variables.

## Database initialization

Run the schema initializer from a trusted environment with DATABASE_URL configured:

```powershell
npm install
node scripts/setup-trading-schema.mjs
```

The initializer creates the user, Deriv account, session, broadcaster-follower, trade, commission, demo execution settings, execution run/order, and daily stake reservation tables. It is safe to re-run because it uses CREATE TABLE IF NOT EXISTS and additive ALTER TABLE statements. Back up production before any schema change.

## Customer connection and multi-account model

1. Customer registers with a Forex Pulse profile.
2. A follower supplies the broadcaster's Forex Pulse ID.
3. Customer connects Deriv through OAuth (recommended) or PAT.
4. Every active Deriv Options account returned by Deriv is linked to the same Forex Pulse profile.
5. Each account has its own encrypted token record and independent selected-account state.
6. Customers can select or disconnect their own accounts.
7. The authenticated GET /api/deriv/accounts endpoint lists account metadata only; it never returns tokens.
8. Each customer must explicitly enable demo copy for each demo account they want to include.

Deriv OAuth access tokens expire and Deriv does not issue refresh tokens. Reconnect after expiry or 401.

## Deriv Options contract families

The execution engine is contract-type driven, not CALL/PUT-only. It accepts the current Deriv proposal-schema contract types, including CALL/PUT (Rise/Fall), HIGHER/LOWER, UPORDOWN, MULTUP/MULTDOWN, VANILLALONGCALL/VANILLALONGPUT, ACCU, TURBOSLONG/TURBOSSHORT, Touch/No Touch, In/Out, Asians, Digits, Tick High/Low, Reset, Run and Expiry contracts.

- GET /api/deriv/contracts?symbol=R_100 reads Deriv's live `contracts_for` catalogue. The symbol catalogue is authoritative for which contracts are offered on each underlying.
- POST /api/trade/broadcast accepts `contractType` and `contractParameters`.
- Contract-specific parameters include barriers, multiplier, cancellation, take-profit/stop-loss limit orders, accumulator growth rate, duration/expiry, selected tick and payout-per-point.
- PAT bulk execution and OAuth WebSocket execution use the same contract parameter model, with account-specific currency and stake.
- Deriv's proposal response remains the final validation of contract availability and required parameters.

## Demo execution workflow

The preview environment can execute demo contracts only. Real-money accounts are rejected by both the account opt-in endpoint and the execution engine.

- PAT-connected accounts use Deriv's Bulk Purchase Beta endpoint, which accepts up to 100 PAT/account pairs per request. PAT tokens must carry trade scope and match their own account.
- OAuth-connected accounts use the account-specific OTP REST endpoint followed by an authenticated Deriv demo WebSocket connection.
- A broadcaster's own enabled demo accounts and only their explicitly linked, enabled follower demo accounts are eligible.
- Customers opt in per account; default is OFF.
- Demo stake per trade is capped at 1.00 account-currency unit; daily reserved stake is capped at 5.00 account-currency units by default. The customer can lower these limits, not raise them above the platform caps.
- One open Forex Pulse-managed demo contract is allowed per account. The dashboard reconciles contract status approximately once per minute.
- A unique signal ID prevents the same broadcaster signal from being purchased twice.
- If a buy response is lost, the engine checks the customer's Deriv statement using app ID, amount, symbol, contract type, and transaction time before deciding whether a purchase happened.
- Unresolved purchase outcomes remain pending and block another order on that account; they are never blindly retried.
- Daily stake reservations are atomic and use the Africa/Harare calendar day.
- Failed orders release their reserved stake.
- Production demo execution remains globally disabled. Do not enable it there until Preview tests pass.

The daily cap is a cap on stake deployed by Forex Pulse, not a guaranteed loss limit. Manual trades outside Forex Pulse are not included in the app's reservation counter.

## Real-money execution

Real-money execution is not implemented or enabled. Do not switch the production kill switch on. Before a live engine is considered, it must pass separate real-account authorization, risk, idempotency, monitoring, emergency-stop, reconciliation, and customer-consent reviews. No deposit, withdrawal, or transfer scope is requested.

The Deriv Bulk Purchase endpoint is Beta and requires per-account PATs. OAuth tokens are not sent to that endpoint.

## API smoke checks

- GET /api/health — deployment health
- GET /api/deriv/accounts — current customer's account list
- GET /api/deriv/execution-settings — per-account demo copy settings
- POST /api/deriv/execution-settings — customer opt-in/settings
- POST /api/trade/broadcast — owner/broadcaster demo-only execution
- POST /api/trade/reconcile — owner/broadcaster demo contract status reconciliation
- GET /api/trade/executions — role-scoped execution history
- GET /api/followers/list — owner/broadcaster follower registry

A successful build or health response is not proof of a successful Deriv OAuth or demo trade. Complete the acceptance tests with at least two separate demo customer profiles before any broader rollout.
