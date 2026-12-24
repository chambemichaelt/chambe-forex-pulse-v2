# Forex Pulse — safe deployment and acceptance guide

## Production configuration

Production app URL:
https://chambe-forex-pulse-v2-dsk7.vercel.app

Deriv OAuth callback (must exactly match the registered URL):
https://chambe-forex-pulse-v2-dsk7.vercel.app/api/deriv/callback

Deriv OAuth App ID: 34yYmvMto9OabbxhKj2Rz

Required Vercel environment variables:
- DERIV_APP_ID
- NEXT_PUBLIC_DERIV_APP_ID
- NEXT_PUBLIC_APP_URL
- NEXT_PUBLIC_DERIV_REDIRECT_URI
- DATABASE_URL
- DERIV_TOKEN_SECRET (random secret, 32+ characters)
- OWNER_DERIV_ACCOUNT_ID (the pre-provisioned owner Deriv account ID)

For PAT connections, also configure DERIV_PAT_APP_ID with the PAT application's ID.
Never commit secrets or expose DATABASE_URL, DERIV_TOKEN_SECRET, or Deriv tokens through NEXT_PUBLIC variables.

## Database initialization

Run the schema initializer from a trusted environment with DATABASE_URL configured:

```powershell
npm install
node scripts/setup-trading-schema.mjs
```

The script creates the user, Deriv account, session, broadcaster-follower, trade, and commission tables plus supporting indexes. Back up the database before running schema changes on an existing production database.

The preview environment also needs its own OWNER_DERIV_ACCOUNT_ID and OWNER_EMAIL values before owner onboarding can be tested there.

## Customer connection flow

1. Create a Forex Pulse profile using the registration endpoint.
2. Connect using Deriv OAuth (recommended) or PAT (manual token).
3. OAuth uses Authorization Code + PKCE, validates one-time state, and exchanges the code server-side.
4. All active Deriv Options accounts returned for the authorization are linked to the same Forex Pulse profile.
5. Each account remains separately addressable by its Deriv account ID.
6. Broadcaster/follower links are explicit; broadcasters can pause only their own link to a follower.
7. The authenticated GET /api/deriv/accounts endpoint lists the current user's linked accounts without returning tokens.

Deriv OAuth access tokens expire and no refresh token is issued. Reconnect through OAuth after expiry or 401.

## Execution status and safeguards

Live broadcasting is deliberately disabled in this branch. The previous implementation used deprecated endpoints and attempted to read a token from the session; session tokens are now intentionally blank because secrets belong in encrypted account storage.

Do not enable real-money trading until the replacement execution engine has:
- Verified current Deriv WebSocket/REST contract semantics.
- Selected and validated a specific account for each customer.
- Enforced per-account risk limits and currency/account-type compatibility.
- Implemented idempotency and duplicate-order prevention.
- Implemented per-customer pause/disconnect and a global emergency stop.
- Recorded per-account contract IDs, errors, and commissions accurately.
- Passed demo-account end-to-end tests with multiple independently authorized users.

Deriv's Bulk Purchase API is currently documented as Beta and requires per-account trade-scoped PATs in its request body; do not assume OAuth access tokens can be used as PATs. The app must not silently convert or expose OAuth credentials as PATs.

## Acceptance tests

- [ ] Production build succeeds.
- [ ] Database schema initialization succeeds.
- [ ] Health endpoint responds.
- [ ] Registration rejects duplicate email and invalid broadcaster IDs.
- [ ] OAuth state mismatch is rejected.
- [ ] OAuth code exchange succeeds with the registered callback.
- [ ] A customer with multiple active Deriv accounts sees all linked accounts.
- [ ] A Deriv account already owned by another Forex Pulse profile cannot be hijacked.
- [ ] Broadcasters cannot list or pause accounts outside their own follower links.
- [ ] Session records do not contain access tokens.
- [ ] Account list endpoint never returns tokens.
- [ ] Live execution endpoints remain blocked until all demo acceptance tests pass.
