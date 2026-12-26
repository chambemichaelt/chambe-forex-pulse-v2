'use client';

import { useEffect, useMemo, useState } from 'react';
import { UserPanel } from './user-panel';
import type { ConnectionMode } from '@/lib/types';

type TradeContractType = string;

type Trade = {
  id: string;
  symbol: string;
  direction: TradeContractType;
  amount: number;
  price: number;
  commission: number;
  status: 'open' | 'closed';
  createdAt: string;
  broadcaster: string;
  followerCount: number;
};

type Summary = {
  totalVolume: number;
  totalCommission: number;
  openTrades: number;
  commissionRate: number;
};

type ForexPulseRole = 'owner' | 'broadcaster' | 'follower';

type LinkedAccount = {
  id: string;
  accountId: string;
  loginId: string;
  connectionType: 'oauth' | 'pat';
  scopes: string[];
  status: 'active' | 'paused' | 'inactive';
  selected: boolean;
  copyEnabled: boolean;
  maxStake: number;
  maxDailyStake: number;
};

type ExecutionOrder = {
  runId: string;
  signalId: string;
  symbol: string;
  direction: TradeContractType;
  accountId: string;
  currency: string;
  stake: number;
  status: string;
  contractId: number | null;
  profit: number | null;
  payout: number | null;
  errorMessage: string | null;
  createdAt: string;
  commissionAmount: number;
  commissionRate: number;
  transactionId?: number | null;
  buyPrice?: number | null;
};

type LinkedFollower = {
  id: string;
  userId: string;
  email: string;
  loginId: string;
  accountId: string;
  status: 'active' | 'paused' | 'inactive';
};

type CurrentUser = {
  id: string;
  role: ForexPulseRole;
  email: string;
  balance: number;
  currency: string;
  accountId: string;
  loginId: string;
};

const defaultForm = {
  symbol: 'R_100',
  contractType: 'CALL',
  allowEquals: false,
  amount: 1,
  duration: 5,
  durationUnit: 'm' as 's' | 'm' | 'h' | 'd' | 't',
  multiplier: 100,
  growthRate: 0.01,
  barrier: '',
  barrier2: '',
  cancellation: '',
  takeProfit: '',
  stopLoss: '',
  selectedTick: 1,
};

type DerivDurationUnit = 's' | 'm' | 'h' | 'd' | 't';

function parseDerivDuration(value?: string): { quantity: number; unit: DerivDurationUnit } | null {
  const match = value?.trim().match(/^(\d+)([smhdt])$/i);
  if (!match) return null;
  return { quantity: Number(match[1]), unit: match[2].toLowerCase() as DerivDurationUnit };
}

export type { ConnectionMode };

export function TradeDashboard() {
  const [loggedIn, setLoggedIn] = useState(false);
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [mode, setMode] = useState<ConnectionMode>('independent');
  const [trades, setTrades] = useState<Trade[]>([]);
  const [summary, setSummary] = useState<Summary>({
    totalVolume: 0,
    totalCommission: 0,
    openTrades: 0,
    commissionRate: 0.03,
  });
  const [form, setForm] = useState(defaultForm);
  const [contractCatalog, setContractCatalog] = useState<Array<{ contractType: string; category?: string; minDuration?: string; maxDuration?: string; barriers?: number }>>([]);
  const [activeSymbols, setActiveSymbols] = useState<Array<{ symbol: string; displayName: string; market?: string; submarket?: string }>>([]);
  const [symbolsLoading, setSymbolsLoading] = useState(false);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [accounts, setAccounts] = useState<LinkedAccount[]>([]);
  const [followers, setFollowers] = useState<LinkedFollower[]>([]);
  const [actionMessage, setActionMessage] = useState('');
  const [executingDemo, setExecutingDemo] = useState(false);
  const [executionMessage, setExecutionMessage] = useState('');
  const [executionOrders, setExecutionOrders] = useState<ExecutionOrder[]>([]);
  const [derivReport, setDerivReport] = useState<{ open: any[]; closed: any[]; accounts: Array<{ accountId: string; error?: string; closedCount: number }>; truncated: boolean }>({ open: [], closed: [], accounts: [], truncated: false });
  const [reportLoading, setReportLoading] = useState(false);
  const [reportOffset, setReportOffset] = useState(0);
  const [reportHasMore, setReportHasMore] = useState(false);
  const [quote, setQuote] = useState<{ askPrice: number; payout: number | null; spot: number | null; longcode: string; currency: string } | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState('');
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const error = params.get('error');
    if (!error) return;
    const messages: Record<string, string> = {
      access_denied: 'Deriv sign-in was cancelled. Please try again.',
      token_exchange_failed: 'Deriv authorised the request, but Forex Pulse could not exchange the login code. Please retry once.',
      no_access_token: 'Deriv did not return an access token. Please retry the connection.',
      registration_required: 'This Deriv account is not linked to an existing Forex Pulse profile. Please contact the administrator to link it.',
      owner_setup_required: 'Administrator setup is incomplete. The owner email and Deriv account ID must be configured before the administrator can sign in.',
      oauth_failed: 'Deriv sign-in returned to Forex Pulse, but account linking failed. The administrator should check the connection configuration.',
    };
    setAuthError(messages[error] || 'Sign-in could not be completed. Please contact Forex Pulse support.');
    window.history.replaceState({}, '', window.location.pathname);
  }, []);

  useEffect(() => {
    // Check authentication and load the Forex Pulse role.
    const checkAuth = async () => {
      try {
        const res = await fetch('/api/auth/user');

        if (res.ok) {
          const data = await res.json();
          setCurrentUser(data.user ?? null);
          setLoggedIn(Boolean(data.user));
        } else {
          setCurrentUser(null);
          setLoggedIn(false);
        }
      } catch {
        setCurrentUser(null);
        setLoggedIn(false);
      } finally {
        setLoading(false);
      }
    };

    checkAuth();
  }, []);

  useEffect(() => {
    if (!loggedIn) return;

    const load = async () => {
      try {
        const res = await fetch('/api/trades');
        const data = await res.json();
        setTrades(data.trades ?? []);
      } catch {
        setTrades([]);
      }
    };

    load();
    const interval = setInterval(load, 5000);
    return () => clearInterval(interval);
  }, [loggedIn]);

  useEffect(() => {
    if (!loggedIn) return;

    const loadSummary = async () => {
      try {
        const res = await fetch('/api/commission');
        const data = await res.json();
        setSummary({
          totalVolume: data.totalVolume ?? 0,
          totalCommission: data.totalCommission ?? 0,
          openTrades: data.openTrades ?? 0,
          commissionRate: data.commissionRate ?? 0.03,
        });
      } catch {
        setSummary({ totalVolume: 0, totalCommission: 0, openTrades: 0, commissionRate: 0.03 });
      }
    };

    loadSummary();
    const interval = setInterval(loadSummary, 5000);
    return () => clearInterval(interval);
  }, [loggedIn]);

  const canBroadcast =
    currentUser?.role === 'owner' ||
    currentUser?.role === 'broadcaster';

  const selectedContract = contractCatalog.find((item) => item.contractType === form.contractType);
  const minContractDuration = parseDerivDuration(selectedContract?.minDuration);
  const maxContractDuration = parseDerivDuration(selectedContract?.maxDuration);
  const sameDurationUnit = Boolean(minContractDuration && maxContractDuration && minContractDuration.unit === maxContractDuration.unit);
  const durationUnits: DerivDurationUnit[] = sameDurationUnit && minContractDuration
    ? [minContractDuration.unit]
    : ['t', 's', 'm', 'h', 'd'];
  const durationMin = sameDurationUnit && minContractDuration ? minContractDuration.quantity : 1;
  const durationMax = sameDurationUnit && maxContractDuration ? maxContractDuration.quantity : 99999999;

  useEffect(() => {
    let cancelled = false;
    setSymbolsLoading(true);
    fetch('/api/deriv/symbols', { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Unable to load Deriv markets');
        return Array.isArray(data.symbols) ? data.symbols : [];
      })
      .then((symbols) => {
        if (cancelled) return;
        setActiveSymbols(symbols);
        if (symbols.length) {
          setForm((current) => symbols.some((item: any) => item.symbol === current.symbol)
            ? current
            : { ...current, symbol: symbols[0].symbol });
        }
      })
      .catch(() => { if (!cancelled) setActiveSymbols([]); })
      .finally(() => { if (!cancelled) setSymbolsLoading(false); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setCatalogLoading(true);
    fetch(`/api/deriv/contracts?symbol=${encodeURIComponent(form.symbol)}`, { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Unable to load Deriv contract catalogue');
        return Array.isArray(data.contracts) ? data.contracts : [];
      })
      .then((contracts) => {
        if (cancelled) return;
        setContractCatalog(contracts);
        setForm((current) => {
          const selected = contracts.some((item: any) => item.contractType === current.contractType)
            ? contracts.find((item: any) => item.contractType === current.contractType)
            : contracts[0];
          const minimum = parseDerivDuration(selected?.minDuration);
          return {
            ...current,
            contractType: selected?.contractType || 'CALL',
            ...(minimum ? { duration: minimum.quantity, durationUnit: minimum.unit } : {}),
          };
        });
      })
      .catch(() => {
        if (!cancelled) setContractCatalog([]);
      })
      .finally(() => {
        if (!cancelled) setCatalogLoading(false);
      });
    return () => { cancelled = true; };
  }, [form.symbol]);

  useEffect(() => {
    if (!loggedIn || !form.symbol || !form.contractType || contractCatalog.length === 0) {
      setQuote(null);
      setQuoteError('');
      return;
    }
    let cancelled = false;
    setQuoteLoading(true);
    setQuoteError('');
    const timer = setTimeout(async () => {
      try {
        const contractType = form.allowEquals && form.contractType === 'CALL'
          ? 'CALLE'
          : form.allowEquals && form.contractType === 'PUT' ? 'PUTE' : form.contractType;
        const parameters: Record<string, unknown> = {};
        if (form.barrier.trim()) parameters.barrier = form.barrier.trim();
        if (form.barrier2.trim()) parameters.barrier2 = form.barrier2.trim();
        if (['MULTUP','MULTDOWN'].includes(form.contractType)) {
          parameters.multiplier = form.multiplier;
          if (form.cancellation) parameters.cancellation = form.cancellation;
        }
        if (form.contractType === 'ACCU') parameters.growth_rate = form.growthRate;
        if (['TICKHIGH','TICKLOW'].includes(form.contractType)) parameters.selected_tick = form.selectedTick;
        if (form.takeProfit || form.stopLoss) {
          parameters.limit_order = {
            ...(form.takeProfit ? { take_profit: Number(form.takeProfit) } : {}),
            ...(form.stopLoss ? { stop_loss: Number(form.stopLoss) } : {}),
          };
        }
        const response = await fetch('/api/deriv/proposal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            symbol: form.symbol,
            contractType,
            amount: form.amount,
            duration: form.duration,
            durationUnit: form.durationUnit,
            currency: currentUser?.currency || 'USD',
            parameters,
          }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Deriv quote unavailable');
        if (!cancelled) setQuote(data);
      } catch (error) {
        if (!cancelled) {
          setQuote(null);
          setQuoteError(error instanceof Error ? error.message : 'Deriv quote unavailable');
        }
      } finally {
        if (!cancelled) setQuoteLoading(false);
      }
    }, 450);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [loggedIn, form.symbol, form.contractType, form.allowEquals, form.amount, form.duration, form.durationUnit, form.multiplier, form.growthRate, form.barrier, form.barrier2, form.cancellation, form.takeProfit, form.stopLoss, form.selectedTick, currentUser?.currency, contractCatalog.length]);

  useEffect(() => {
    if (!loggedIn) {
      setAccounts([]);
      return;
    }
    const loadAccounts = async () => {
      try {
        const response = await fetch('/api/deriv/accounts', { cache: 'no-store' });
        const data = await response.json();
        setAccounts(response.ok ? data.accounts ?? [] : []);
      } catch {
        setAccounts([]);
      }
    };
    loadAccounts();
    const interval = setInterval(loadAccounts, 15000);
    return () => clearInterval(interval);
  }, [loggedIn]);

  useEffect(() => {
    if (!loggedIn) {
      setDerivReport({ open: [], closed: [], accounts: [], truncated: false });
      return;
    }
    let cancelled = false;
    const loadReport = async () => {
      setReportLoading(true);
      try {
        const response = await fetch(`/api/deriv/report?offset=${reportOffset}`, { cache: 'no-store' });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Unable to load Deriv report');
        if (!cancelled) { setDerivReport({ open: data.open ?? [], closed: data.closed ?? [], accounts: data.accounts ?? [], truncated: Boolean(data.truncated) }); setReportHasMore(Boolean(data.hasMore)); }
      } catch (error) {
        if (!cancelled) setActionMessage(error instanceof Error ? error.message : 'Deriv report unavailable');
      } finally {
        if (!cancelled) setReportLoading(false);
      }
    };
    loadReport();
    const interval = setInterval(loadReport, 60000);
    return () => { cancelled = true; clearInterval(interval); };
  }, [loggedIn, reportOffset]);

  useEffect(() => {
    if (!loggedIn) {
      setExecutionOrders([]);
      return;
    }
    const loadExecutions = async () => {
      try {
        if (canBroadcast) {
          await fetch('/api/trade/reconcile', { method: 'POST' });
        }
        const response = await fetch('/api/trade/executions', { cache: 'no-store' });
        const data = await response.json();
        setExecutionOrders(response.ok ? data.executions ?? [] : []);
      } catch {
        setExecutionOrders([]);
      }
    };
    loadExecutions();
    const interval = setInterval(loadExecutions, 60000);
    return () => clearInterval(interval);
  }, [loggedIn, canBroadcast]);

  useEffect(() => {
    if (!loggedIn || !canBroadcast) {
      setFollowers([]);
      return;
    }
    const loadFollowers = async () => {
      try {
        const response = await fetch('/api/followers/list', { cache: 'no-store' });
        const data = await response.json();
        setFollowers(response.ok ? data.followers ?? [] : []);
      } catch {
        setFollowers([]);
      }
    };
    loadFollowers();
    const interval = setInterval(loadFollowers, 15000);
    return () => clearInterval(interval);
  }, [loggedIn, canBroadcast]);

  const disconnectAccount = async (accountId: string) => {
    setActionMessage('');
    try {
      const response = await fetch('/api/deriv/accounts', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to disconnect account');
      const remaining = accounts.filter((account) => account.accountId !== accountId && account.status === 'active');
      setAccounts((current) => current.filter((account) => account.accountId !== accountId));
      if (currentUser?.accountId === accountId) {
        if (remaining[0]) {
          const selectResponse = await fetch('/api/deriv/select-account', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ accountId: remaining[0].accountId }),
          });
          if (!selectResponse.ok) {
            await fetch('/api/auth/logout', { method: 'POST' });
            window.location.href = '/';
            return;
          }
          window.location.reload();
          return;
        }
        await fetch('/api/auth/logout', { method: 'POST' });
        window.location.href = '/';
        return;
      }
      setActionMessage(`Deriv account ${accountId} disconnected.`);
    } catch (error) {
      setActionMessage(error instanceof Error ? error.message : 'Unable to disconnect account');
    }
  };

  const updateDemoCopy = async (account: LinkedAccount, copyEnabled: boolean) => {
    setActionMessage('');
    try {
      const response = await fetch('/api/deriv/execution-settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: account.accountId,
          copyEnabled,
          maxStake: account.maxStake,
          maxDailyStake: account.maxDailyStake,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to update demo copy settings');
      setAccounts((current) => current.map((item) =>
        item.accountId === account.accountId ? { ...item, copyEnabled } : item
      ));
      setActionMessage(`Demo copy ${copyEnabled ? 'enabled' : 'disabled'} for ${account.accountId}.`);
    } catch (error) {
      setActionMessage(error instanceof Error ? error.message : 'Unable to update demo copy settings');
    }
  };

  const executeDemoSignal = async () => {
    setExecutingDemo(true);
    setExecutionMessage('');
    try {
      const response = await fetch('/api/trade/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          signalId: crypto.randomUUID(),
          symbol: form.symbol,
          contractType: form.allowEquals && form.contractType === 'CALL' ? 'CALLE' : form.allowEquals && form.contractType === 'PUT' ? 'PUTE' : form.contractType,
          stake: form.amount,
          contractParameters: {
            duration: form.duration,
            duration_unit: form.durationUnit,
            ...(form.barrier.trim() ? { barrier: form.barrier.trim() } : {}),
            ...(form.barrier2.trim() ? { barrier2: form.barrier2.trim() } : {}),
            ...(form.contractType === 'MULTUP' || form.contractType === 'MULTDOWN'
              ? { multiplier: form.multiplier }
              : {}),
            ...(form.contractType === 'ACCU' ? { growth_rate: form.growthRate } : {}),
            ...(['TICKHIGH','TICKLOW'].includes(form.contractType) ? { selected_tick: form.selectedTick } : {}),
            ...(form.cancellation ? { cancellation: form.cancellation } : {}),
            ...(form.takeProfit || form.stopLoss
              ? { limit_order: {
                  ...(form.takeProfit ? { take_profit: Number(form.takeProfit) } : {}),
                  ...(form.stopLoss ? { stop_loss: Number(form.stopLoss) } : {}),
                } }
              : {}),
          },
        }),
      });
      const data = await response.json();
      if (!response.ok && !data.orders) throw new Error(data.error || data.message || 'Demo execution failed');
      const successful = Number(data.executed || 0);
      const failed = Number(data.failed || 0);
      setExecutionMessage(`${data.message || 'Demo execution completed'} Successful: ${successful}. Failed: ${failed}. Skipped: ${(data.skipped || []).length}.`);
    } catch (error) {
      setExecutionMessage(error instanceof Error ? error.message : 'Demo execution failed');
    } finally {
      setExecutingDemo(false);
    }
  };

  const selectAccount = async (accountId: string) => {
    setActionMessage('');
    try {
      const response = await fetch('/api/deriv/select-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to select account');
      window.location.reload();
    } catch (error) {
      setActionMessage(error instanceof Error ? error.message : 'Unable to select account');
    }
  };

  const setFollowerStatus = async (followerId: string, status: 'active' | 'paused') => {
    setActionMessage('');
    try {
      const response = await fetch('/api/followers/manage', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ followerId, status }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to update follower');
      setFollowers((current) => current.map((follower) =>
        follower.id === followerId ? { ...follower, status } : follower
      ));
      setActionMessage(`Follower account status changed to ${status}.`);
    } catch (error) {
      setActionMessage(error instanceof Error ? error.message : 'Unable to update follower');
    }
  };

  const roleLabel =
    currentUser?.role === 'owner'
      ? 'Owner / Admin'
      : currentUser?.role === 'broadcaster'
        ? 'Broadcaster'
        : 'Follower';

  const statCards = useMemo(
    () => [
      { label: 'Open Trades', value: String(summary.openTrades), accent: '#60a5fa' },
      { label: 'Role', value: roleLabel, accent: '#34d399' },
      { label: 'Volume', value: `$${summary.totalVolume.toFixed(2)}`, accent: '#fbbf24' },
      { label: '3% Fee', value: `$${summary.totalCommission.toFixed(2)}`, accent: '#f87171' },
    ],
    [summary]
  );

  if (loading) {
    return (
      <main className="page-shell">
        <div className="app-frame">
          <header className="topbar">
            <div>
              <div className="eyebrow">Copy Trader</div>
              <h1>Forex Pulse</h1>
            </div>
          </header>
          <div className="auth-card">
            <p>Loading...</p>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="page-shell">
      <div className="app-frame">
        <header className="topbar">
          <div>
            <div className="eyebrow">Copy Trader</div>
            <h1>Forex Pulse</h1>
          </div>

          <div className="header-actions">
            <div className="badge pill-success">Live execution off · 3% fee configured</div>
          </div>
        </header>

        {!loggedIn ? (
          <section className="glass-card auth-card">
            <h2>Welcome to Forex Pulse</h2>
            {authError ? <p className="error-message" role="alert">{authError}</p> : null}
            <p>Already have a Forex Pulse profile? Continue securely with Deriv. Your linked account will open your existing profile.</p>
            <a href="/api/deriv/login" className="primary-button full button-link">
              Continue with Deriv · Existing Profile
            </a>
            <p className="feed-meta">New to Forex Pulse?</p>
            <a href="/register" className="button-link secondary-link">
              Create a Customer Profile
            </a>
          </section>
        ) : (
          <>
            <section className="stats-grid">
              {statCards.map((card) => (
                <div key={card.label} className="glass-card stat-card" style={{ borderTop: `2px solid ${card.accent}` }}>
                  <div className="tiny-label">{card.label}</div>
                  <div className="stat-value">{card.value}</div>
                </div>
              ))}
            </section>

            <section className="mode-row glass-card">
              <div>
                <div className="mode-label">Forex Pulse role</div>
                <div className="feed-meta">{roleLabel}</div>
              </div>

              <div className="mode-switches">
                {(
                  canBroadcast
                    ? (['broadcast', 'read-only', 'independent'] as ConnectionMode[])
                    : (['read-only', 'independent'] as ConnectionMode[])
                ).map((item) => (
                  <button
                    key={item}
                    className={mode === item ? 'mode-button active' : 'mode-button'}
                    disabled={item === 'broadcast'}
                    onClick={() => setMode(item)}
                  >
                    {item === 'broadcast'
                      ? 'Broadcast'
                      : item === 'read-only'
                        ? 'Read only'
                        : 'Independent'}
                  </button>
                ))}
              </div>
            </section>

            <section className="main-grid">
              <div className="glass-card panel">
                <div className="panel-header">
                  <h3>{canBroadcast ? 'Broadcast command centre' : 'Follower trading panel'}</h3>
                  <span className="live-pill">Read only</span>
                </div>

                <div className="trade-form-grid">
                  <label>
                    <span>Symbol</span>
                    <select value={form.symbol} onChange={(event) => setForm({ ...form, symbol: event.target.value })} disabled={symbolsLoading || activeSymbols.length === 0}>
                      {activeSymbols.map((item) => (
                        <option key={item.symbol} value={item.symbol}>{item.displayName}</option>
                      ))}
                      {activeSymbols.length === 0 ? <option value={form.symbol}>{symbolsLoading ? 'Loading Deriv markets…' : form.symbol}</option> : null}
                    </select>
                  </label>

                  <label>
                    <span>Contract type {catalogLoading ? '(loading…)' : ''}</span>
                    <select value={form.contractType} onChange={(event) => {
                      const contractType = event.target.value;
                      const selected = contractCatalog.find((item) => item.contractType === contractType);
                      const minimum = parseDerivDuration(selected?.minDuration);
                      setForm({ ...form, contractType, ...(minimum ? { duration: minimum.quantity, durationUnit: minimum.unit } : {}) });
                    }}>
                      {contractCatalog.map((item) => (
                        <option key={item.contractType} value={item.contractType}>{item.contractType}</option>
                      ))}
                    </select>
                  </label>

                  {form.contractType === 'CALL' || form.contractType === 'PUT' ? (
                    <label>
                      <span>Direction</span>
                      <div className="mode-switches">
                        <button type="button" className={form.contractType === 'CALL' ? 'mode-button active' : 'mode-button'} onClick={() => setForm({ ...form, contractType: 'CALL' })}>Rise</button>
                        <button type="button" className={form.contractType === 'PUT' ? 'mode-button active' : 'mode-button'} onClick={() => setForm({ ...form, contractType: 'PUT' })}>Fall</button>
                      </div>
                      <span className="feed-meta">
                        <input type="checkbox" checked={form.allowEquals} onChange={(event) => setForm({ ...form, allowEquals: event.target.checked })} /> Allow equals
                      </span>
                    </label>
                  ) : null}

                  {contractCatalog.length === 0 && !catalogLoading ? (
                    <div className="feed-meta">Deriv has not returned any available contracts for this market. Choose another active market.</div>
                  ) : null}

                  <label>
                    <span>Demo stake</span>
                    <input type="number" min="0.35" max="1" step="0.01" value={form.amount} onChange={(event) => setForm({ ...form, amount: Math.min(1, Math.max(0.35, Number(event.target.value) || 0.35)) })} />
                  </label>

                  <label>
                    <span>Duration {selectedContract?.minDuration || selectedContract?.maxDuration ? `(${selectedContract.minDuration || '—'} to ${selectedContract.maxDuration || '—'})` : ''}</span>
                    <input type="number" min={durationMin} max={durationMax} value={form.duration} onChange={(event) => setForm({ ...form, duration: Math.min(durationMax, Math.max(durationMin, Number(event.target.value) || durationMin)) })} />
                  </label>

                  <label>
                    <span>Duration unit</span>
                    <select value={form.durationUnit} onChange={(event) => {
                      const unit = event.target.value as typeof form.durationUnit;
                      setForm({ ...form, durationUnit: unit, duration: unit === minContractDuration?.unit ? Math.max(minContractDuration.quantity, Math.min(maxContractDuration?.quantity ?? 99999999, form.duration)) : form.duration });
                    }}>
                      {durationUnits.map((unit) => <option key={unit} value={unit}>{({ s: 'Seconds', m: 'Minutes', h: 'Hours', d: 'Days', t: 'Ticks' } as const)[unit]}</option>)}
                    </select>
                  </label>

                  {['TICKHIGH','TICKLOW'].includes(form.contractType) ? (
                    <label>
                      <span>Selected tick</span>
                      <input type="number" min="1" step="1" value={form.selectedTick} onChange={(event) => setForm({ ...form, selectedTick: Math.max(1, Number(event.target.value) || 1) })} />
                    </label>
                  ) : null}

                  {form.contractType === 'MULTUP' || form.contractType === 'MULTDOWN' ? (
                    <label>
                      <span>Multiplier</span>
                      <input type="number" min="1" value={form.multiplier} onChange={(event) => setForm({ ...form, multiplier: Math.max(1, Number(event.target.value) || 1) })} />
                    </label>
                  ) : null}

                  {form.contractType === 'ACCU' ? (
                    <label>
                      <span>Accumulator growth rate</span>
                      <input type="number" min="0.001" step="0.001" value={form.growthRate} onChange={(event) => setForm({ ...form, growthRate: Math.max(0.001, Number(event.target.value) || 0.001) })} />
                    </label>
                  ) : null}

                  {(['VANILLALONGCALL','VANILLALONGPUT','ONETOUCH','NOTOUCH','EXPIRYRANGE','EXPIRYRANGEE','RANGE','ASIAND','ASIANU','HIGHER','LOWER','DIGITDIFF','DIGITMATCH','DIGITOVER','DIGITUNDER','TURBOSLONG','TURBOSSHORT'].includes(form.contractType) || Number(contractCatalog.find((item) => item.contractType === form.contractType)?.barriers ?? 0) > 0) ? (
                    <label>
                      <span>Barrier / strike</span>
                      <input type="text" value={form.barrier} onChange={(event) => setForm({ ...form, barrier: event.target.value })} placeholder="e.g. 1000 or +10" />
                    </label>
                  ) : null}

                  {(['EXPIRYRANGE','EXPIRYRANGEE','RANGE'].includes(form.contractType) || Number(contractCatalog.find((item) => item.contractType === form.contractType)?.barriers ?? 0) > 1) ? (
                    <label>
                      <span>Second barrier</span>
                      <input type="text" value={form.barrier2} onChange={(event) => setForm({ ...form, barrier2: event.target.value })} placeholder="Upper / lower barrier" />
                    </label>
                  ) : null}

                  {form.contractType === 'MULTUP' || form.contractType === 'MULTDOWN' ? (
                    <label>
                      <span>Cancellation</span>
                      <select value={form.cancellation} onChange={(event) => setForm({ ...form, cancellation: event.target.value })}>
                        <option value="">No cancellation</option>
                        <option value="5m">5 minutes</option>
                        <option value="10m">10 minutes</option>
                        <option value="15m">15 minutes</option>
                        <option value="30m">30 minutes</option>
                        <option value="1h">1 hour</option>
                      </select>
                    </label>
                  ) : null}

                  {['MULTUP','MULTDOWN','ACCU'].includes(form.contractType) ? (
                    <>
                      <label>
                        <span>Take profit (optional)</span>
                        <input type="number" min="0.01" step="0.01" value={form.takeProfit} onChange={(event) => setForm({ ...form, takeProfit: event.target.value })} />
                      </label>
                      <label>
                        <span>Stop loss (optional)</span>
                        <input type="number" min="0.01" step="0.01" value={form.stopLoss} onChange={(event) => setForm({ ...form, stopLoss: event.target.value })} />
                      </label>
                    </>
                  ) : null}
                </div>

                <div className="glass-card panel" style={{ marginTop: 12 }}>
                  <div className="panel-header compact">
                    <h3>Deriv live price proposal</h3>
                    <span className="live-pill">{quoteLoading ? 'Quoting…' : quote ? 'Quote received' : 'Waiting for valid setup'}</span>
                  </div>
                  {quote ? (
                    <>
                      <div className="stats-grid">
                        <div className="stat-card"><div className="tiny-label">Stake / ask price</div><div className="stat-value">{quote.askPrice.toFixed(2)} {quote.currency}</div></div>
                        <div className="stat-card"><div className="tiny-label">Potential payout</div><div className="stat-value">{quote.payout === null ? '—' : quote.payout.toFixed(2) + ' ' + quote.currency}</div></div>
                        <div className="stat-card"><div className="tiny-label">Entry spot</div><div className="stat-value">{quote.spot === null ? '—' : quote.spot}</div></div>
                      </div>
                      {quote.longcode ? <div className="feed-meta">{quote.longcode}</div> : null}
                    </>
                  ) : <div className="feed-meta">{quoteError || (quoteLoading ? 'Requesting the current Deriv proposal…' : 'Choose a market and available contract to request a quote.')}</div>}
                </div>

                {canBroadcast ? (
                  <div>
                    <button className="success-button full" onClick={executeDemoSignal} disabled={executingDemo}>
                      {executingDemo ? 'Executing demo accounts…' : 'Execute DEMO signal'}
                    </button>
                    <div className="feed-meta">
                      Demo accounts only. Real-money accounts are blocked. Each customer must enable demo copy for their own account.
                    </div>
                    {executionMessage ? <div className="feed-meta">{executionMessage}</div> : null}
                  </div>
                ) : (
                  <div className="feed-meta">
                    Broadcasting is available to authorised broadcaster accounts.
                  </div>
                )}

                <div className="feed-block">
                  <h4>Recent trade feed</h4>
                  <div className="feed-list">
                    {trades.slice(0, 6).map((trade) => (
                      <div key={trade.id} className="feed-item">
                        <div>
                          <div className="feed-symbol">{trade.symbol}</div>
                          <div className="feed-meta">{trade.direction} • {new Date(trade.createdAt).toLocaleTimeString()}</div>
                        </div>
                        <div className="feed-side">
                          <div>{trade.amount}</div>
                          <div className={trade.direction === 'CALL' ? 'gain' : 'loss'}>{trade.direction}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="feed-block">
                  <h4>Recent demo executions</h4>
                  <div className="feed-list">
                    {executionOrders.slice(0, 10).map((order) => (
                      <div key={`${order.runId}:${order.accountId}`} className="feed-item">
                        <div>
                          <div className="feed-symbol">{order.symbol} · {order.direction}</div>
                          <div className="feed-meta">{order.accountId} · {order.stake} {order.currency} · {new Date(order.createdAt).toLocaleString()}</div>
                          <div className="feed-meta">{order.errorMessage || (order.contractId ? `Contract #${order.contractId}` : 'No contract ID')}{order.status === 'closed' && order.profit !== null ? ` · P/L ${order.profit.toFixed(2)} ${order.currency}` : ''}</div>
                          {order.commissionAmount > 0 ? <div className="feed-meta">3% commission accrued: {order.commissionAmount.toFixed(2)} {order.currency}</div> : null}
                        </div>
                        <div className="feed-side">
                          <div>{order.status.toUpperCase()}</div>
                        </div>
                      </div>
                    ))}
                    {executionOrders.length === 0 ? <div className="feed-meta">No demo execution history yet.</div> : null}
                  </div>
                </div>

                <div className="feed-block">
                  <h4>Closed orders</h4>
                  <div className="feed-list">
                    {executionOrders.filter((order) => order.status === 'closed').slice(0, 10).map((order) => (
                      <div key={`closed:${order.runId}:${order.accountId}`} className="feed-item">
                        <div>
                          <div className="feed-symbol">{order.symbol} · {order.direction}</div>
                          <div className="feed-meta">{order.accountId} · Contract #{order.contractId ?? '—'} · {new Date(order.createdAt).toLocaleString()}</div>
                          <div className="feed-meta">P/L: {order.profit === null ? 'Pending' : `${order.profit.toFixed(2)} ${order.currency}`} · Commission: {order.commissionAmount.toFixed(2)} {order.currency}</div>
                        </div>
                        <div className="feed-side"><div>CLOSED</div></div>
                      </div>
                    ))}
                    {executionOrders.every((order) => order.status !== 'closed') ? <div className="feed-meta">No closed orders recorded yet.</div> : null}
                  </div>
                </div>

                <div className="feed-block">
                  <h4>Commission earned · 3%</h4>
                  <div className="feed-list">
                    <div className="feed-item">
                      <div>
                        <div className="feed-symbol">Accrued commission</div>
                        <div className="feed-meta">Calculated only on verified copied demo orders. No money is deducted while live execution is off.</div>
                      </div>
                      <div className="feed-side"><div>{summary.totalCommission.toFixed(2)}</div></div>
                    </div>
                    {executionOrders.filter((order) => order.commissionAmount > 0).slice(0, 10).map((order) => (
                      <div key={`fee:${order.runId}:${order.accountId}`} className="feed-item">
                        <div>
                          <div className="feed-symbol">{order.accountId} · {order.symbol}</div>
                          <div className="feed-meta">{new Date(order.createdAt).toLocaleString()} · {order.status.toUpperCase()}</div>
                        </div>
                        <div className="feed-side"><div>{order.commissionAmount.toFixed(2)} {order.currency}</div></div>
                      </div>
                    ))}
                    {executionOrders.every((order) => order.commissionAmount <= 0) ? <div className="feed-meta">Commission will appear here after a copied demo order is confirmed.</div> : null}
                  </div>
                </div>
              </div>

              <div className="side-stack">
                <UserPanel onLogout={() => setLoggedIn(false)} />

                <div className="glass-card panel">
                  <div className="panel-header compact">
                    <h3>My Deriv accounts</h3>
                    <span className="tiny-label">{accounts.length} linked</span>
                  </div>
                  {accounts.length === 0 ? (
                    <div className="feed-meta">No linked Deriv accounts. Connect an account to continue.</div>
                  ) : (
                    <div className="feed-list">
                      {accounts.map((account) => (
                        <div key={account.id} className="feed-item">
                          <div>
                            <div className="feed-symbol">{account.loginId || account.accountId}</div>
                            <div className="feed-meta">{account.accountId} · {account.connectionType.toUpperCase()} · {account.status}{account.selected ? ' · SELECTED' : ''}</div>
                            <div className="feed-meta">Demo copy: {account.copyEnabled ? 'ON' : 'OFF'} · Max {account.maxStake} · Daily cap {account.maxDailyStake}</div>
                          </div>
                          <div className="mode-switches">
                            {!account.selected && account.status === 'active' ? (
                              <button className="mode-button" onClick={() => selectAccount(account.accountId)}>Use</button>
                            ) : null}
                            {account.status === 'active' ? (
                              <button className="mode-button" onClick={() => updateDemoCopy(account, !account.copyEnabled)}>
                                {account.copyEnabled ? 'Disable copy' : 'Enable demo copy'}
                              </button>
                            ) : null}
                            <button className="mode-button" onClick={() => disconnectAccount(account.accountId)}>Disconnect</button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {canBroadcast ? (
                  <div className="glass-card panel">
                    <div className="panel-header compact">
                      <h3>Follower accounts</h3>
                      <span className="tiny-label">{followers.length} linked</span>
                    </div>
                    {followers.length === 0 ? (
                      <div className="feed-meta">No follower accounts are linked to this broadcaster yet.</div>
                    ) : (
                      <div className="feed-list">
                        {followers.map((follower) => (
                          <div key={follower.id} className="feed-item">
                            <div>
                              <div className="feed-symbol">{follower.email}</div>
                              <div className="feed-meta">{follower.loginId} · {follower.accountId} · {follower.status}</div>
                            </div>
                            <button
                              className="mode-button"
                              onClick={() => setFollowerStatus(follower.id, follower.status === 'active' ? 'paused' : 'active')}
                            >
                              {follower.status === 'active' ? 'Pause' : 'Activate'}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : null}

                {actionMessage ? <div className="feed-meta">{actionMessage}</div> : null}

                <div className="glass-card panel">
                  <h3>Commission rules</h3>
                  <ul className="rules-list">
                    <li>3% fee configured; not active while live execution is disabled</li>
                    <li>Will apply only after verified follower execution</li>
                    <li>Independent follower trades still tracked</li>
                    <li>Master trade feed broadcasts to all followers</li>
                  </ul>
                </div>
              </div>
            </section>

            <section className="glass-card panel">
              <div className="panel-header">
                <h3>Reports · Deriv account history</h3>
                <span className="live-pill">{reportLoading ? 'Refreshing…' : 'Synced from Deriv'}</span>
              </div>
              <div className="stats-grid">
                <div className="stat-card"><div className="tiny-label">Open positions</div><div className="stat-value">{derivReport.open.length}</div></div>
                <div className="stat-card"><div className="tiny-label">Closed contracts loaded</div><div className="stat-value">{derivReport.closed.length}</div></div>
                <div className="stat-card"><div className="tiny-label">3% accrued commission</div><div className="stat-value">{summary.totalCommission.toFixed(2)}</div></div>
                <div className="stat-card"><div className="tiny-label">Copy-trade volume</div><div className="stat-value">{summary.totalVolume.toFixed(2)}</div></div>
              </div>
              {derivReport.accounts.filter((item) => item.error).map((item) => <div key={item.accountId} className="feed-meta">{item.accountId}: {item.error}</div>)}
              <div className="feed-block">
                <h4>Open positions</h4>
                <div className="feed-list">
                  {derivReport.open.map((trade: any, index: number) => <div className="feed-item" key={String(trade.contract_id ?? index)}>
                    <div><div className="feed-symbol">{trade.underlying_symbol ?? trade.symbol ?? 'Deriv contract'} · {trade.contract_type ?? '—'}</div><div className="feed-meta">{trade.accountId} · #{trade.contract_id} · Buy {trade.buy_price ?? '—'} · Current {trade.bid_price ?? '—'}</div>{executionOrders.find((order) => order.contractId === Number(trade.contract_id) && order.accountId === trade.accountId)?.commissionAmount ? <div className="feed-meta">ForexPulse 3% commission: {executionOrders.find((order) => order.contractId === Number(trade.contract_id) && order.accountId === trade.accountId)?.commissionAmount.toFixed(2)}</div> : null}</div>
                    <div className="feed-side"><div>{trade.profit ?? '—'} {trade.currency ?? ''}</div><div>OPEN</div></div>
                  </div>)}
                  {derivReport.open.length === 0 ? <div className="feed-meta">No open Deriv positions on linked accounts.</div> : null}
                </div>
              </div>
              <div className="feed-block">
                <h4>Closed contracts · Deriv profit table</h4>
                <div className="feed-list">
                  {derivReport.closed.slice(0, 50).map((trade: any, index: number) => {
                    const pnl = Number(trade.sell_price ?? 0) - Number(trade.buy_price ?? 0);
                    return <div className="feed-item" key={String(trade.contract_id ?? index)}>
                      <div><div className="feed-symbol">{trade.underlying_symbol ?? '—'} · {trade.contract_type ?? '—'}</div><div className="feed-meta">{trade.accountId} · #{trade.contract_id} · {trade.longcode ?? trade.shortcode ?? ''}</div><div className="feed-meta">{trade.purchase_time ? new Date(Number(trade.purchase_time) * 1000).toLocaleString() : ''} · Stake {trade.buy_price ?? '—'} · Payout {trade.payout ?? '—'}</div>{executionOrders.find((order) => order.contractId === Number(trade.contract_id) && order.accountId === trade.accountId)?.commissionAmount ? <div className="feed-meta">ForexPulse 3% commission: {executionOrders.find((order) => order.contractId === Number(trade.contract_id) && order.accountId === trade.accountId)?.commissionAmount.toFixed(2)}</div> : <div className="feed-meta">No ForexPulse copy fee recorded for this contract.</div>}</div>
                      <div className="feed-side"><div className={pnl >= 0 ? 'gain' : 'loss'}>{pnl.toFixed(2)}</div><div>CLOSED</div></div>
                    </div>;
                  })}
                  {derivReport.closed.length === 0 ? <div className="feed-meta">No closed contracts returned by Deriv for these linked accounts.</div> : null}
                </div>
                {reportHasMore ? <button className="mode-button" onClick={() => setReportOffset((value) => value + 500)} disabled={reportLoading}>Load older closed trades</button> : null}
                {reportOffset > 0 ? <button className="mode-button" onClick={() => setReportOffset(0)} disabled={reportLoading}>Back to latest trades</button> : null}
              </div>
              <div className="feed-meta">ForexPulse's 3% figure is accrued copy-trading commission, not a deduction from Deriv or a cash withdrawal. Deriv's own profit/loss is shown separately.</div>
            </section>
          </>
        )}
      </div>
    </main>
  );
}