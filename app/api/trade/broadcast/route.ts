import { NextResponse } from 'next/server';

/**
 * Legacy live-trading route retired.
 *
 * The previous implementation called a deprecated REST trading endpoint,
 * used an access token removed from the session, and executed only on the
 * broadcaster account rather than independently authorized followers.
 * It must not place orders until the replacement multi-account execution
 * workflow has passed demo-account acceptance tests.
 */
export async function POST() {
  return NextResponse.json(
    {
      ok: false,
      liveExecution: false,
      code: 'LIVE_EXECUTION_DISABLED',
      error: 'Live trade broadcasting is disabled pending verified Deriv account routing, risk limits, idempotency, and demo-account acceptance tests. No order was sent.',
    },
    { status: 423 }
  );
}
