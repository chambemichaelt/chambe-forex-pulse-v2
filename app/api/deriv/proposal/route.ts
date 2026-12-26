import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getSession } from '@/lib/session';
import { getUserDerivAccounts } from '@/lib/db';

export const runtime = 'nodejs';
export const maxDuration = 20;

const DERIV_API_URL = 'https://api.derivws.com';

async function getAuthenticatedSocketUrl(account: { accountId: string; accessToken: string; connectionType: string }) {
  const headers: Record<string, string> = { Authorization: 'Bearer ' + account.accessToken };
  if (account.connectionType === 'pat') {
    const appId = process.env.DERIV_PAT_APP_ID?.trim();
    if (!appId) throw new Error('DERIV_PAT_APP_ID is required for this Deriv connection.');
    headers['Deriv-App-ID'] = appId;
  }
  const response = await fetch(
    DERIV_API_URL + '/trading/v1/options/accounts/' + encodeURIComponent(account.accountId) + '/otp',
    { method: 'POST', headers, cache: 'no-store' }
  );
  const data = await response.json();
  if (!response.ok) throw new Error(data.errors?.[0]?.message || 'Deriv could not authorize the quote request.');
  const url = data.data?.url;
  if (typeof url !== 'string' || !url.startsWith('wss://')) throw new Error('Deriv did not return an authenticated WebSocket URL.');
  return url;
}

function requestProposal(socketUrl: string, payload: Record<string, unknown>): Promise<any> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(socketUrl);
    const timeout = setTimeout(() => finish(new Error('Deriv quote request timed out.')), 12000);
    let settled = false;
    const finish = (error?: Error, value?: any) => {
      if (settled) return;
      settled = true;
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
        const error = new Error(response.error.message || 'Deriv rejected this contract configuration.') as Error & { code?: string; details?: any };
        error.code = response.error.code;
        error.details = response.error.details;
        finish(error);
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
    const accountId = typeof body.accountId === 'string' ? body.accountId.trim() : '';
    const amount = Number(body.amount);
    const hasDuration = body.duration !== undefined && body.duration !== null;
    const duration = hasDuration ? Number(body.duration) : undefined;
    const dateExpiry = body.dateExpiry === undefined || body.dateExpiry === null ? undefined : Number(body.dateExpiry);
    const hasExpiry = Number.isInteger(dateExpiry) && Number(dateExpiry) > Math.floor(Date.now() / 1000);
    const durationUnit = typeof body.durationUnit === 'string' ? body.durationUnit : 'm';
    if (!/^[A-Z0-9_]{2,30}$/.test(symbol) || !/^[A-Z_]{2,30}$/.test(contractType)) {
      return NextResponse.json({ error: 'Select a valid Deriv market and contract.' }, { status: 400 });
    }
    if (!/^[A-Z0-9]{5,20}$/.test(accountId)) {
      return NextResponse.json({ error: 'A linked Deriv account is required to quote this contract.' }, { status: 400 });
    }
    if (!Number.isFinite(amount) || amount <= 0 || amount > 10000 || (hasDuration && (!Number.isFinite(duration) || Number(duration) <= 0 || Number(duration) > 99999999)) || (dateExpiry !== undefined && !hasExpiry)) {
      return NextResponse.json({ error: 'Stake and duration must be greater than zero.' }, { status: 400 });
    }
    if (!/^[A-Z0-9]{2,20}$/.test(currency) || !['s','m','h','d','t'].includes(durationUnit)) {
      return NextResponse.json({ error: 'Invalid currency or duration unit.' }, { status: 400 });
    }

    const accounts = await getUserDerivAccounts(session.user.id);
    const account = accounts.find((item) => item.accountId === accountId && item.status === 'active');
    if (!account) return NextResponse.json({ error: 'This Deriv account is not linked and active on your ForexPulse profile.' }, { status: 403 });

    const parameters: Record<string, unknown> = {
      amount, basis: 'stake', contract_type: contractType, currency,
      underlying_symbol: symbol,
      ...(hasDuration ? { duration, duration_unit: durationUnit } : {}),
      ...(hasExpiry ? { date_expiry: dateExpiry } : {}),
    };
    for (const key of ['barrier','barrier2','cancellation','multiplier','growth_rate','selected_tick','payout_per_point','limit_order']) {
      if (body.parameters?.[key] !== undefined && body.parameters[key] !== '') parameters[key] = body.parameters[key];
    }
    const socketUrl = await getAuthenticatedSocketUrl(account);
    const proposal = await requestProposal(socketUrl, parameters);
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
      validationParams: proposal.validation_params ?? null,
      accumulatorInfo: {
        highBarrier: proposal.high_barrier ?? null,
        lowBarrier: proposal.low_barrier ?? null,
        barrierSpotDistance: proposal.barrier_spot_distance ?? null,
        maximumTicks: proposal.maximum_ticks ?? null,
        maximumPayout: proposal.maximum_payout ?? null,
        tickSizeBarrierPercentage: proposal.tick_size_barrier_percentage ?? null,
      },
      currency
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const derivError = error as Error & { code?: string; details?: any };
    return NextResponse.json({
      error: derivError.message || 'Unable to quote this contract.',
      code: derivError.code ?? null,
      details: derivError.details ?? null,
    }, { status: derivError.details ? 400 : 502 });
  }
}
