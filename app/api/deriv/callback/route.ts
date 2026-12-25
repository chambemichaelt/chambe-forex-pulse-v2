import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createSession } from '@/lib/session';
import { getDerivAccountsInfo, getDerivUserEmail } from '@/lib/deriv/account';
import {
  activateForexPulseUser,
  ensureOwnerUser,
  getForexPulseUser,
  getForexPulseUserByEmail,
  getFollowerAccountByAccountId,
  registerFollowerAccount,
} from '@/lib/db';
import {
  readRegistrationState,
  type RegistrationRole,
} from '@/lib/registration';

const CLIENT_ID =
  process.env.DERIV_APP_ID || process.env.NEXT_PUBLIC_DERIV_APP_ID || '34yYmvMto90OabbxhKj2Rz';

const APP_URL =
  process.env.NEXT_PUBLIC_APP_URL ||
  'https://chambe-forex-pulse-v2-dsk7.vercel.app';

const REDIRECT_URI =
  process.env.NEXT_PUBLIC_DERIV_REDIRECT_URI ||
  `${APP_URL}/api/deriv/callback`;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);

  const code = searchParams.get('code');
  const returnedState = searchParams.get('state');
  const error = searchParams.get('error');

  const cookieStore = await cookies();

  const oauthCookie = cookieStore.get('deriv_oauth')?.value;
  const separator = oauthCookie?.indexOf('.') ?? -1;

  const savedState =
    separator >= 0 ? oauthCookie?.slice(0, separator) : undefined;

  const codeVerifier =
    separator >= 0 ? oauthCookie?.slice(separator + 1) : undefined;

  const registrationCookie =
    cookieStore.get('forex_pulse_registration')?.value;

  if (error) {
    return NextResponse.redirect(
      `${APP_URL}?error=${encodeURIComponent(error)}`
    );
  }

  if (!code) {
    return NextResponse.json(
      { error: 'No authorization code received from Deriv' },
      { status: 400 }
    );
  }

  if (!returnedState || !savedState || returnedState !== savedState) {
    return NextResponse.json(
      { error: 'Invalid OAuth state' },
      { status: 400 }
    );
  }

  if (!codeVerifier) {
    return NextResponse.json(
      { error: 'Missing PKCE code verifier' },
      { status: 400 }
    );
  }

  try {
    const tokenResponse = await fetch(
      'https://auth.deriv.com/oauth2/token',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: CLIENT_ID,
          code,
          code_verifier: codeVerifier,
          redirect_uri: REDIRECT_URI,
        }).toString(),
        cache: 'no-store',
      }
    );

    const tokenData = await tokenResponse.json();

    if (!tokenResponse.ok) {
      console.error('Deriv token exchange failed:', tokenData);

      return NextResponse.redirect(
        `${APP_URL}?error=token_exchange_failed`
      );
    }

    const accessToken = tokenData.access_token;

    if (!accessToken) {
      console.error('Deriv returned no access token');

      return NextResponse.redirect(
        `${APP_URL}?error=no_access_token`
      );
    }

    /*
     * OAuth is successfully completed.
     * Retrieve the real Deriv account information.
     */
    const accounts = await getDerivAccountsInfo(accessToken);
    const verifiedDerivEmail = await getDerivUserEmail(accessToken);
    if (verifiedDerivEmail) {
      for (const item of accounts) item.email = verifiedDerivEmail;
    }
    const ownerAccountId = process.env.OWNER_DERIV_ACCOUNT_ID?.trim();
    const account =
      accounts.find((item) => ownerAccountId && item.accountId === ownerAccountId) ||
      accounts.find((item) => item.status === 'active') ||
      accounts[0];

    /*
     * Owner is always determined independently from self-service
     * registration. A normal registration can never create an Owner.
     */
    const isOwner =
      Boolean(ownerAccountId) &&
      account.accountId === ownerAccountId;

    let role: RegistrationRole | 'owner' = 'follower';
    let registeredUserId: string | null = null;

    /*
     * If this OAuth flow started from registration, recover the
     * cryptographically signed registration identity and role.
     */
    if (registrationCookie) {
      const registrationState =
        readRegistrationState(registrationCookie);

      if (registrationState) {
        const registeredUser = await getForexPulseUser(
          registrationState.userId
        );

        if (
          registeredUser &&
          registeredUser.role === registrationState.role
        ) {
          registeredUserId = registeredUser.id;
          role = registeredUser.role;
        }
      }
    }

    /*
     * For an existing-account connection, recover the Forex Pulse
     * user from the already-linked Deriv account. Never use the
     * Deriv account ID itself as a Forex Pulse user ID.
     */
    if (!registeredUserId) {
      const existingAccount =
        await getFollowerAccountByAccountId(account.accountId);

      if (existingAccount) {
        registeredUserId = existingAccount.userId;
        role = existingAccount.role;
      }
    }

    /*
     * Existing customers may have a Forex Pulse profile created
     * before their first Deriv connection. Match the verified
     * Deriv account email to that existing profile so they do not
     * have to register a second time.
     */
    if (!registeredUserId && account.email) {
      const emailUser = await getForexPulseUserByEmail(account.email);
      if (emailUser && emailUser.role !== 'owner') {
        registeredUserId = emailUser.id;
        role = emailUser.role;
      }
    }

    /*
     * Owner identity is determined only by the configured Deriv
     * account ID. An Owner must already have a Forex Pulse profile.
     * Never use the Deriv account ID as the database user ID.
     */
    if (isOwner) {
      const existingOwnerAccount =
        await getFollowerAccountByAccountId(account.accountId);

      const existingOwnerUser = existingOwnerAccount
        ? await getForexPulseUser(existingOwnerAccount.userId)
        : null;

      if (existingOwnerUser?.role === 'owner') {
        registeredUserId = existingOwnerUser.id;
      } else {
        const ownerEmail = (existingOwnerUser?.email || process.env.OWNER_EMAIL)?.trim().toLowerCase();
        if (!ownerEmail) {
          return NextResponse.redirect(`${APP_URL}?error=owner_setup_required`);
        }
        const ownerUser = await ensureOwnerUser({
          email: ownerEmail,
          name: existingOwnerUser?.name || process.env.OWNER_NAME?.trim() || 'Forex Pulse Owner',
        });
        registeredUserId = ownerUser.id;
      }
      role = 'owner';
    }

    /*
     * No registration and no existing account means this Deriv
     * account has not been onboarded into Forex Pulse yet.
     */
    if (!registeredUserId) {
      return NextResponse.redirect(
        `${APP_URL}?error=registration_required`
      );
    }

    const linkedUser = await getForexPulseUser(registeredUserId);
    const accountEmail = account.email || linkedUser?.email;

    if (!accountEmail) {
      throw new Error('The connected Deriv account could not be linked to a Forex Pulse email.');
    }

    /*
     * Activate self-service broadcaster/follower profiles.
     */
    if (role !== 'owner') {
      await activateForexPulseUser(registeredUserId, role);
    }

    /*
     * Register or refresh the connected Deriv account.
     * The access token is encrypted before storage and is never
     * returned to the browser.
     */
    const connectableAccounts = accounts.filter((item) => item.status === 'active');
    const accountsToRegister = connectableAccounts.length > 0 ? connectableAccounts : [account];

    for (const linkedAccount of accountsToRegister) {
      await registerFollowerAccount({
        userId: registeredUserId,
        email: accountEmail,
        loginId: linkedAccount.loginId,
        accountId: linkedAccount.accountId,
        accessToken,
        scopes: ['trade', 'account_manage'],
        role,
      });
    }

    const sessionId = await createSession({
      role,
      id: registeredUserId,
      email: accountEmail,
      balance: account.balance,
      currency: account.currency,
      accountId: account.accountId,
      token: accessToken,
      loginId: account.loginId,
    });

    const response = NextResponse.redirect(APP_URL);

    response.cookies.set('session_id', sessionId, {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      maxAge: 24 * 60 * 60,
      path: '/',
    });

    response.cookies.delete('deriv_oauth');
    response.cookies.delete('forex_pulse_registration');

    return response;
  } catch (err) {
    console.error('Deriv OAuth callback failed:', err);

    return NextResponse.redirect(
      `${APP_URL}?error=oauth_failed`
    );
  }
}
