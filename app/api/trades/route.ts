import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getSession } from '@/lib/session';
import { getTrades } from '@/lib/db';

export const dynamic = 'force-dynamic';

async function getAuthenticatedUser() {
  const cookieStore = await cookies();
  const sessionId = cookieStore.get('session_id')?.value;
  if (!sessionId) return null;
  const session = await getSession(sessionId);
  return session?.user || null;
}

export async function GET() {
  try {
    const user = await getAuthenticatedUser();
    if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

    const allTrades = await getTrades();
    const trades = user.role === 'owner'
      ? allTrades
      : user.role === 'broadcaster'
        ? allTrades.filter((trade) => trade.broadcaster === user.email)
        : allTrades.filter((trade) => trade.followerId === user.id);

    return NextResponse.json({
      ok: true,
      timestamp: new Date().toISOString(),
      trades,
    });
  } catch (error) {
    console.error('Failed to list trades:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to retrieve trades' },
      { status: 500 }
    );
  }
}

/**
 * Mock trade creation is retired. Only the verified Deriv execution service
 * may create trade records after real execution has passed acceptance tests.
 */
export async function POST() {
  return NextResponse.json(
    {
      ok: false,
      liveExecution: false,
      code: 'TRADE_CREATION_DISABLED',
      error: 'Trade creation is disabled while the verified multi-account execution engine is being completed. No trade was sent or recorded.',
    },
    { status: 423 }
  );
}
