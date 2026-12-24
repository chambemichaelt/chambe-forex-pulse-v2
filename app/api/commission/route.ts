import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getSession } from '@/lib/session';
import { getCommissions, getTrades } from '@/lib/db';
import { summarizeCommissions } from '@/lib/commission';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const cookieStore = await cookies();
    const sessionId = cookieStore.get('session_id')?.value;
    if (!sessionId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    const session = await getSession(sessionId);
    if (!session?.user) return NextResponse.json({ error: 'Session expired' }, { status: 401 });
    if (!['owner', 'broadcaster'].includes(session.user.role)) {
      return NextResponse.json({ error: 'Commission reporting requires broadcaster permission' }, { status: 403 });
    }

    const [commissions, trades] = await Promise.all([getCommissions(), getTrades()]);
    const totalVolume = trades.reduce((sum, trade) => sum + Number(trade.amount || 0), 0);
    const totalCommission = commissions.reduce((sum, commission) => sum + Number(commission.amount || 0), 0);
    const summary = summarizeCommissions(totalVolume, totalCommission, trades.length);

    return NextResponse.json({
      ok: true,
      summary,
      commissions: session.user.role === 'owner'
        ? commissions
        : commissions.filter((commission) => commission.followerId === session.user?.id),
      trades: session.user.role === 'owner'
        ? trades
        : trades.filter((trade) => trade.broadcaster === session.user?.email),
    });
  } catch (error) {
    console.error('Failed to get commission report:', error);
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Unable to retrieve commission report' }, { status: 500 });
  }
}
