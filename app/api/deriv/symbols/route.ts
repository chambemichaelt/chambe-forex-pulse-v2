import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const maxDuration = 15;

function requestActiveSymbols(): Promise<any[]> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket('wss://api.derivws.com/trading/v1/options/ws/public');
    const timeout = setTimeout(() => {
      try { socket.close(); } catch { /* ignore */ }
      reject(new Error('Deriv active-symbol request timed out.'));
    }, 10000);
    let settled = false;
    const finish = (error?: Error, value?: any[]) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      try { socket.close(); } catch { /* ignore */ }
      if (error) reject(error);
      else resolve(value ?? []);
    };
    socket.addEventListener('open', () => {
      socket.send(JSON.stringify({ active_symbols: 'full', req_id: 1 }));
    }, { once: true });
    socket.addEventListener('message', (event) => {
      let response: any;
      try { response = JSON.parse(String(event.data)); } catch { return; }
      if (response.req_id !== 1) return;
      if (response.error) {
        finish(new Error(response.error.message || 'Deriv rejected the active-symbol request.'));
        return;
      }
      const symbols = response.active_symbols ?? response.data?.active_symbols;
      finish(undefined, Array.isArray(symbols) ? symbols : []);
    });
    socket.addEventListener('error', () => finish(new Error('Could not connect to Deriv public market data.')), { once: true });
  });
}

export async function GET() {
  try {
    const symbols = await requestActiveSymbols();
    return NextResponse.json({
      symbols: symbols.map((item: any) => ({
        // Use the current Deriv API's canonical fields. The new API removed
        // legacy display-order and translated market-name fields.
        symbol: item.underlying_symbol,
        displayName: item.underlying_symbol_name ?? item.display_name ?? item.underlying_symbol,
        market: item.market,
        subgroup: item.subgroup,
        submarket: item.submarket,
        pipSize: item.pip_size,
        exchangeIsOpen: item.exchange_is_open === 1 || item.exchange_is_open === true,
        isTradingSuspended: item.is_trading_suspended === 1 || item.is_trading_suspended === true,
        tradeCount: item.trade_count,
      })).filter((item: any) => typeof item.symbol === 'string' && item.symbol.length > 0),
    }, {
      headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=900' },
    });
  } catch (error) {
    return NextResponse.json({
      error: error instanceof Error ? error.message : 'Could not load Deriv active symbols.',
    }, { status: 502 });
  }
}
