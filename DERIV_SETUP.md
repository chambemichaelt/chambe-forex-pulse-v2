# Deriv OAuth setup

## Production app
- Deriv app: Chambe Forex Pulse
- App ID: 34yYmvMto9OabbxhKj2Rz
- App type: OAuth
- Production URL: https://chambe-forex-pulse-v2-dsk7.vercel.app
- Exact callback: https://chambe-forex-pulse-v2-dsk7.vercel.app/api/deriv/callback

The callback must match one of the Redirect URLs registered in the Deriv developer dashboard exactly. The OAuth application already contains this callback.

## Required scopes
The application registration must allow:
- trade
- account_manage

The login flow requests only these scopes. Application insights is not needed to authorize customer trading accounts. Do not request payment scope; Forex Pulse must not initiate deposits or withdrawals.

## Vercel environment
Set these values on the production Vercel project chambe-forex-pulse-v2-dsk7:

- DERIV_APP_ID=34yYmvMto9OabbxhKj2Rz
- NEXT_PUBLIC_DERIV_APP_ID=34yYmvMto9OabbxhKj2Rz
- NEXT_PUBLIC_APP_URL=https://chambe-forex-pulse-v2-dsk7.vercel.app
- NEXT_PUBLIC_DERIV_REDIRECT_URI=https://chambe-forex-pulse-v2-dsk7.vercel.app/api/deriv/callback
- DATABASE_URL=<Neon PostgreSQL connection string>
- DERIV_TOKEN_SECRET=<at least 32 random characters>
- OWNER_DERIV_ACCOUNT_ID=<owner Deriv account ID>

Never expose DATABASE_URL or DERIV_TOKEN_SECRET to browser code. Do not use a NEXT_PUBLIC_ prefix for secrets.

## Customer connection
1. Customer creates a Forex Pulse profile.
2. Customer chooses Connect Deriv.
3. Forex Pulse redirects to Deriv OAuth using Authorization Code + PKCE and a unique state.
4. Deriv authenticates the customer and displays the requested consent.
5. Deriv redirects to the exact callback URI.
6. The backend validates state, exchanges the code using the PKCE verifier, retrieves the customer's Deriv account, and stores the token server-side.
7. The token is associated with the Forex Pulse user ID, not used as the user ID.

Deriv third-party OAuth tokens expire and Deriv does not issue refresh tokens. When a token expires or returns 401, require the customer to reconnect; do not attempt refresh_token grant.

## Multi-account and safety rules
- Each customer account is linked to its own Forex Pulse user and Deriv account ID.
- Do not share tokens between customers.
- A broadcaster can only target followers explicitly linked to that broadcaster.
- A follower must be able to pause or disconnect.
- Never send an order to every active account globally.
- Do not enable real-money execution until the current WebSocket trading flow, risk limits, duplicate protection, per-account consent, and demo tests pass.
- Forex Pulse does not request payment scope and does not withdraw or transfer customer funds.

## Testing checklist
- [ ] Vercel production environment variables are configured.
- [ ] Build and deployment succeed.
- [ ] A new customer can register.
- [ ] OAuth redirects to Deriv and returns to the registered callback.
- [ ] The returned state is validated and token exchange succeeds.
- [ ] The customer account is saved against the correct Forex Pulse user.
- [ ] The customer can log out and reconnect.
- [ ] A second customer can connect without seeing or replacing the first customer's account.
- [ ] Demo-only end-to-end trading and emergency stop tests pass before enabling live execution.
