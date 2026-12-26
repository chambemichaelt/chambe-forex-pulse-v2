import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getSession } from '@/lib/session';

export const runtime = 'nodejs';
export const maxDuration = 15;

function requestProposal(payload: Record<string, unknown>): Promise<any> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket('wss://api.derivws.com/trading/v1/options/ws/public');
    const timeout = setTimeout(() => {
      try { socket.close(); } catch { /* ignore */ }
      reject(new Error('Deriv quote request timed out.'));
    }, 10000);
    const finish = (error?: Error, value?: any) => {
      clearTimeout(timeout);
      try { socket.close(); } catch { /* ignore */ }
      if (error) reject(error);
      else resolve(value);
    };
    socket.addEventListener('open', () => {
      socket.send(JSON.stringify({ proposal: 1, ...payload, req_id: 1 }));
    }, { once: true });
    socket.addEventListener('message', (event) => {
      let response: any;
      try { response = JSON.parse(String(event.data)); } catch { return; }
      if (response.req_id !== 1) return;
      if (response.error) {
        finish(new Error(response.error.message || 'Deriv rejected this contract configuration.'));
        return;
      }
      finish(undefined, response.proposal);
    });
    socket.addEventListener('error', () => finish(new Error('Could not connect to Deriv quote service.')), { once: true });
  });
}

export async function POST(request: Request) {
  try {
    const cookieStore = await cookies();
    const sessionId = cookieStore.get('session_id')?.value;
    if (!sessionId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    const session = await getSession(sessionId);
    if (!session?.user) return NextResponse.json({ error: 'Session expired' }, { status: 401 });
    const body = await request.json();
    const symbol = typeof body.symbol === 'string' ? body.symbol.trim() : '';
    const contractType = typeof body.contractType === 'string' ? body.contractType.trim().toUpperCase() : '';
    const currency = typeof body.currency === 'string' ? body.currency.trim().toUpperCase() : 'USD';
    const amount = Number(body.amount);
    const hasDuration = body.duration !== undefined && body.duration !== null;
    const duration = hasDuration ? Number(body.duration) : undefined;
    const durationUnit = typeof body.durationUnit === 'string' ? body.durationUnit : 'm';
    if (!/^[A-Z0-9_]{2,30}$/.test(symbol) || !/^[A-Z_]{2,30}$/.test(contractType)) {
      return NextResponse.json({ error: 'Select a valid Deriv market and contract.' }, { status: 400 });
    }
    if (!Number.isFinite(amount) || amount <= 0 || amount > 10000 || (hasDuration && (!Number.isFinite(duration) || Number(duration) <= 0 || Number(duration) > 99999999))) {
      return NextResponse.json({ error: 'Stake and duration must be greater than zero.' }, { status: 400 });
    }
    if (!/^[A-Z0-9]{2,20}$/.test(currency) || !['s','m','h','d','t'].includes(durationUnit)) {
      return NextResponse.json({ error: 'Invalid currency or duration unit.' }, { status: 400 });
    }
    const parameters: Record<string, unknown> = {
      amount, basis: 'stake', contract_type: contractType, currency,
      underlying_symbol: symbol,
      ...(hasDuration ? { duration, duration_unit: durationUnit } : {}),
    };
    for (const key of ['barrier','barrier2','cancellation','multiplier','growth_rate','selected_tick','payout_per_point','limit_order']) {
      if (body.parameters?.[key] !== undefined && body.parameters[key] !== '') parameters[key] = body.parameters[key];
    }
    const proposal = await requestProposal(parameters);
    if (!proposal?.id || !Number.isFinite(Number(proposal.ask_price))) {
      return NextResponse.json({ error: 'Deriv did not return a valid quote for this configuration.' }, { status: 502 });
    }
    return NextResponse.json({
      ok: true,
      proposalId: proposal.id,
      askPrice: Number(proposal.ask_price),
      payout: proposal.payout === undefined ? null : Number(proposal.payout),
      spot: proposal.spot === undefined ? null : Number(proposal.spot),
      longcode: proposal.longcode ?? '',
      dateStart: proposal.date_start ?? null,
      dateExpiry: proposal.date_expiry ?? null,
      commission: proposal.commission === undefined ? null : Number(proposal.commission),
      cancellation: proposal.cancellation ?? null,
      limitOrder: proposal.limit_order ?? null,
      contractDetails: proposal.contract_details ?? null,
      currency
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Unable to quote this contract.' }, { status: 502 });
  }
}
