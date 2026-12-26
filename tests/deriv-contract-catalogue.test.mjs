import assert from 'node:assert/strict';

const endpoint = 'wss://api.derivws.com/trading/v1/options/ws/public';

function request(payload, expectedKey, reqId) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(endpoint);
    const timeout = setTimeout(() => finish(new Error(`Timed out waiting for ${expectedKey}.`)), 15000);
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      try { socket.close(); } catch {}
      if (error) reject(error);
      else resolve(value);
    };
    socket.addEventListener('open', () => socket.send(JSON.stringify({ ...payload, req_id: reqId })), { once: true });
    socket.addEventListener('message', (event) => {
      let response;
      try { response = JSON.parse(String(event.data)); } catch { return; }
      if (response.req_id !== reqId) return;
      if (response.error) return finish(new Error(response.error.message || `Deriv rejected ${expectedKey}.`));
      finish(null, response[expectedKey] ?? response.data?.[expectedKey]);
    });
    socket.addEventListener('error', () => finish(new Error(`Unable to reach Deriv for ${expectedKey}.`)), { once: true });
  });
}

const activeSymbols = await request({ active_symbols: 'full' }, 'active_symbols', 701);
assert.ok(Array.isArray(activeSymbols) && activeSymbols.length > 0, 'Deriv must return the full active-symbol list');

const targets = [
  { label: 'Crash 500', match: /crash\s*500/i },
  { label: 'Crash 1000', match: /crash\s*1000/i },
  { label: 'Volatility 75', match: /volatility\s*75/i },
];
const selected = targets.map((target) => {
  const item = activeSymbols.find((entry) => target.match.test([
    entry.underlying_symbol_name, entry.display_name, entry.underlying_symbol,
  ].filter(Boolean).join(' ')));
  assert.ok(item, `Deriv active_symbols must include ${target.label}; available symbols must not be hard-coded.`);
  return { label: target.label, symbol: item.underlying_symbol, displayName: item.underlying_symbol_name ?? item.display_name ?? item.underlying_symbol };
});

const audits = [];
for (let index = 0; index < selected.length; index += 1) {
  const target = selected[index];
  const catalogue = await request({ contracts_for: target.symbol }, 'contracts_for', 710 + index);
  assert.ok(Array.isArray(catalogue?.available), `Deriv must return available contracts for ${target.label} (${target.symbol}).`);
  assert.ok(catalogue.available.length > 0, `${target.label} must expose at least one available contract.`);
  for (const contract of catalogue.available) {
    assert.equal(typeof contract.contract_type, 'string', 'Every contract needs a contract_type');
    assert.ok(contract.contract_type.length > 0, 'contract_type cannot be empty');
  }
  const audit = Object.fromEntries(['MULTUP', 'MULTDOWN', 'ACCU', 'TURBOSLONG', 'TURBOSSHORT'].map((type) => {
    const contract = catalogue.available.find((item) => item.contract_type === type);
    return [type, contract ? {
      multiplierRange: contract.multiplier_range ?? null,
      growthRateRange: contract.growth_rate_range ?? null,
      cancellationRange: contract.cancellation_range ?? null,
      payoutChoices: contract.payout_choices ?? null,
      barrierChoices: contract.barrier_choices ?? null,
      expiryType: contract.expiry_type ?? null,
      minDuration: contract.min_contract_duration ?? null,
      maxDuration: contract.max_contract_duration ?? null,
      barriers: contract.barriers ?? null,
      minStake: contract.min_stake ?? null,
      maxStake: contract.max_stake ?? null,
      defaultStake: contract.default_stake ?? null,
    } : null];
  }));
  audits.push({ ...target, availableContractCount: catalogue.available.length, contractParameters: audit });
}

const multipliers = audits.map((item) => ({ label: item.label, range: item.contractParameters.MULTUP?.multiplierRange ?? null }));
assert.ok(multipliers.every((item) => Array.isArray(item.range) && item.range.length > 0), 'Each sample symbol must expose its own Deriv multiplier range.');
assert.notDeepEqual(multipliers[0].range, multipliers[1].range, 'Crash 500 and Crash 1000 multiplier ranges must be independently retrieved and may differ.');
assert.notDeepEqual(multipliers[0].range, multipliers[2].range, 'Crash 500 and Volatility 75 multiplier ranges must be independently retrieved and may differ.');
assert.notDeepEqual(multipliers[1].range, multipliers[2].range, 'Crash 1000 and Volatility 75 multiplier ranges must be independently retrieved and may differ.');

console.log(JSON.stringify({
  ok: true,
  activeSymbolCount: activeSymbols.length,
  testedSymbols: audits,
  note: 'Every audit value above is read from contracts_for for that exact underlying symbol. Null means Deriv did not offer that contract for that symbol.',
}, null, 2));
