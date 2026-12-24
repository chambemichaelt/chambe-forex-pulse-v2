import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getSession } from '@/lib/session';
import { getUserDerivAccounts } from '@/lib/db';
import { getDerivAccountsInfo } from '@/lib/deriv/account';
import { getPatAccountsInfo } from '@/lib/deriv/pat';
import {
  getUserExecutionSettings,
  saveAccountExecutionSettings,
} from '@/lib/execution-store';

export const dynamic = 'force-dynamic';

async function getAuthenticatedSession() {
  const cookieStore = await cookies();
  const sessionId = cookieStore.get('session_id')?.value;
  if (!sessionId) return null;
  const session = await getSession(sessionId);
  if (!session?.user) return null;
  return { sessionId, user: session.user };
}

export async function GET() {
  try {
    const auth = await getAuthenticatedSession();
    if (!auth) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

    const accounts = await getUserDerivAccounts(auth.user.id);
    const settings = await getUserExecutionSettings(
      auth.user.id,
      accounts.map((account) => account.accountId)
    );
    return NextResponse.json({ ok: true, settings });
  } catch (error) {
    console.error('Failed to read execution settings:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to read execution settings' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await getAuthenticatedSession();
    if (!auth) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

    const body = await request.json().catch(() => ({}));
    const accountId = typeof body.accountId === 'string' ? body.accountId.trim() : '';
    const copyEnabled = body.copyEnabled === true;
    const maxStake = Number(body.maxStake ?? 1);
    const maxDailyStake = Number(body.maxDailyStake ?? 5);

    if (!accountId) return NextResponse.json({ error: 'accountId is required' }, { status: 400 });
    if (!Number.isFinite(maxStake) || maxStake < 0.35 || maxStake > 1) {
      return NextResponse.json({ error: 'Demo max stake must be between 0.35 and 1.00 account-currency units.' }, { status: 400 });
    }
    if (!Number.isFinite(maxDailyStake) || maxDailyStake < maxStake || maxDailyStake > 5) {
      return NextResponse.json({ error: 'Demo daily stake cap must be at least the max stake and no more than 5 account-currency units.' }, { status: 400 });
    }

    const accounts = await getUserDerivAccounts(auth.user.id);
    const owned = accounts.find((account) => account.accountId === accountId && account.status === 'active');
    if (!owned) {
      return NextResponse.json({ error: 'That active Deriv account is not linked to your Forex Pulse profile.' }, { status: 404 });
    }

    if (copyEnabled) {
      const metadata = owned.connectionType === 'pat'
        ? await getPatAccountsInfo(owned.accessToken)
        : await getDerivAccountsInfo(owned.accessToken);
      const details = metadata.find((account) => account.accountId === accountId);
      if (!details || String(details.accountType).toLowerCase() !== 'demo') {
        return NextResponse.json(
          { error: 'Demo copy can only be enabled for a verified Deriv demo account. Real accounts cannot be enabled.' },
          { status: 409 }
        );
      }
    }

    const settings = await saveAccountExecutionSettings({
      userId: auth.user.id,
      accountId,
      copyEnabled,
      maxStake,
      maxDailyStake,
    });

    return NextResponse.json({ ok: true, settings, mode: 'demo-only' });
  } catch (error) {
    console.error('Failed to save execution settings:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to save execution settings' },
      { status: 500 }
    );
  }
}
