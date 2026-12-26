import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getSession } from '@/lib/session';
import { reconcileDemoExecutions } from '@/lib/deriv/demo-execution';

export const maxDuration = 60;

export async function POST() {
  try {
    const cookieStore = await cookies();
    const sessionId = cookieStore.get('session_id')?.value;
    if (!sessionId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

    const session = await getSession(sessionId);
    if (!session?.user) return NextResponse.json({ error: 'Session expired' }, { status: 401 });
    if (!['owner', 'broadcaster'].includes(session.user.role)) {
      return NextResponse.json({ error: 'Broadcaster permission required' }, { status: 403 });
    }

    const result = await reconcileDemoExecutions(
      session.user.id,
      session.user.role
    );
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error('Demo contract reconciliation failed:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to reconcile demo contracts' },
      { status: 500 }
    );
  }
}
