import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getSession } from '@/lib/session';
import { getExecutionHistory } from '@/lib/execution-store';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const cookieStore = await cookies();
    const sessionId = cookieStore.get('session_id')?.value;
    if (!sessionId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

    const session = await getSession(sessionId);
    if (!session?.user) return NextResponse.json({ error: 'Session expired' }, { status: 401 });

    const history = await getExecutionHistory(session.user.id, session.user.role);
    return NextResponse.json({ ok: true, executions: history });
  } catch (error) {
    console.error('Failed to retrieve demo execution history:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to retrieve execution history' },
      { status: 500 }
    );
  }
}
