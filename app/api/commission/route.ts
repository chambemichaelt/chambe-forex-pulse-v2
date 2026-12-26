import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getSession } from '@/lib/session';
import { getCommissions, getTrades } from '@/lib/db';
import { getExecutionHistory } from '@/lib/execution-store';
import { summarizeCommissions } from '@/lib/commission';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const cookieStore = await cookies();
    const sessionId = cookieStore.get('session_id')?.value;
    if (!sessionId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    const session = await getSession(sessionId);
    if (!session?.user) return NextResponse.json({ error: 'Session expired' }, { status: 401 });
    const user = session.user;
    const [allCommissions, allTrades, executionOrders] = await Promise.all([
      getCommissions(), getTrades(), getExecutionHistory(user.id, user.role),
    ]);
    const commissions = session.user.role === 'owner'
      ? allCommissions
      : allCommissions.filter((commission) => commission.followerId === user.id);
    const trades = session.user.role === 'owner'
      ? allTrades
      : allTrades.filter((trade) => trade.broadcaster === user.email);

    const verifiedOrders = executionOrders.filter((order) => order.status === 'open' || order.status === 'closed');
    const totalVolume = verifiedOrders.reduce((sum, order) => sum + Number(order.stake || 0), 0);
    const executionCommission = verifiedOrders.reduce((sum, order) => sum + Number(order.commissionAmount || 0), 0);
    const legacyCommission = commissions.reduce((sum, commission) => sum + Number(commission.amount || 0), 0);
    const totalCommission = executionCommission + legacyCommission;
    const summary = summarizeCommissions(totalVolume, totalCommission, verifiedOrders.length);
    const openTrades = executionOrders.filter((order) => order.status === 'open').length;
    const closedTrades = executionOrders.filter((order) => order.status === 'closed').length;

    return NextResponse.json({
      ok: true,
      ...summary,
      openTrades,
      closedTrades,
      tradedOrders: verifiedOrders.length,
      commissionRate: 0.03,
      executionCommission,
      executionOrders,
      summary,
      commissions,
      trades,
    });
  } catch (error) {
    console.error('Failed to get commission report:', error);
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Unable to retrieve commission report' }, { status: 500 });
  }
}
