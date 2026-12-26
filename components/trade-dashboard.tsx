'use client';

import { useEffect, useMemo, useState } from 'react';
import { UserPanel } from './user-panel';
import type { ConnectionMode } from '@/lib/types';
import { DTRADER_GROUP_ORDER, contractNeedsBarrier, contractNeedsDuration, getDTraderContractFamilies, getDTraderFamilyForContract } from '@/lib/deriv-dtrader';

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
  symbol: '',
  contractType: '',
  allowEquals: false,
  amount: 0,
  duration: 1,
  durationUnit: 'm' as 's' | 'm' | 'h' | 'd' | 't',
  expiryDate: '',
  expiryTime: '23:59',
  multiplier: 0,
  growthRate: 0,
  barrier: '',
  barrier2: '',
  cancellation: '',
  takeProfit: '',
  stopLoss: '',
  selectedTick: 1,
  payoutPerPoint: 0,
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
  const [marketPickerOpen, setMarketPickerOpen] = useState(false);
  const [marketSearch, setMarketSearch] = useState('');
  const [marketFilter, setMarketFilter] = useState('all');
  const [favoriteSymbols, setFavoriteSymbols] = useState<string[]>([]);
  const [contractPickerOpen, setContractPickerOpen] = useState(false);
  const [contractFilter, setContractFilter] = useState<'all' | 'multipliers' | 'accumulators' | 'options'>('all');
  const [contractCatalog, setContractCatalog] = useState<Array<{ contractType: string; category?: string; market?: string; submarket?: string; expiryType?: string; minDuration?: string | null; maxDuration?: string | null; barriers?: number | null; barrier?: string | null; highBarrier?: string | null; lowBarrier?: string | null; barrierChoices?: Array<string | number>; availableBarriers?: Array<string | number>; lastDigitRange?: Array<string | number>; multiplierRange?: Array<string | number>; growthRateRange?: Array<string | number>; growthRateBarrierOffsets?: number[]; cancellationRange?: Array<string | number>; payoutChoices?: Array<string | number>; displayNumberOfContracts?: number | null; minStake?: number | null; maxStake?: number | null; defaultStake?: number | null; payoutLimit?: number | null }>>([]);
  const [activeSymbols, setActiveSymbols] = useState<Array<{ symbol: string; displayName: string; market?: string; subgroup?: string; submarket?: string; exchangeIsOpen?: boolean; isTradingSuspended?: boolean; tradeCount?: number }>>([]);
  const [symbolsLoading, setSymbolsLoading] = useState(false);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState('');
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
  const [quote, setQuote] = useState<{ askPrice: number; payout: number | null; spot: number | null; longcode: string; currency: string; commission?: number | null; cancellation?: any; limitOrder?: any; contractDetails?: any; accumulatorInfo?: any; validationParams?: any } | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState('');
  const [stakeBounds, setStakeBounds] = useState<{ min?: number; max?: number }>({});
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
  const activeContractFamily = getDTraderFamilyForContract(form.contractType);
  const selectedContractPresentation = { label: activeContractFamily.label, group: activeContractFamily.group };
  const marketSortOrder = ['synthetic_index', 'forex', 'indices', 'cryptocurrency', 'commodities'];
  const filteredSymbols = activeSymbols.filter((item) => `${item.displayName} ${item.symbol} ${item.market ?? ''} ${item.submarket ?? ''}`.toLowerCase().includes(marketSearch.trim().toLowerCase())).slice().sort((a, b) => {
    const marketDifference = (marketSortOrder.indexOf(a.market || '') < 0 ? 99 : marketSortOrder.indexOf(a.market || '')) - (marketSortOrder.indexOf(b.market || '') < 0 ? 99 : marketSortOrder.indexOf(b.market || ''));
    return marketDifference || String(a.submarket || '').localeCompare(String(b.submarket || ''));
  });
  const getMarketLabel = (market?: string) => ({ forex: 'Forex', synthetic_index: 'Derived', cryptocurrency: 'Cryptocurrencies', commodities: 'Commodities', stock_index: 'Stock indices', indices: 'Stock indices', basket_index: 'Basket indices' } as Record<string, string>)[market || ''] || (market || 'Other markets').replaceAll('_', ' ');
  const getSubgroupLabel = (subgroup?: string) => ({ synthetics: 'Synthetics', baskets: 'Baskets', major_pairs: 'Major pairs', minor_pairs: 'Minor pairs', smart_fx: 'Smart FX', metals: 'Metals', energy: 'Energy', americas: 'Americas', asia_oceania: 'Asia/Oceania', europe_africa: 'Europe/Africa' } as Record<string, string>)[subgroup || ''] || (subgroup || '').replaceAll('_', ' ');
  const getSubmarketLabel = (submarket?: string) => ({ major_pairs: 'Major pairs', minor_pairs: 'Minor pairs', smart_fx: 'Smart FX', random_index: 'Volatility indices', random_daily: 'Daily reset indices', crash_boom: 'Crash/Boom', crash_index: 'Crash/Boom', step_indices: 'Step indices', step_index: 'Step indices', range_break: 'Range break indices', jump_indices: 'Jump indices', jump_index: 'Jump indices', cryptocurrency: 'Cryptocurrencies', non_stable_coin: 'Cryptocurrencies', metals: 'Metals', energy: 'Energy', americas: 'Americas', americas_OTC: 'American indices', asia_oceania: 'Asia/Oceania', asia_oceania_OTC: 'Asian indices', europe_africa: 'Europe/Africa', europe_OTC: 'European indices', otc_index: 'OTC indices', basket_forex: 'Forex basket', forex_basket: 'Forex basket', basket_commodities: 'Commodities basket', commodity_basket: 'Commodities basket', basket_cryptocurrency: 'Cryptocurrency basket' } as Record<string, string>)[submarket || ''] || (submarket || '').replaceAll('_', ' ');
  const visibleMarketSymbols = filteredSymbols.filter((item) => marketFilter === 'all' ? true : marketFilter === 'favorites' ? favoriteSymbols.includes(item.symbol) : item.market === marketFilter);
  const groupedSymbols = Array.from(new Set(visibleMarketSymbols.map((item) => item.market || 'other'))).map((market) => ({
    market, marketLabel: getMarketLabel(market),
    subgroups: Array.from(new Set(visibleMarketSymbols.filter((item) => (item.market || 'other') === market).map((item) => item.subgroup || 'none'))).map((subgroup) => ({
      subgroup, subgroupLabel: subgroup === 'none' ? getMarketLabel(market) : getSubgroupLabel(subgroup),
      submarkets: Array.from(new Set(visibleMarketSymbols.filter((item) => (item.market || 'other') === market && (item.subgroup || 'none') === subgroup).map((item) => item.submarket || 'none'))).map((submarket) => ({
        submarketLabel: submarket === 'none' ? getSubgroupLabel(subgroup) : getSubmarketLabel(submarket),
        symbols: visibleMarketSymbols.filter((item) => (item.market || 'other') === market && (item.subgroup || 'none') === subgroup && (item.submarket || 'none') === submarket),
      })),
    })),
  }));
  const marketTabs = [{ value: 'favorites', label: 'Favourites' }, { value: 'all', label: 'All' }, ...marketSortOrder.filter((market) => activeSymbols.some((item) => item.market === market)).map((market) => ({ value: market, label: getMarketLabel(market) }))];
  const contractFamilies = getDTraderContractFamilies(contractCatalog);
  const filteredContractFamilies = contractFamilies.filter((family) => {
    if (contractFilter === 'all') return true;
    if (contractFilter === 'multipliers') return family.group === 'Multipliers';
    if (contractFilter === 'accumulators') return family.group === 'Accumulators';
    return !['Multipliers', 'Accumulators'].includes(family.group);
  });
  const groupedContracts = DTRADER_GROUP_ORDER.map((group) => ({ group, families: filteredContractFamilies.filter((family) => family.group === group) })).filter((group) => group.families.length > 0);
  const minContractDuration = parseDerivDuration(selectedContract?.minDuration ?? undefined);
  const maxContractDuration = parseDerivDuration(selectedContract?.maxDuration ?? undefined);
  const sameDurationUnit = Boolean(minContractDuration && maxContractDuration && minContractDuration.unit === maxContractDuration.unit);
  const durationUnitOrder: DerivDurationUnit[] = ['t', 's', 'm', 'h', 'd'];
  const durationUnits: DerivDurationUnit[] = sameDurationUnit && minContractDuration
    ? [minContractDuration.unit]
    : minContractDuration && maxContractDuration
      ? durationUnitOrder.slice(durationUnitOrder.indexOf(minContractDuration.unit), durationUnitOrder.indexOf(maxContractDuration.unit) + 1)
      : minContractDuration ? [minContractDuration.unit] : maxContractDuration ? [maxContractDuration.unit] : [];
  const durationUnitSeconds: Record<DerivDurationUnit, number> = { t: Number.NaN, s: 1, m: 60, h: 3600, d: 86400 };
  const convertDurationBound = (bound: { quantity: number; unit: DerivDurationUnit } | null, target: DerivDurationUnit, round: 'ceil' | 'floor') => {
    if (!bound) return undefined;
    if (bound.unit === target) return bound.quantity;
    if (!Number.isFinite(durationUnitSeconds[bound.unit]) || !Number.isFinite(durationUnitSeconds[target])) return undefined;
    const converted = bound.quantity * durationUnitSeconds[bound.unit] / durationUnitSeconds[target];
    return round === 'ceil' ? Math.ceil(converted) : Math.floor(converted);
  };
  const durationMin = convertDurationBound(minContractDuration, form.durationUnit, 'ceil');
  const durationMax = convertDurationBound(maxContractDuration, form.durationUnit, 'floor');
  const rawStakeMin = Number(selectedContract?.minStake ?? stakeBounds.min);
  const rawStakeMax = Number(selectedContract?.maxStake ?? stakeBounds.max);
  // Never substitute ForexPulse-wide stake limits for Deriv's per-symbol contract limits.
  const stakeMin = Number.isFinite(rawStakeMin) && rawStakeMin > 0 ? rawStakeMin : 0;
  const stakeMax = Number.isFinite(rawStakeMax) && rawStakeMax > 0 ? rawStakeMax : 0;
  const enabledCopyAccounts = accounts.filter((account) => account.status === 'active' && account.copyEnabled);
  const executionStakeMax = enabledCopyAccounts.length > 0 ? Math.min(...enabledCopyAccounts.map((account) => Number(account.maxStake || 1))) : 1;
  const expiryMinDate = minContractDuration?.unit === 'd' ? new Date(Date.now() + minContractDuration.quantity * 86400000).toISOString().slice(0, 10) : undefined;
  const expiryMaxDate = maxContractDuration?.unit === 'd' ? new Date(Date.now() + maxContractDuration.quantity * 86400000).toISOString().slice(0, 10) : undefined;

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('forexpulse:dtrader-favourites');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) setFavoriteSymbols(parsed.filter((item) => typeof item === 'string'));
      }
    } catch { /* ignore unavailable local storage */ }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem('forexpulse:dtrader-favourites', JSON.stringify(favoriteSymbols));
    } catch { /* ignore unavailable local storage */ }
  }, [favoriteSymbols]);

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
    setCatalogError('');
    setContractCatalog([]);
    setQuote(null);
    setQuoteError('');
    if (!form.symbol || !currentUser?.accountId) {
      setCatalogLoading(false);
      setCatalogError('Select or connect an active Deriv account to load its symbol-specific contracts.');
      return () => { cancelled = true; };
    }
    fetch(`/api/deriv/contracts?symbol=${encodeURIComponent(form.symbol)}&accountId=${encodeURIComponent(currentUser.accountId)}`, { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Unable to load Deriv contract catalogue');
        return Array.isArray(data.contracts) ? data.contracts : [];
      })
      .then((contracts) => {
        if (cancelled) return;
        setStakeBounds({});
        setContractCatalog(contracts);
        setForm((current) => {
          const selected = contracts.some((item: any) => item.contractType === current.contractType)
            ? contracts.find((item: any) => item.contractType === current.contractType)
            : contracts[0];
          const minimum = parseDerivDuration(selected?.minDuration || undefined);
          const multiplierDefault = Number(selected?.multiplierRange?.[0]);
          const growthDefault = Number(selected?.growthRateRange?.includes(current.growthRate) ? current.growthRate : selected?.growthRateRange?.[0]);
          const payoutDefault = Number(selected?.payoutChoices?.length ? selected.payoutChoices[Math.floor(selected.payoutChoices.length / 2)] : undefined);
          const stakeDefault = Number(selected?.defaultStake ?? selected?.minStake);
          return {
            ...current,
            contractType: selected?.contractType || '',
            duration: minimum?.quantity ?? parseDerivDuration(selected?.maxDuration || undefined)?.quantity ?? 0,
            durationUnit: minimum?.unit ?? parseDerivDuration(selected?.maxDuration || undefined)?.unit ?? current.durationUnit,
            multiplier: Number.isFinite(multiplierDefault) && multiplierDefault > 0 ? multiplierDefault : 0,
            growthRate: Number.isFinite(growthDefault) && growthDefault > 0 ? growthDefault : 0,
            payoutPerPoint: Number.isFinite(payoutDefault) && payoutDefault > 0 ? payoutDefault : 0,
            amount: Number.isFinite(stakeDefault) && stakeDefault > 0 ? Math.min(Number(selected?.maxStake ?? stakeDefault), Math.max(Number(selected?.minStake ?? stakeDefault), stakeDefault)) : 0,
            barrier: selected?.contractType === 'ACCU' ? '' : String((['TURBOSLONG','TURBOSSHORT'].includes(selected?.contractType || '') && selected?.barrierChoices?.length ? selected.barrierChoices[0] : ['VANILLALONGCALL','VANILLALONGPUT'].includes(selected?.contractType || '') && selected?.barrierChoices?.length ? selected.barrierChoices[0] : selected?.barrier || selected?.highBarrier) ?? ''),
            barrier2: selected?.contractType === 'ACCU' ? '' : String(selected?.lowBarrier ?? ''),
            expiryDate: selected?.expiryType === 'endtime' && minimum?.unit === 'd' ? new Date(Date.now() + minimum.quantity * 86400000).toISOString().slice(0, 10) : '',
            expiryTime: '23:59',
          };
        });
      })
      .catch((error) => {
        if (!cancelled) { setContractCatalog([]); setCatalogError(error instanceof Error ? error.message : 'Unable to load this symbol’s Deriv contracts.'); }
      })
      .finally(() => {
        if (!cancelled) setCatalogLoading(false);
      });
    return () => { cancelled = true; };
  }, [form.symbol, currentUser?.accountId]);

  useEffect(() => {
    if (!loggedIn || !form.symbol || !form.contractType || !selectedContract || contractCatalog.length === 0 || !Number.isFinite(form.amount) || form.amount <= 0 || (contractNeedsDuration(selectedContract) && (!Number.isFinite(form.duration) || form.duration <= 0 || !durationUnits.includes(form.durationUnit))) || (['MULTUP','MULTDOWN'].includes(form.contractType) && (!(selectedContract.multiplierRange?.length) || !selectedContract.multiplierRange.includes(form.multiplier))) || (form.contractType === 'ACCU' && (!(selectedContract.growthRateRange?.length) || !selectedContract.growthRateRange.includes(form.growthRate))) || (['TURBOSLONG','TURBOSSHORT'].includes(form.contractType) && (!(selectedContract.payoutChoices?.length) || !selectedContract.payoutChoices.includes(form.payoutPerPoint)))) {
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
        const dateExpiry = selectedContract?.expiryType === 'endtime' ? Math.floor(new Date(`${form.expiryDate}T${form.expiryTime}:00Z`).getTime() / 1000) : undefined;
        if (selectedContract?.expiryType === 'endtime' && (!Number.isFinite(dateExpiry) || Number(dateExpiry) <= Math.floor(Date.now() / 1000))) throw new Error('Choose a valid future expiry date and GMT time.');
        if (form.barrier.trim()) parameters.barrier = form.barrier.trim();
        if (form.barrier2.trim()) parameters.barrier2 = form.barrier2.trim();
        if (['MULTUP','MULTDOWN'].includes(form.contractType)) {
          parameters.multiplier = form.multiplier;
          if (form.cancellation) parameters.cancellation = form.cancellation;
        }
        if (form.contractType === 'ACCU') parameters.growth_rate = form.growthRate;
        if (['TICKHIGH','TICKLOW'].includes(form.contractType)) parameters.selected_tick = form.selectedTick;
        if (['TURBOSLONG','TURBOSSHORT'].includes(form.contractType)) parameters.payout_per_point = form.payoutPerPoint;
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
            accountId: currentUser?.accountId,
            contractType,
            amount: form.amount,
            ...(contractNeedsDuration(selectedContract) ? { duration: form.duration, durationUnit: form.durationUnit } : {}),
            ...(dateExpiry ? { dateExpiry } : {}),
            currency: currentUser?.currency || 'USD',
            parameters,
          }),
        });
        const data = await response.json();
        if (!response.ok) {
          const details = data.details;
          if (details && (details.field === 'stake' || details.field === 'amount')) {
            const minimum = Number(details.min_stake ?? details.min);
            const maximum = Number(details.max_stake ?? details.max);
            if (Number.isFinite(minimum) || Number.isFinite(maximum)) {
              setStakeBounds({ ...(Number.isFinite(minimum) ? { min: minimum } : {}), ...(Number.isFinite(maximum) ? { max: maximum } : {}) });
              const corrected = Math.max(Number.isFinite(minimum) ? minimum : 0, Math.min(Number.isFinite(maximum) ? maximum : Number(form.amount), Number(form.amount)));
              if (corrected !== Number(form.amount)) {
                setForm((current) => ({ ...current, amount: corrected }));
                return;
              }
            }
          }
          if (details?.field === 'payout_per_point' && Array.isArray(details.payout_per_point_choices) && details.payout_per_point_choices.length > 0) {
            const suggested = Number(details.payout_per_point_choices[Math.floor(details.payout_per_point_choices.length / 2)]);
            if (Number.isFinite(suggested) && suggested > 0 && suggested !== Number(form.payoutPerPoint)) {
              setForm((current) => ({ ...current, payoutPerPoint: suggested }));
              return;
            }
          }
          if (details?.field === 'barrier' && Array.isArray(details.barrier_choices) && details.barrier_choices.length > 0) {
            const suggested = String(details.barrier_choices[Math.floor(details.barrier_choices.length / 2)]);
            if (suggested && suggested !== String(form.barrier)) {
              setForm((current) => ({ ...current, barrier: suggested }));
              return;
            }
          }
          throw new Error(data.error || 'Deriv quote unavailable');
        }
        if (!cancelled) {
          setQuote(data);
          const stakeValidation = data.validationParams?.stake;
          if (stakeValidation) {
            const minimum = Number(stakeValidation.min);
            const maximum = Number(stakeValidation.max);
            setStakeBounds({ ...(Number.isFinite(minimum) ? { min: minimum } : {}), ...(Number.isFinite(maximum) ? { max: maximum } : {}) });
          }
        }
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
  }, [loggedIn, form.symbol, form.contractType, form.allowEquals, form.amount, form.duration, form.durationUnit, form.multiplier, form.growthRate, form.barrier, form.barrier2, form.cancellation, form.takeProfit, form.stopLoss, form.selectedTick, form.payoutPerPoint, form.expiryDate, form.expiryTime, currentUser?.currency, currentUser?.accountId, contractCatalog.length]);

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
            ...(contractNeedsDuration(selectedContract) ? { duration: form.duration, duration_unit: form.durationUnit } : {}),
            ...(selectedContract?.expiryType === 'endtime' ? { date_expiry: Math.floor(new Date(`${form.expiryDate}T${form.expiryTime}:00Z`).getTime() / 1000) } : {}),
            ...(form.barrier.trim() ? { barrier: form.barrier.trim() } : {}),
            ...(form.barrier2.trim() ? { barrier2: form.barrier2.trim() } : {}),
            ...(form.contractType === 'MULTUP' || form.contractType === 'MULTDOWN'
              ? { multiplier: form.multiplier }
              : {}),
            ...(form.contractType === 'ACCU' ? { growth_rate: form.growthRate } : {}),
            ...(['TURBOSLONG','TURBOSSHORT'].includes(form.contractType) ? { payout_per_point: form.payoutPerPoint } : {}),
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

                <div className="dtrader-trade-ticket">
                  <div className="dtrader-picker-row">
                    <button type="button" className="dtrader-picker-trigger" onClick={() => { setMarketPickerOpen((open) => !open); setContractPickerOpen(false); }}>
                      <span className="dtrader-picker-kicker">Market</span>
                      <strong>{activeSymbols.find((item) => item.symbol === form.symbol)?.displayName || form.symbol}</strong>
                      <small>{form.symbol} · {activeSymbols.find((item) => item.symbol === form.symbol)?.submarket?.replaceAll('_', ' ') || 'Deriv market'}</small>
                    </button>
                    <button type="button" className="dtrader-picker-trigger" onClick={() => { setContractPickerOpen((open) => !open); setMarketPickerOpen(false); }}>
                      <span className="dtrader-picker-kicker">Trade type</span>
                      <strong>{selectedContractPresentation.label}</strong>
                      <small>{selectedContractPresentation.group}</small>
                    </button>
                  </div>

                  {marketPickerOpen ? (
                    <div className="dtrader-market-picker">
                      <input aria-label="Search Deriv markets" type="search" placeholder="Search markets" value={marketSearch} onChange={(event) => setMarketSearch(event.target.value)} autoComplete="off" />
                      <div className="dtrader-market-tabs">
                        {marketTabs.map((tab) => <button type="button" key={tab.value} className={marketFilter === tab.value ? 'active' : ''} onClick={() => setMarketFilter(tab.value)}>{tab.label}</button>)}
                      </div>
                      <div className="dtrader-market-columns">
                        <div className="dtrader-market-groups">
                          {groupedSymbols.map((group) => (
                            <div key={group.market} className="dtrader-market-group">
                              <div className="dtrader-group-heading">{group.marketLabel}</div>
                              {group.subgroups.map((subgroup) => (
                                <section key={subgroup.subgroup} className="dtrader-symbol-subgroup">
                                  {subgroup.subgroup !== 'none' ? <div className="dtrader-subgroup-heading">{subgroup.subgroupLabel}</div> : null}
                                  {subgroup.submarkets.map((submarket, index) => (
                                    <div key={submarket.submarketLabel + index} className="dtrader-symbol-submarket">
                                      {submarket.submarketLabel && submarket.submarketLabel !== subgroup.subgroupLabel ? <div className="dtrader-submarket-heading">{submarket.submarketLabel}</div> : null}
                                      {submarket.symbols.map((item) => (
                                        <div key={item.symbol} className={form.symbol === item.symbol ? 'dtrader-market-item selected' : 'dtrader-market-item'}>
                                          <button type="button" className="dtrader-symbol-select" onClick={() => { setForm((current) => ({ ...current, symbol: item.symbol, barrier: '', barrier2: '' })); setMarketPickerOpen(false); setMarketSearch(''); setMarketFilter('all'); }}>
                                            <span><strong>{item.displayName}</strong><small>{item.symbol}</small></span>
                                            <span className={item.isTradingSuspended ? 'dtrader-market-status suspended' : 'dtrader-market-status'}>{item.isTradingSuspended ? 'Suspended' : item.exchangeIsOpen === false ? 'Closed' : 'Open'}</span>
                                          </button>
                                          <button type="button" className="dtrader-favorite-toggle" aria-label={favoriteSymbols.includes(item.symbol) ? 'Remove favourite' : 'Add favourite'} onClick={() => setFavoriteSymbols((current) => current.includes(item.symbol) ? current.filter((symbol) => symbol !== item.symbol) : [...current, item.symbol])}>{favoriteSymbols.includes(item.symbol) ? '★' : '☆'}</button>
                                        </div>
                                      ))}
                                    </div>
                                  ))}
                                </section>
                              ))}
                            </div>
                          ))}
                          {groupedSymbols.length === 0 ? <div className="feed-meta">No matching Deriv markets.</div> : null}
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {contractPickerOpen ? (
                    <div className="dtrader-contract-picker">
                      <div className="dtrader-contract-filters">
                        {(['all','multipliers','accumulators','options'] as const).map((filter) => <button type="button" key={filter} className={contractFilter === filter ? 'active' : ''} onClick={() => setContractFilter(filter)}>{filter === 'all' ? 'All' : filter === 'multipliers' ? 'Multipliers' : filter === 'accumulators' ? 'Accumulators' : 'Options'}</button>)}
                      </div>
                      {groupedContracts.map((group) => (
                        <section key={group.group} className="dtrader-contract-group">
                          <h4>{group.group}</h4>
                          <div className="dtrader-contract-options">
                            {group.families.map((family) => (
                              <button type="button" key={family.label} className={activeContractFamily.label === family.label ? 'dtrader-contract-option selected' : 'dtrader-contract-option'} onClick={() => {
                                const firstChoice = family.choices[0];
                                const selected = contractCatalog.find((item) => item.contractType === firstChoice.contractType);
                                const minimum = parseDerivDuration(selected?.minDuration || undefined);
                                const stakeDefault = Number(selected?.defaultStake ?? selected?.minStake);
                                setForm((current) => ({
                                  ...current,
                                  contractType: firstChoice.contractType,
                                  duration: minimum?.quantity ?? parseDerivDuration(selected?.maxDuration || undefined)?.quantity ?? 0,
                                  durationUnit: minimum?.unit ?? parseDerivDuration(selected?.maxDuration || undefined)?.unit ?? current.durationUnit,
                                  amount: Number.isFinite(stakeDefault) && stakeDefault > 0 ? Math.min(Number(selected?.maxStake ?? stakeDefault), Math.max(Number(selected?.minStake ?? stakeDefault), stakeDefault)) : 0,
                                  multiplier: Number(selected?.multiplierRange?.[0]) > 0 ? Number(selected?.multiplierRange?.[0]) : 0,
                                  growthRate: Number(selected?.growthRateRange?.[0]) > 0 ? Number(selected?.growthRateRange?.[0]) : 0,
                                  payoutPerPoint: Number(selected?.payoutChoices?.[0]) > 0 ? Number(selected?.payoutChoices?.[0]) : 0,
                                  barrier: selected?.contractType === 'ACCU' ? '' : String((['TURBOSLONG','TURBOSSHORT','VANILLALONGCALL','VANILLALONGPUT'].includes(selected?.contractType || '') && selected?.barrierChoices?.length ? selected.barrierChoices[0] : selected?.barrier || selected?.highBarrier) ?? ''),
                                  barrier2: selected?.contractType === 'ACCU' ? '' : String(selected?.lowBarrier ?? ''),
                                  cancellation: '', takeProfit: '', stopLoss: '',
                                  ...(selected?.expiryType === 'endtime' ? { expiryDate: new Date(Date.now() + (minimum?.unit === 'd' ? minimum.quantity : 1) * 86400000).toISOString().slice(0, 10), expiryTime: '23:59' } : {}),
                                  allowEquals: firstChoice.contractType === 'CALLE' || firstChoice.contractType === 'PUTE',
                                  multiplier: Number(selected?.multiplierRange?.[0]) > 0 ? Number(selected?.multiplierRange?.[0]) : 0,
                                  growthRate: Number(selected?.growthRateRange?.[0]) > 0 ? Number(selected?.growthRateRange?.[0]) : 0,
                                  payoutPerPoint: Number(selected?.payoutChoices?.[0]) > 0 ? Number(selected?.payoutChoices?.[0]) : 0,
                                  amount: Number(selected?.defaultStake ?? selected?.minStake) > 0 ? Number(selected?.defaultStake ?? selected?.minStake) : 0,
                                  takeProfit: '', stopLoss: '', cancellation: ''
                                }));
                                setContractPickerOpen(false);
                              }}>
                                <strong>{family.label}</strong>
                              </button>
                            ))}
                          </div>
                        </section>
                      ))}
                    </div>
                  ) : null}

                  {catalogLoading ? <div className="feed-meta">Loading {form.symbol} contract types and parameters from Deriv…</div> : null}
                  {catalogError ? <div className="error-message" role="alert">{catalogError}</div> : null}
                  <div className="dtrader-contract-heading">
                    <div><span className="dtrader-picker-kicker">Selected contract</span><strong>{selectedContractPresentation.label}</strong></div>
                    <span className="dtrader-contract-category">{selectedContractPresentation.group}</span>
                  </div>

                  <div className="dtrader-fields">
                    <label className="dtrader-field">
                      <span>Stake</span>
                      <div className="dtrader-stepper">
                        <button type="button" aria-label="Decrease stake" disabled={!stakeMin || form.amount <= stakeMin} onClick={() => setForm((current) => ({ ...current, amount: Math.max(stakeMin, Number((current.amount - 0.1).toFixed(2))) }))}>−</button>
                        <input type="number" min={stakeMin || undefined} max={stakeMax || undefined} step="0.01" value={form.amount || ''} placeholder={selectedContract?.defaultStake ? String(selectedContract.defaultStake) : 'Enter stake'} onChange={(event) => { const value = Number(event.target.value); setForm((current) => ({ ...current, amount: Number.isFinite(value) ? Math.max(stakeMin || 0, stakeMax ? Math.min(stakeMax, value) : value) : 0 })); }} />
                        <span>{currentUser?.currency || 'USD'}</span>
                        <button type="button" aria-label="Increase stake" disabled={!stakeMax || form.amount >= stakeMax} onClick={() => setForm((current) => ({ ...current, amount: Math.min(stakeMax, Number((current.amount + 0.1).toFixed(2))) }))}>+</button>
                      </div>
                      <small className="dtrader-field-hint">Deriv stake limits: {selectedContract?.minStake ?? 'not supplied'} – {selectedContract?.maxStake ?? 'not supplied'} {currentUser?.currency || 'USD'} · Default: {selectedContract?.defaultStake ?? 'not supplied'}</small>
                    </label>
                    {form.amount > executionStakeMax || stakeMin > executionStakeMax ? <div className="feed-meta">Deriv quote is available, but ForexPulse demo execution is capped at {executionStakeMax.toFixed(2)} {currentUser?.currency || 'USD'} per account. Reduce the stake or adjust the account's demo limit before placing this demo order.</div> : null}

                    {contractNeedsDuration(selectedContract) ? (
                      <div className="dtrader-field">
                        <span>Duration</span>
                        <div className="dtrader-duration-row">
                          <input type="number" min={durationMin} max={durationMax} value={form.duration} onChange={(event) => { const value = Number(event.target.value); setForm((current) => ({ ...current, duration: Number.isFinite(value) ? Math.max(durationMin ?? value, Math.min(durationMax ?? value, value)) : current.duration })); }} />
                          <select value={form.durationUnit} onChange={(event) => setForm((current) => ({ ...current, durationUnit: event.target.value as typeof current.durationUnit }))}>
                            {durationUnits.map((unit) => <option key={unit} value={unit}>{({ s: 'Seconds', m: 'Minutes', h: 'Hours', d: 'Days', t: 'Ticks' } as const)[unit]}</option>)}
                          </select>
                        </div>
                        <small className="dtrader-field-hint">Deriv limits: {selectedContract?.minDuration || '—'} – {selectedContract?.maxDuration || '—'}</small>
                      </div>
                    ) : null}
                    {selectedContract?.expiryType === 'endtime' ? <div className="dtrader-field dtrader-expiry-field"><span>Expiry (GMT)</span><div className="dtrader-duration-row"><input aria-label="Expiry date" type="date" min={expiryMinDate} max={expiryMaxDate} value={form.expiryDate} onChange={(event) => setForm((current) => ({ ...current, expiryDate: event.target.value }))} /><input aria-label="Expiry time GMT" type="time" value={form.expiryTime} onChange={(event) => setForm((current) => ({ ...current, expiryTime: event.target.value }))} /></div><small className="dtrader-field-hint">Choose an expiry within Deriv's date range. Time is GMT.</small></div> : null}

                    {['MULTUP', 'MULTDOWN'].includes(form.contractType) ? (
                      <>
                        <label className="dtrader-field"><span>Multiplier</span>{(selectedContract?.multiplierRange?.length ?? 0) > 0 ? <select value={form.multiplier} onChange={(event) => setForm((current) => ({ ...current, multiplier: Number(event.target.value) }))}>{selectedContract?.multiplierRange?.map((value) => <option key={String(value)} value={Number(value)}>x{value}</option>)}</select> : <div className="feed-meta">Deriv has not supplied multiplier choices for this market. Select another market or contract.</div>}</label>
                        <div className="dtrader-multiplier-summary"><span>Multiplier</span><strong>x{form.multiplier}</strong><small>Commission and stop-out are calculated in Deriv's quote.</small></div>
                      </>
                    ) : null}

                    {form.contractType === 'ACCU' ? (
                      <label className="dtrader-field"><span>Growth rate</span>{(selectedContract?.growthRateRange?.length ?? 0) > 0 ? <select value={form.growthRate} onChange={(event) => setForm((current) => ({ ...current, growthRate: Number(event.target.value) }))}>{selectedContract?.growthRateRange?.map((value) => <option key={String(value)} value={Number(value)}>{(Number(value) * 100).toFixed(0)}%</option>)}</select> : <div className="feed-meta">Deriv did not return growth-rate choices for this market.</div>}</label>
                    ) : null}

                    {(contractNeedsBarrier(selectedContract) || ['DIGITMATCH','DIGITDIFF','DIGITOVER','DIGITUNDER'].includes(form.contractType) || ['VANILLALONGCALL','VANILLALONGPUT'].includes(form.contractType)) && !['TURBOSLONG','TURBOSSHORT'].includes(form.contractType) ? (
                      <>
                        <label className="dtrader-field"><span>{['DIGITMATCH','DIGITDIFF','DIGITOVER','DIGITUNDER'].includes(form.contractType) ? 'Last digit prediction' : ['VANILLALONGCALL','VANILLALONGPUT'].includes(form.contractType) ? 'Strike' : 'Barrier'}</span>
                          {['DIGITMATCH','DIGITDIFF','DIGITOVER','DIGITUNDER'].includes(form.contractType) && (selectedContract?.lastDigitRange?.length ?? 0) > 0
                            ? <select value={form.barrier} onChange={(event) => setForm((current) => ({ ...current, barrier: event.target.value }))}><option value="">Select digit</option>{selectedContract?.lastDigitRange?.map((digit) => <option key={String(digit)} value={String(digit)}>{digit}</option>)}</select>
                            : ['VANILLALONGCALL','VANILLALONGPUT'].includes(form.contractType) && (selectedContract?.barrierChoices?.length ?? 0) > 0
                              ? <select value={form.barrier} onChange={(event) => setForm((current) => ({ ...current, barrier: event.target.value }))}><option value="">Select strike</option>{selectedContract?.barrierChoices?.map((choice) => <option key={String(choice)} value={String(choice)}>{choice}</option>)}</select>
                              : <input type="text" value={form.barrier} onChange={(event) => setForm((current) => ({ ...current, barrier: event.target.value }))} placeholder="Enter barrier / strike" />}
                        </label>
                        {Number(selectedContract?.barriers ?? 0) > 1 ? <label className="dtrader-field"><span>Second barrier</span><input type="text" value={form.barrier2} onChange={(event) => setForm((current) => ({ ...current, barrier2: event.target.value }))} placeholder="Enter second barrier" /></label> : null}
                      </>
                    ) : null}

                    {['TURBOSLONG','TURBOSSHORT'].includes(form.contractType) ? <label className="dtrader-field"><span>Payout per point</span>{(selectedContract?.payoutChoices?.length ?? 0) > 0 ? <select value={form.payoutPerPoint} onChange={(event) => setForm((current) => ({ ...current, payoutPerPoint: Number(event.target.value) }))}>{selectedContract?.payoutChoices?.map((value) => <option key={String(value)} value={Number(value)}>{value}</option>)}</select> : <div className="feed-meta">Deriv did not provide payout-per-point choices for this symbol. This contract cannot be quoted until Deriv supplies them.</div>}</label> : null}
                    {['TICKHIGH','TICKLOW'].includes(form.contractType) ? <label className="dtrader-field"><span>Selected tick</span><input type="number" min="1" step="1" value={form.selectedTick} onChange={(event) => setForm((current) => ({ ...current, selectedTick: Math.max(1, Number(event.target.value) || 1) }))} /></label> : null}
                  </div>

                  {['CALL','PUT','CALLE','PUTE'].includes(form.contractType) && contractCatalog.some((item) => item.contractType === 'CALL') && contractCatalog.some((item) => item.contractType === 'PUT') && contractCatalog.some((item) => item.contractType === 'CALLE') && contractCatalog.some((item) => item.contractType === 'PUTE') ? <label className="dtrader-equals"><input type="checkbox" checked={form.allowEquals} onChange={(event) => setForm((current) => ({ ...current, allowEquals: event.target.checked }))} /> Allow equals</label> : null}

                  {['MULTUP','MULTDOWN','ACCU','TURBOSLONG','TURBOSSHORT'].includes(form.contractType) ? (
                    <div className="dtrader-risk-options">
                      <label><input type="checkbox" checked={Boolean(form.takeProfit)} onChange={(event) => setForm((current) => ({ ...current, takeProfit: event.target.checked ? '1' : '' }))} /> Take profit</label>
                      {form.takeProfit ? <input aria-label="Take profit amount" type="number" min="0.01" step="0.01" value={form.takeProfit} onChange={(event) => setForm((current) => ({ ...current, takeProfit: event.target.value }))} /> : null}
{['MULTUP','MULTDOWN'].includes(form.contractType) ? <><label><input type="checkbox" checked={Boolean(form.stopLoss)} onChange={(event) => setForm((current) => ({ ...current, stopLoss: event.target.checked ? '1' : '' }))} /> Stop loss</label>{form.stopLoss ? <input aria-label="Stop loss amount" type="number" min="0.01" step="0.01" value={form.stopLoss} onChange={(event) => setForm((current) => ({ ...current, stopLoss: event.target.value }))} /> : null}</> : null}
                      {['MULTUP','MULTDOWN'].includes(form.contractType) && (selectedContract?.cancellationRange?.length ?? 0) > 0 ? <label><input type="checkbox" checked={Boolean(form.cancellation)} onChange={(event) => setForm((current) => ({ ...current, cancellation: event.target.checked ? String(selectedContract?.cancellationRange?.includes('60m') ? '60m' : selectedContract?.cancellationRange?.[0] ?? '') : '' }))} /> Deal cancellation</label> : null}
                      {['MULTUP','MULTDOWN'].includes(form.contractType) && form.cancellation ? <select aria-label="Deal cancellation duration" value={form.cancellation} onChange={(event) => setForm((current) => ({ ...current, cancellation: event.target.value }))}>{selectedContract?.cancellationRange?.map((value) => <option key={String(value)} value={String(value)}>{value}</option>)}</select> : null}
                    </div>
                  ) : null}

                  {activeContractFamily.choices.length > 1 ? <div className="dtrader-direction-buttons">{activeContractFamily.choices.map((choice) => <button type="button" key={choice.contractType} className={form.contractType === choice.contractType ? (['PUT','PUTE','LOWER','NOTOUCH','EXPIRYMISS','UPORDOWN','DIGITUNDER','DIGITDIFF','DIGITODD','VANILLALONGPUT','TURBOSSHORT','MULTDOWN','ASIAND','RESETPUT','RUNLOW','TICKLOW'].includes(choice.contractType) ? 'dtrader-buy-down active' : 'dtrader-buy-up active') : 'dtrader-direction-choice'} onClick={() => {
                        const selected = contractCatalog.find((item) => item.contractType === choice.contractType);
                        const stakeDefault = Number(selected?.defaultStake ?? selected?.minStake);
                        setForm((current) => ({ ...current, contractType: choice.contractType, amount: Number.isFinite(stakeDefault) && stakeDefault > 0 ? stakeDefault : 0, multiplier: Number(selected?.multiplierRange?.[0]) > 0 ? Number(selected?.multiplierRange?.[0]) : 0, growthRate: Number(selected?.growthRateRange?.[0]) > 0 ? Number(selected?.growthRateRange?.[0]) : 0, payoutPerPoint: Number(selected?.payoutChoices?.[0]) > 0 ? Number(selected?.payoutChoices?.[0]) : 0, barrier: selected?.contractType === 'ACCU' ? '' : String((['TURBOSLONG','TURBOSSHORT','VANILLALONGCALL','VANILLALONGPUT'].includes(selected?.contractType || '') && selected?.barrierChoices?.length ? selected.barrierChoices[0] : selected?.barrier || selected?.highBarrier) ?? ''), barrier2: selected?.contractType === 'ACCU' ? '' : String(selected?.lowBarrier ?? ''), cancellation: '', takeProfit: '', stopLoss: '' }));
                      }}>{choice.label}</button>)}</div> : null}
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
                      {['MULTUP','MULTDOWN'].includes(form.contractType) ? <div className="dtrader-multiplier-quote"><span>Deriv commission</span><strong>{quote.commission === null || quote.commission === undefined ? '—' : quote.commission.toFixed(2) + ' ' + quote.currency}</strong><span>Stop out</span><strong>{quote.limitOrder?.stop_out?.order_amount ?? '—'} {quote.currency}</strong>{quote.cancellation?.ask_price !== undefined ? <><span>Deal cancellation</span><strong>{Number(quote.cancellation.ask_price).toFixed(2)} {quote.currency}</strong></> : null}</div> : null}
                      {['TURBOSLONG','TURBOSSHORT'].includes(form.contractType) && quote.contractDetails?.barrier_spot_distance ? <div className="feed-meta">Deriv barrier distance: {quote.contractDetails.barrier_spot_distance}</div> : null}
                      {form.contractType === 'ACCU' && quote.accumulatorInfo ? <div className="dtrader-multiplier-quote"><span>High barrier</span><strong>{quote.accumulatorInfo.highBarrier ?? '—'}</strong><span>Low barrier</span><strong>{quote.accumulatorInfo.lowBarrier ?? '—'}</strong><span>Maximum ticks</span><strong>{quote.accumulatorInfo.maximumTicks ?? '—'}</strong><span>Maximum payout</span><strong>{quote.accumulatorInfo.maximumPayout ?? '—'}</strong></div> : null}
                    </>
                  ) : <div className="feed-meta">{quoteError || (quoteLoading ? 'Requesting the current Deriv proposal…' : 'Choose a market and available contract to request a quote.')}</div>}
                </div>

                {canBroadcast ? (
                  <div>
                    <button className="success-button full" onClick={executeDemoSignal} disabled={executingDemo || !quote || quoteLoading || form.amount > executionStakeMax || stakeMin > executionStakeMax}>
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