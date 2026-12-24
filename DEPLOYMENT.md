# Chambe Forex Pulse deployment

## Hosting
- GitHub source: chambemichaelt/chambe-forex-pulse-v2
- Vercel production project: chambe-forex-pulse-v2-dsk7
- Production URL: https://chambe-forex-pulse-v2-dsk7.vercel.app
- Deriv OAuth callback: https://chambe-forex-pulse-v2-dsk7.vercel.app/api/deriv/callback

## Required production variables
Configure on the Vercel project:
- DERIV_APP_ID
- NEXT_PUBLIC_DERIV_APP_ID
- NEXT_PUBLIC_APP_URL
- NEXT_PUBLIC_DERIV_REDIRECT_URI
- DATABASE_URL
- DERIV_TOKEN_SECRET (minimum 32 random characters)
- OWNER_DERIV_ACCOUNT_ID

Use .env.example as the variable-name reference. Keep database and token encryption secrets server-only.

## Deriv application
Use the OAuth application Chambe Forex Pulse, App ID 34yYmvMto9OabbxhKj2Rz. The exact callback must be registered in Deriv. Required scopes are trade and account_manage. Do not request payment scope.

## Deploy process
1. Commit and push reviewed code to the GitHub branch.
2. Let Vercel build a Preview deployment.
3. Inspect build logs and verify the Preview URL.
4. Run OAuth connection tests with a Deriv demo account.
5. Promote to production only after the acceptance tests pass.

## Important production constraints
Deriv OAuth access tokens expire. Deriv does not issue third-party refresh tokens; reconnect the customer when the access token expires or is rejected with 401.
Real-money execution must remain disabled until per-customer account isolation, broadcaster/follower authorization, risk controls, idempotency, emergency stop, and demo end-to-end trading tests have passed.
