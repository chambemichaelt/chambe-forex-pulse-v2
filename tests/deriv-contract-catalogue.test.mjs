import assert from 'node:assert/strict';

const symbol = process.env.DERIV_TEST_SYMBOL || 'R_100';
const endpoint = 'wss://api.derivws.com/trading/v1/options/ws/public';

const catalogue = await new Promise((resolve, reject) => {
  const socket = new WebSocket(endpoint);
  const timeout = setTimeout(() => {
    socket.close();
    reject(new Error('Timed out connecting to Deriv public contract catalogue.'));
  }, 15000);

  const finish = (error, value) => {
    clearTimeout(timeout);
    try { socket.close(); } catch {}
    if (error) reject(error);
    else resolve(value);
  };

  socket.addEventListener('open', () => {
    socket.send(JSON.stringify({ contracts_for: symbol, req_id: 701 }));
  }, { once: true });

  socket.addEventListener('message', (event) => {
    let payload;
    try { payload = JSON.parse(String(event.data)); } catch { return; }
    if (payload.req_id !== 701) return;
    if (payload.error) {
      finish(new Error(payload.error.message || 'Deriv rejected contracts_for.'));
      return;
    }
    finish(null, payload.contracts_for);
  });

  socket.addEventListener('error', () => {
    finish(new Error('Unable to reach Deriv public WebSocket.'));
  }, { once: true });
});

const activeSymbols = await new Promise((resolve, reject) => {
  const socket = new WebSocket(endpoint);
  const timeout = setTimeout(() => {
    try { socket.close(); } catch {}
    reject(new Error('Timed out connecting to Deriv active-symbol catalogue.'));
  }, 15000);
  const finish = (error, value) => {
    clearTimeout(timeout);
    try { socket.close(); } catch {}
    if (error) reject(error);
    else resolve(value);
  };
  socket.addEventListener('open', () => {
    socket.send(JSON.stringify({ active_symbols: 'full', req_id: 702 }));
  }, { once: true });
  socket.addEventListener('message', (event) => {
    let payload;
    try { payload = JSON.parse(String(event.data)); } catch { return; }
    if (payload.req_id !== 702) return;
    if (payload.error) {
      finish(new Error(payload.error.message || 'Deriv rejected active_symbols.'));
      return;
    }
    finish(null, payload.active_symbols ?? payload.data?.active_symbols ?? []);
  });
  socket.addEventListener('error', () => finish(new Error('Unable to reach Deriv active-symbol WebSocket.')), { once: true });
});

assert.ok(Array.isArray(activeSymbols), 'Deriv must return the full active-symbol list');
assert.ok(activeSymbols.length > 0, 'Deriv must expose active trading symbols');
assert.ok(activeSymbols.some((item) => typeof item.underlying_symbol === 'string'), 'Active symbols must include Deriv underlying_symbol values');

assert.ok(Array.isArray(catalogue.available), 'Deriv must return an available-contract list');
assert.ok(catalogue.available.length > 0, 'The selected underlying must expose at least one contract');

for (const contract of catalogue.available) {
  assert.equal(typeof contract.contract_type, 'string', 'Every contract needs a contract_type');
  assert.ok(contract.contract_type.length > 0, 'contract_type cannot be empty');
}

const types = [...new Set(catalogue.available.map((item) => item.contract_type))].sort();
const contractFieldAudit = ['MULTUP','ACCU','TURBOSLONG','DIGITMATCH','VANILLALONGCALL'].map((type) => {
  const contract = catalogue.available.find((item) => item.contract_type === type);
  if (!contract) return { type, available: false };
  return {
    type, available: true,
    multiplierRange: contract.multiplier_range ?? null,
    growthRateRange: contract.growth_rate_range ?? null,
    cancellationRange: contract.cancellation_range ?? null,
    payoutChoices: contract.payout_choices ?? null,
    lastDigitRange: contract.last_digit_range ?? null,
    barrierChoices: contract.barrier_choices ?? null,
    expiryType: contract.expiry_type ?? null,
    minDuration: contract.min_contract_duration ?? null,
    maxDuration: contract.max_contract_duration ?? null,
    barriers: contract.barriers ?? null,
    barrier: contract.barrier ?? null,
    highBarrier: contract.high_barrier ?? null,
    lowBarrier: contract.low_barrier ?? null,
    minStake: contract.min_stake ?? null,
    maxStake: contract.max_stake ?? null,
    defaultStake: contract.default_stake ?? null,
    payoutLimit: contract.payout_limit ?? null,
    displayNumberOfContracts: contract.display_number_of_contracts ?? null,
  };
});
console.log(JSON.stringify({
  ok: true,
  symbol,
  availableContractCount: catalogue.available.length,
  activeSymbolCount: activeSymbols.length,
  marketCategories: [...new Set(activeSymbols.map((item) => item.market).filter(Boolean))].sort(),
  contractTypes: types,
  contractFieldAudit,
}, null, 2));
