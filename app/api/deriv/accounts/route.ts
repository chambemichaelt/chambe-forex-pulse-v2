import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getSession } from '@/lib/session';
import { getUserDerivAccounts, deleteUserDerivAccount } from '@/lib/db';
import { getUserExecutionSettings } from '@/lib/execution-store';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const cookieStore = await cookies();
    const sessionId = cookieStore.get('session_id')?.value;
    if (!sessionId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

    const session = await getSession(sessionId);
    if (!session?.user) return NextResponse.json({ error: 'Session expired' }, { status: 401 });
    const user = session.user;

    const accounts = await getUserDerivAccounts(user.id);
    const executionSettings = await getUserExecutionSettings(user.id, accounts.map((account) => account.accountId));
    const settingsByAccount = new Map(executionSettings.map((setting) => [setting.accountId, setting]));
    return NextResponse.json({
      ok: true,
      accounts: accounts.map((account) => ({
        id: account.id,
        accountId: account.accountId,
        loginId: account.loginId,
        connectionType: account.connectionType,
        scopes: account.scopes,
        status: account.status,
        selected: account.accountId === user.accountId,
        copyEnabled: settingsByAccount.get(account.accountId)?.copyEnabled ?? false,
        maxStake: settingsByAccount.get(account.accountId)?.maxStake ?? 1,
        maxDailyStake: settingsByAccount.get(account.accountId)?.maxDailyStake ?? 5,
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

export async function DELETE(request: Request) {
  try {
    const cookieStore = await cookies();
    const sessionId = cookieStore.get('session_id')?.value;
    if (!sessionId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

    const session = await getSession(sessionId);
    if (!session?.user) return NextResponse.json({ error: 'Session expired' }, { status: 401 });
    const user = session.user;

    const body = await request.json().catch(() => ({}));
    const accountId = typeof body.accountId === 'string' ? body.accountId.trim() : '';
    if (!accountId) return NextResponse.json({ error: 'accountId is required' }, { status: 400 });

    const deleted = await deleteUserDerivAccount(user.id, accountId);
    if (!deleted) return NextResponse.json({ error: 'That Deriv account is not linked to your Forex Pulse profile' }, { status: 404 });

    return NextResponse.json({ ok: true, disconnectedAccountId: accountId });
  } catch (error) {
    console.error('Failed to disconnect Deriv account:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to disconnect Deriv account' },
      { status: 500 }
    );
  }
}
