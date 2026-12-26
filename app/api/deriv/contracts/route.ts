import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const maxDuration = 15;

function requestPublicSocket(symbol: string): Promise<any> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket('wss://api.derivws.com/trading/v1/options/ws/public');
    const timeout = setTimeout(() => {
      try { socket.close(); } catch { /* ignore */ }
      reject(new Error('Deriv contract catalogue request timed out.'));
    }, 10000);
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
    socket.addEventListener('error', () => finish(new Error('Could not connect to Deriv public market data.')), { once: true });
  });
}

export async function GET(request: Request) {
  const symbol = new URL(request.url).searchParams.get('symbol')?.trim().toUpperCase() || '';
  if (!/^[A-Z0-9_]{2,30}$/.test(symbol)) {
    return NextResponse.json({ error: 'A valid Deriv symbol is required.' }, { status: 400 });
  }

  try {
    const catalogue = await requestPublicSocket(symbol);
    const available = Array.isArray(catalogue?.available) ? catalogue.available : [];
    return NextResponse.json({
      symbol,
      hitCount: catalogue?.hit_count ?? available.length,
      contracts: available.map((item: any) => ({
        // Preserve Deriv's own contract code and metadata. Do not synthesize
        // availability, duration limits, barrier counts or contract families.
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
      headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' },
    });
  } catch (error) {
    return NextResponse.json({
      error: error instanceof Error ? error.message : 'Could not load Deriv contract catalogue.',
    }, { status: 502 });
  }
}
