import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getSession } from '@/lib/session';
import { executeDemoSignal } from '@/lib/deriv/demo-execution';

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const cookieStore = await cookies();
    const sessionId = cookieStore.get('session_id')?.value;
    if (!sessionId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

    const session = await getSession(sessionId);
    if (!session?.user) return NextResponse.json({ error: 'Session expired' }, { status: 401 });
    if (!['owner', 'broadcaster'].includes(session.user.role)) {
      return NextResponse.json({ error: 'Broadcaster permission required' }, { status: 403 });
    }

    if (process.env.FOREXPULSE_DEMO_EXECUTION_ENABLED !== 'true') {
      return NextResponse.json(
        { error: 'Demo execution is disabled by the platform administrator.' },
        { status: 423 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const signalId = typeof body.signalId === 'string' ? body.signalId.trim() : '';
    const symbol = typeof body.symbol === 'string' ? body.symbol.trim().toUpperCase() : '';
    const direction = body.direction === 'CALL' || body.direction === 'PUT' ? body.direction : null;
    const stake = Number(body.stake);
    const duration = Number(body.duration);
    const durationUnit = ['s', 'm', 'h', 'd', 't'].includes(body.durationUnit)
      ? body.durationUnit
      : null;

    if (!/^[A-Za-z0-9_-]{8,128}$/.test(signalId)) {
      return NextResponse.json({ error: 'A unique signalId (8–128 letters/numbers) is required.' }, { status: 400 });
    }
    if (!/^[A-Z0-9_]{2,30}$/.test(symbol)) {
      return NextResponse.json({ error: 'Invalid Deriv symbol.' }, { status: 400 });
    }
    if (!direction) return NextResponse.json({ error: 'Direction must be CALL or PUT.' }, { status: 400 });
    if (!Number.isFinite(stake) || stake < 0.35 || stake > 1) {
      return NextResponse.json({ error: 'Demo signal stake must be between 0.35 and 1.00 account-currency units.' }, { status: 400 });
    }
    if (!Number.isInteger(duration) || duration < 1 || duration > 120 || !durationUnit) {
      return NextResponse.json({ error: 'Duration must be 1–120 with a supported unit.' }, { status: 400 });
    }

    const result = await executeDemoSignal(session.user.id, {
      signalId,
      symbol,
      direction,
      stake,
      duration,
      durationUnit,
    });

    return NextResponse.json(result, { status: result.ok ? 200 : result.duplicate ? 409 : 422 });
  } catch (error) {
    console.error('Demo signal execution failed:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Demo signal execution failed' },
      { status: 500 }
    );
  }
}
