import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getSession } from '@/lib/session';
import { getCommissions, getTrades } from '@/lib/db';
import { summarizeCommissions } from '@/lib/commission';

export async function GET() {
  try {
    const cookieStore = await cookies();
    const sessionId = cookieStore.get('session_id')?.value;
    if (!sessionId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    const session = await getSession(sessionId);
    if (!session?.user) return NextResponse.json({ error: 'Session expired' }, { status: 401 });
    const user = session.user;
    if (!['owner', 'broadcaster'].includes(user.role)) {
      return NextResponse.json({ error: 'Commission reporting requires broadcaster permission' }, { status: 403 });
    }
    const allCommissions = await getCommissions();
    const allTrades = await getTrades();
    const commissions = session.user.role === 'owner'
      ? allCommissions
      : allCommissions.filter((commission) => commission.followerId === user.id);
    const trades = session.user.role === 'owner'
      ? allTrades
      : allTrades.filter((trade) => trade.broadcaster === user.email);

    const totalVolume = trades.reduce((sum, trade) => sum + trade.amount, 0);
    const totalCommission = commissions.reduce((sum, comm) => sum + comm.amount, 0);
    const tradeCount = trades.length;

    const summary = summarizeCommissions(totalVolume, totalCommission, tradeCount);

    return NextResponse.json({
      ok: true,
      ...summary,
      openTrades: trades.filter((trade) => trade.status === 'open').length,
      commissionRate: summary.rate,
      summary,
      commissions,
      trades,
    });
  } catch (error) {
    console.error('Failed to get commission summary:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to get commission summary' },
      { status: 500 }
    );
  }
}
