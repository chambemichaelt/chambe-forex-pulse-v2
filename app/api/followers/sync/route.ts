import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getSession } from '@/lib/session';
import { getBroadcasterFollowers } from '@/lib/db';

/**
 * Safe follower-routing preflight.
 *
 * Live order execution is intentionally disabled in this route until the
 * current Deriv WebSocket proposal/buy workflow, per-account risk checks,
 * idempotency, and demo-account acceptance tests are implemented.
 */
export async function POST(req: Request) {
  try {
    const cookieStore = await cookies();
    const sessionId = cookieStore.get('session_id')?.value;

    if (!sessionId) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const session = await getSession(sessionId);
    const user = session?.user;

    if (!user || !['owner', 'broadcaster'].includes(user.role)) {
      return NextResponse.json(
        { error: 'Broadcaster permission required' },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    if (body.dryRun !== true) {
      return NextResponse.json(
        {
          ok: false,
          liveExecution: false,
          error: 'Live trading is disabled. Use dryRun=true to verify the linked follower routing. No orders were sent.',
        },
        { status: 423 }
      );
    }

    const followers = await getBroadcasterFollowers(user.id);
    const eligible = followers.filter((account) => account.status === 'active');

    return NextResponse.json({
      ok: true,
      dryRun: true,
      liveExecution: false,
      broadcasterUserId: user.id,
      eligibleAccountCount: eligible.length,
      accounts: eligible.map((account) => ({
        followerAccountId: account.id,
        forexPulseUserId: account.userId,
        derivAccountId: account.accountId,
        status: account.status,
      })),
      message: 'Routing preflight completed. No Deriv orders were sent.',
    });
  } catch (error) {
    console.error('Follower routing preflight failed:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Follower routing failed' },
      { status: 500 }
    );
  }
}
