import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getSession, updateSession } from '@/lib/session';
import { getUserDerivAccounts } from '@/lib/db';
import { getDerivAccountsInfo } from '@/lib/deriv/account';

export async function POST(request: Request) {
  try {
    const cookieStore = await cookies();
    const sessionId = cookieStore.get('session_id')?.value;
    if (!sessionId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

    const session = await getSession(sessionId);
    if (!session?.user) return NextResponse.json({ error: 'Session expired' }, { status: 401 });

    const body = await request.json().catch(() => ({}));
    const accountId = typeof body.accountId === 'string' ? body.accountId.trim() : '';
    if (!accountId) return NextResponse.json({ error: 'accountId is required' }, { status: 400 });

    const accounts = await getUserDerivAccounts(session.user.id);
    const selected = accounts.find((account) => account.accountId === accountId && account.status === 'active');
    if (!selected) {
      return NextResponse.json({ error: 'That active Deriv account is not linked to your Forex Pulse profile' }, { status: 404 });
    }

    const details = await getDerivAccountsInfo(selected.accessToken);
    const accountInfo = details.find((account) => account.accountId === accountId);
    if (!accountInfo) {
      return NextResponse.json({ error: 'Deriv did not return the selected account' }, { status: 409 });
    }

    await updateSession(sessionId, {
      ...session.user,
      accountId: accountInfo.accountId,
      loginId: accountInfo.loginId,
      balance: accountInfo.balance,
      currency: accountInfo.currency,
      token: '',
      refreshToken: undefined,
    });

    return NextResponse.json({
      ok: true,
      user: {
        id: session.user.id,
        accountId: accountInfo.accountId,
        loginId: accountInfo.loginId,
        balance: accountInfo.balance,
        currency: accountInfo.currency,
      },
    });
  } catch (error) {
    console.error('Failed to select Deriv account:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to select Deriv account' },
      { status: 500 }
    );
  }
}
