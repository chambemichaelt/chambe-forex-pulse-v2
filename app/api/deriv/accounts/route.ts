import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getSession } from '@/lib/session';
import { getUserDerivAccounts } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const cookieStore = await cookies();
    const sessionId = cookieStore.get('session_id')?.value;
    if (!sessionId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

    const session = await getSession(sessionId);
    if (!session?.user) return NextResponse.json({ error: 'Session expired' }, { status: 401 });

    const accounts = await getUserDerivAccounts(session.user.id);
    return NextResponse.json({
      ok: true,
      accounts: accounts.map((account) => ({
        id: account.id,
        accountId: account.accountId,
        loginId: account.loginId,
        connectionType: account.connectionType,
        scopes: account.scopes,
        status: account.status,
        createdAt: account.createdAt,
        updatedAt: account.updatedAt,
      })),
    });
  } catch (error) {
    console.error('Failed to retrieve linked Deriv accounts:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to retrieve linked accounts' },
      { status: 500 }
    );
  }
}
