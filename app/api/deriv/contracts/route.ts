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
  if (!response.ok) throw new Error(data.errors?.[0]?.message || 'Deriv could not authorize the contract catalogue request.');
  const url = data.data?.url;
  if (typeof url !== 'string' || !url.startsWith('wss://')) throw new Error('Deriv did not return an authenticated WebSocket URL.');
  return url;
}

function requestContractsFor(socketUrl: string, symbol: string): Promise<any> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(socketUrl);
    const timeout = setTimeout(() => finish(new Error('Deriv contract catalogue request timed out.')), 12000);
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
      socket.send(JSON.stringify({ contracts_for: symbol, req_id: 1 }));
    }, { once: true });
    socket.addEventListener('message', (event) => {
      let response: any;
      try { response = JSON.parse(String(event.data)); } catch { return; }
      if (response.req_id !== 1) return;
      if (response.error) {
        finish(new Error(response.error.message || 'Deriv rejected the contract catalogue request.'));
        return;
      }
      finish(undefined, response.contracts_for);
    });
    socket.addEventListener('error', () => finish(new Error('Could not connect to Deriv authenticated market data.')), { once: true });
  });
}

export async function GET(request: Request) {
  const symbol = new URL(request.url).searchParams.get('symbol')?.trim().toUpperCase() || '';
  const accountId = new URL(request.url).searchParams.get('accountId')?.trim() || '';
  if (!/^[A-Z0-9_]{2,30}$/.test(symbol)) {
    return NextResponse.json({ error: 'A valid Deriv symbol is required.' }, { status: 400 });
  }
  if (!/^[A-Z0-9]{5,20}$/.test(accountId)) {
    return NextResponse.json({ error: 'A linked Deriv account is required.' }, { status: 400 });
  }

  try {
    const cookieStore = await cookies();
    const sessionId = cookieStore.get('session_id')?.value;
    if (!sessionId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    const session = await getSession(sessionId);
    if (!session?.user) return NextResponse.json({ error: 'Session expired' }, { status: 401 });

    const accounts = await getUserDerivAccounts(session.user.id);
    const account = accounts.find((item) => item.accountId === accountId && item.status === 'active');
    if (!account) return NextResponse.json({ error: 'This Deriv account is not linked and active on your ForexPulse profile.' }, { status: 403 });

    const socketUrl = await getAuthenticatedSocketUrl(account);
    const catalogue = await requestContractsFor(socketUrl, symbol);
    const available = Array.isArray(catalogue?.available) ? catalogue.available : [];
    return NextResponse.json({
      symbol,
      accountId,
      hitCount: catalogue?.hit_count ?? available.length,
      contracts: available.map((item: any) => ({
        // Preserve Deriv's complete contract catalogue response; the UI only
        // presents contracts and fields returned for this account and symbol.
        contractType: item.contract_type,
        category: item.contract_category,
        market: item.market,
        submarket: item.submarket,
        expiryType: item.expiry_type,
        minDuration: item.min_contract_duration ?? null,
        maxDuration: item.max_contract_duration ?? null,
        barriers: item.barriers ?? 0,
        barrier: item.barrier ?? null,
        highBarrier: item.high_barrier ?? null,
        lowBarrier: item.low_barrier ?? null,
        barrierChoices: item.barrier_choices ?? [],
        availableBarriers: item.available_barriers ?? [],
        lastDigitRange: item.last_digit_range ?? [],
        multiplierRange: item.multiplier_range ?? [],
        growthRateRange: item.growth_rate_range ?? [],
        growthRateBarrierOffsets: item.growth_rate_barrier_offsets ?? [],
        cancellationRange: item.cancellation_range ?? [],
        payoutChoices: item.payout_choices ?? [],
        displayNumberOfContracts: item.display_number_of_contracts ?? null,
        minStake: item.min_stake ?? null,
        maxStake: item.max_stake ?? null,
        defaultStake: item.default_stake ?? null,
        payoutLimit: item.payout_limit ?? null,
      })),
    }, {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    return NextResponse.json({
      error: error instanceof Error ? error.message : 'Could not load Deriv contract catalogue.',
    }, { status: 502 });
  }
}
