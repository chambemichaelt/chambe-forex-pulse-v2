import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';

const APP_ID =
  process.env.DERIV_APP_ID || process.env.NEXT_PUBLIC_DERIV_APP_ID || '34yYmvMto9OabbxhKj2Rz';

const APP_URL =
  process.env.NEXT_PUBLIC_APP_URL ||
  'https://chambe-forex-pulse-v2-dsk7.vercel.app';

const REDIRECT_URI =
  process.env.NEXT_PUBLIC_DERIV_REDIRECT_URI ||
  `${APP_URL}/api/deriv/callback`;

function base64Url(buffer: Buffer): string {
  return buffer
    .toString('base64')
    .replace(/\\+/g, '-')
    .replace(/\\//g, '_')
    .replace(/=+$/, '');
}

export async function GET(request: NextRequest) {
  /*
   * OAuth state and PKCE verifier are stored in host-only cookies.
   * Always begin OAuth on the configured canonical app origin so the
   * browser returns to the same host after Deriv consent. Vercel's
   * unique deployment URLs and the stable branch alias are different
   * cookie origins even when they serve the same deployment.
   */
  const canonicalOrigin = new URL(APP_URL).origin;
  if (request.nextUrl.origin !== canonicalOrigin) {
    return NextResponse.redirect(
      new URL('/api/deriv/login', canonicalOrigin),
      307
    );
  }

  const state = base64Url(crypto.randomBytes(32));
  const codeVerifier = base64Url(crypto.randomBytes(32));

  const codeChallenge = base64Url(
    crypto.createHash('sha256').update(codeVerifier).digest()
  );

  const oauthUrl = new URL('https://auth.deriv.com/oauth2/auth');

  oauthUrl.searchParams.set('response_type', 'code');
  oauthUrl.searchParams.set('client_id', APP_ID);
  oauthUrl.searchParams.set('redirect_uri', REDIRECT_URI);
  const allowedScopes = new Set(['trade', 'account_manage', 'application_read', 'payment']);
  const configuredScopes = (process.env.NEXT_PUBLIC_DERIV_OAUTH_SCOPES || 'trade')
    .split(/\\s+/)
    .filter((scope) => allowedScopes.has(scope));
  const requestedScopes = configuredScopes.length > 0 ? configuredScopes : ['trade'];
  oauthUrl.searchParams.set('scope', requestedScopes.join(' '));
  oauthUrl.searchParams.set('state', state);
  oauthUrl.searchParams.set('code_challenge', codeChallenge);
  oauthUrl.searchParams.set('code_challenge_method', 'S256');

  const response = NextResponse.redirect(oauthUrl.toString());

  response.cookies.set('deriv_oauth', `${state}.${codeVerifier}`, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    maxAge: 10 * 60,
    path: '/',
  });

  /*
   * Preserve the signed registration state, if the user arrived
   * through the self-service registration flow.
   */
  const registrationState =
    request.cookies.get('forex_pulse_registration')?.value;

  if (registrationState) {
    response.cookies.set('forex_pulse_registration', registrationState, {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      maxAge: 10 * 60,
      path: '/',
    });
  }

  return response;
}
