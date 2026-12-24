# Deriv connection and demo execution setup

## Registered applications

OAuth customer connection:
- App name: Chambe Forex Pulse
- App ID: 34yYmvMto9OabbxhKj2Rz
- Callback: https://chambe-forex-pulse-v2-dsk7.vercel.app/api/deriv/callback
- Scope requested by the login flow: trade

PAT application:
- App ID: 34BUeZOMUdRe2DRWNrGkt
- Vercel variable: DERIV_PAT_APP_ID

The OAuth callback must exactly match the Redirect URL registered in the Deriv dashboard.

## Vercel variables

- DERIV_APP_ID=34yYmvMto9OabbxhKj2Rz
- NEXT_PUBLIC_DERIV_APP_ID=34yYmvMto9OabbxhKj2Rz
- DERIV_PAT_APP_ID=34BUeZOMUdRe2DRWNrGkt
- NEXT_PUBLIC_APP_URL=https://chambe-forex-pulse-v2-dsk7.vercel.app
- NEXT_PUBLIC_DERIV_REDIRECT_URI=https://chambe-forex-pulse-v2-dsk7.vercel.app/api/deriv/callback
- DATABASE_URL=<Neon PostgreSQL connection string>
- DERIV_TOKEN_SECRET=<unique random secret, at least 32 characters>
- OWNER_DERIV_ACCOUNT_ID=<owner Deriv account ID>
- OWNER_EMAIL=<owner profile email>
- OWNER_NAME=Michael T Chambe

Never expose DATABASE_URL, DERIV_TOKEN_SECRET, OAuth tokens, or PATs in browser code or NEXT_PUBLIC variables.

## OAuth customer flow

1. Customer creates a Forex Pulse profile.
2. Customer selects Connect Deriv.
3. Forex Pulse redirects to Deriv OAuth using Authorization Code + PKCE and a unique state.
4. Deriv authenticates the customer and asks for the requested consent.
5. Deriv redirects to the exact callback.
6. Backend validates state, exchanges the authorization code, retrieves all active Options accounts, and encrypts the token server-side.
7. Each account is linked to the customer's Forex Pulse profile and can be selected independently.

Deriv third-party OAuth access tokens expire and no refresh token is issued. Require a new OAuth connection after expiry or 401.

## PAT customer flow

1. Customer creates a Forex Pulse profile.
2. Customer creates a Deriv Personal Access Token with the trade scope.
3. Customer pastes the PAT into the secure connection form.
4. Backend validates it against the Options accounts endpoint using DERIV_PAT_APP_ID and encrypts it server-side.
5. Every active account visible to the PAT is linked to the same Forex Pulse profile.

Never log or return PATs to the browser after submission.

## Demo copy execution

The Preview environment has the demo execution switch enabled; Production and Development keep it disabled.

- Customer enables demo copy separately for each demo account.
- A broadcaster can target only their own enabled demo accounts and their explicitly linked, enabled follower accounts.
- PAT accounts use Deriv's Bulk Purchase Beta endpoint, with a maximum of 100 PAT/account pairs per request.
- OAuth accounts use POST /trading/v1/options/accounts/{accountId}/otp and the authenticated demo WebSocket URL returned by Deriv.
- The app verifies the account is demo before submission and rejects a WebSocket URL that points to the real endpoint.
- Default cap: 1.00 account-currency unit per trade, 5.00 account-currency units reserved per Harare calendar day, and one open Forex Pulse-managed contract per account.
- Unique signal IDs prevent duplicate submissions. Failed orders release daily stake reservations.
- If a purchase response is lost, the app checks the Deriv account statement against app ID, amount, symbol, direction, and time before deciding whether the order exists. Unresolved results remain pending and block further orders for that account; the engine never blindly retries.
- The dashboard reconciles pending purchases and contract status approximately once per minute.

The daily stake cap is not a guaranteed loss limit and does not include trades placed outside Forex Pulse. Commission settlement and real-money execution remain separate, disabled work.

## Safety rules

- Never share customer tokens between profiles.
- Never route an order to every active account globally.
- Broadcasters can pause only their own follower relationship.
- Customers can disconnect their own Deriv account.
- No payment scope is requested; Forex Pulse does not initiate deposits, withdrawals, or transfers.
- Do not enable real-money trading. The production kill switch must remain false until a separate live-execution review and acceptance process is completed.

## Acceptance checklist

- [ ] Vercel Preview build succeeds.
- [ ] Owner account ID and owner email are configured in Preview.
- [ ] A new customer can register and connect OAuth.
- [ ] A customer can connect multiple Deriv demo accounts.
- [ ] A second customer can connect without seeing the first customer's accounts.
- [ ] Customer can enable and disable demo copy per account.
- [ ] A broadcaster can execute a demo signal to their own opted-in account.
- [ ] A broadcaster can execute to an opted-in follower account.
- [ ] PAT bulk purchase returns individual per-account results.
- [ ] OAuth WebSocket purchases return contract IDs.
- [ ] Duplicate signal IDs do not duplicate purchases.
- [ ] Daily stake caps and open-position blocking work.
- [ ] Contract reconciliation updates closed demo contracts.
- [ ] Real accounts are rejected.
- [ ] Production kill switch remains false.
