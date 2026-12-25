import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getSession } from '@/lib/session';
import { getUserDerivAccounts } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 30;

const API = 'https://api.derivws.com';

async function loadAccountReport(account: any, offset: number) {
  const headers: Record<string, string> = { Authorization: `Bearer ${account.accessToken}` };
  if (account.connectionType === 'pat') {
    const appId = process.env.DERIV_PAT_APP_ID?.trim();
    if (!appId) throw new Error('PAT application ID is not configured.');
    headers['Deriv-App-ID'] = appId;
  }
  const otpResponse = await fetch(`${API}/trading/v1/options/accounts/${encodeURIComponent(account.accountId)}/otp`, {
    method: 'POST', headers, cache: 'no-store',
  });
  const otp = await otpResponse.json();
  if (!otpResponse.ok || typeof otp.data?.url !== 'string') {
    throw new Error(otp.errors?.[0]?.message || 'Could not connect to this Deriv account.');
  }
  const socket = new WebSocket(otp.data.url);
  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Deriv report connection timed out.')), 10000);
      socket.addEventListener('open', () => { clearTimeout(timeout); resolve(); }, { once: true });
      socket.addEventListener('error', () => { clearTimeout(timeout); reject(new Error('Deriv report connection failed.')); }, { once: true });
    });
    let reqId = 0;
    const request = (payload: Record<string, unknown>) => new Promise<any>((resolve, reject) => {
      const id = ++reqId;
      const timeout = setTimeout(() => { socket.removeEventListener('message', onMessage); reject(new Error('Deriv report request timed out.')); }, 12000);
      const onMessage = (event: MessageEvent) => {
        let data: any;
        try { data = JSON.parse(String(event.data)); } catch { return; }
        if (data.req_id !== id) return;
        clearTimeout(timeout);
        socket.removeEventListener('message', onMessage);
        if (data.error) reject(new Error(data.error.message || 'Deriv report request failed.'));
        else resolve(data);
      };
      socket.addEventListener('message', onMessage);
      socket.send(JSON.stringify({ ...payload, req_id: id }));
    });
    const [openResult, closedResult] = await Promise.all([
      request({ portfolio: 1 }),
      request({ profit_table: 1, description: 1, limit: 500, offset, sort: 'DESC' }),
    ]);
    return {
      accountId: account.accountId,
      currency: account.currency || 'USD',
      open: Array.isArray(openResult.portfolio?.contracts) ? openResult.portfolio.contracts : [],
      closed: Array.isArray(closedResult.profit_table?.transactions) ? closedResult.profit_table.transactions : [],
      closedCount: Number(closedResult.profit_table?.count ?? 0),
    };
  } finally {
    try { socket.close(); } catch { /* ignore */ }
  }
}

export async function GET(request: Request) {
  try {
    const cookieStore = await cookies();
    const sessionId = cookieStore.get('session_id')?.value;
    if (!sessionId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    const session = await getSession(sessionId);
    if (!session?.user) return NextResponse.json({ error: 'Session expired' }, { status: 401 });
    const offset = Math.max(0, Math.min(1000000, Number(new URL(request.url).searchParams.get('offset') || 0) || 0));
    const accounts = await getUserDerivAccounts(session.user.id);
    const active = accounts.filter((account) => account.status === 'active');
    const results = await Promise.all(active.map(async (account) => {
      try { return await loadAccountReport(account, offset); }
      catch (error) {
        return { accountId: account.accountId, error: error instanceof Error ? error.message : 'Report unavailable', open: [], closed: [], closedCount: 0 };
      }
    }));
    const open = results.flatMap((result: any) => result.open.map((trade: any) => ({ ...trade, accountId: result.accountId, reportStatus: 'open' })));
    const closed = results.flatMap((result: any) => result.closed.map((trade: any) => ({ ...trade, accountId: result.accountId, reportStatus: 'closed' })));
    return NextResponse.json({
      ok: true,
      accounts: results.map(({ accountId, error, closedCount }: any) => ({ accountId, error, closedCount })),
      open,
      closed,
      totalOpen: open.length,
      totalClosed: closed.length,
      offset,
      limit: 500,
      hasMore: results.some((result: any) => result.closedCount > offset + result.closed.length),
    });
  } catch (error) {
    console.error('Deriv account report failed:', error);
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Unable to load Deriv reports.' }, { status: 500 });
  }
}
