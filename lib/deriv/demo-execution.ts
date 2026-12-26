import type { FollowerAccount } from '@/lib/db';
import { getBroadcasterFollowers, getUserDerivAccounts } from '@/lib/db';
import { getDerivAccountsInfo } from '@/lib/deriv/account';
import { getPatAccountsInfo } from '@/lib/deriv/pat';
import {
  createExecutionOrder,
  createExecutionRun,
  finalizeExecutionRun,
  getDailyStakesForAccounts,
  getExecutionSettingsForAccounts,
  reserveDailyStake,
  releaseDailyStake,
  getExecutionOrders,
  getOpenExecutionCounts,
  getOpenExecutionOrdersForUser,
  getPendingExecutionOrdersForUser,
  updateExecutionOrder,
} from '@/lib/execution-store';

const DERIV_API_URL = 'https://api.derivws.com';
const MIN_DEMO_STAKE = 0.35;
const MAX_PARALLEL_OAUTH_ORDERS = 20;

class DerivRequestTimeoutError extends Error {}
class UncertainExecutionError extends Error {}
class DefinitiveBulkError extends Error {}

type TradeSignal = {
  signalId: string;
  symbol: string;
  contractType: string;
  stake: number;
  duration: number;
  durationUnit: 's' | 'm' | 'h' | 'd' | 't';
  contractParameters: Record<string, unknown>;
};

type AccountConnection = Pick<FollowerAccount, 'userId' | 'accountId' | 'accessToken' | 'connectionType' | 'tokenExpiresAt'>;

type TargetAccount = {
  account: AccountConnection;
  currency: string;
  accountType: string;
  stake: number;
  dailyCap: number;
};

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  mapper: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = nextIndex++;
      if (index >= items.length) return;
      results[index] = await mapper(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

function safeError(error: unknown): { code: string; message: string } {
  const message = error instanceof Error ? error.message : 'Deriv execution failed';
  return { code: 'EXECUTION_FAILED', message: message.slice(0, 240) };
}

async function getAccountMetadata(account: FollowerAccount) {
  if (account.connectionType === 'pat') {
    return getPatAccountsInfo(account.accessToken);
  }
  return getDerivAccountsInfo(account.accessToken);
}

type AuthAccount = Pick<FollowerAccount, 'accessToken' | 'accountId' | 'connectionType'>;

async function requestOtpUrl(account: AuthAccount): Promise<string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${account.accessToken}`,
  };
  if (account.connectionType === 'pat') {
    const appId = process.env.DERIV_PAT_APP_ID?.trim();
    if (!appId) throw new Error('DERIV_PAT_APP_ID is required for PAT WebSocket authentication.');
    headers['Deriv-App-ID'] = appId;
  }

  const response = await fetch(
    `${DERIV_API_URL}/trading/v1/options/accounts/${encodeURIComponent(account.accountId)}/otp`,
    { method: 'POST', headers, cache: 'no-store' }
  );
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.errors?.[0]?.message || 'Deriv refused the demo WebSocket OTP request');
  }
  const url = data.data?.url;
  if (typeof url !== 'string') throw new Error('Deriv did not return a WebSocket URL');
  if (!url.includes('/trading/v1/options/ws/demo?')) {
    throw new Error('This execution engine is demo-only. Real-money accounts are blocked.');
  }
  return url;
}

function waitForSocketOpen(socket: WebSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Deriv WebSocket connection timed out')), 10000);
    const onOpen = () => {
      clearTimeout(timeout);
      socket.removeEventListener('error', onError);
      resolve();
    };
    const onError = () => {
      clearTimeout(timeout);
      socket.removeEventListener('open', onOpen);
      reject(new Error('Could not connect to the Deriv demo WebSocket'));
    };
    socket.addEventListener('open', onOpen, { once: true });
    socket.addEventListener('error', onError, { once: true });
  });
}

function requestSocket<T = any>(
  socket: WebSocket,
  request: Record<string, unknown>,
  reqId: number
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.removeEventListener('message', onMessage);
      reject(new DerivRequestTimeoutError('Deriv WebSocket request timed out'));
    }, 10000);

    const onMessage = (event: MessageEvent) => {
      let response: any;
      try {
        response = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (response.req_id !== reqId) return;
      clearTimeout(timeout);
      socket.removeEventListener('message', onMessage);
      if (response.error) {
        reject(new Error(response.error.message || 'Deriv rejected the request'));
        return;
      }
      resolve(response as T);
    };

    socket.addEventListener('message', onMessage);
    socket.send(JSON.stringify({ ...request, req_id: reqId }));
  });
}

type StatementRecovery =
  | { kind: 'found'; contractId: number; transactionId?: number; buyPrice: number }
  | { kind: 'not_found' }
  | { kind: 'ambiguous'; message: string };

function getApplicationId(account: AuthAccount): string {
  const appId = account.connectionType === 'pat'
    ? process.env.DERIV_PAT_APP_ID?.trim()
    : (process.env.DERIV_APP_ID || process.env.NEXT_PUBLIC_DERIV_APP_ID)?.trim();
  if (!appId) throw new Error('The Deriv application ID is not configured for this connection.');
  return appId;
}

async function recoverPurchaseFromStatement(
  target: TargetAccount,
  signal: TradeSignal,
  startedAt: number
): Promise<StatementRecovery> {
  let socket: WebSocket | null = null;
  try {
    const url = await requestOtpUrl(target.account);
    socket = new WebSocket(url);
    await waitForSocketOpen(socket);
    const from = Math.max(0, Math.floor(startedAt / 1000) - 10);
    const to = Math.floor(Date.now() / 1000) + 5;
    const response: any = await requestSocket(socket, {
      statement: 1,
      action_type: 'buy',
      date_from: from,
      date_to: to,
      description: 1,
      limit: 100,
    }, 91);

    const transactions = response.statement?.transactions;
    if (!Array.isArray(transactions)) {
      return { kind: 'ambiguous', message: 'Deriv statement did not return a transaction list; purchase status needs review.' };
    }

    const appId = getApplicationId(target.account);
    const matches = transactions.filter((transaction: any) => {
      const transactionTime = Number(
        transaction.transaction_time ?? transaction.purchase_time ?? transaction.time ?? 0
      );
      const amount = Math.abs(Number(transaction.amount ?? transaction.buy_price ?? 0));
      const descriptor = `${transaction.shortcode || ''} ${transaction.longcode || ''}`.toUpperCase();
      const symbolMatches = transaction.symbol === signal.symbol || descriptor.includes(signal.symbol);
      const normalizedDescriptor = descriptor.replace(/[^A-Z0-9]/g, '');
      const normalizedContractType = signal.contractType.replace(/[^A-Z0-9]/g, '');
      const contractAliases: Record<string, string[]> = {
        CALL: ['CALL', 'RISE'],
        PUT: ['PUT', 'FALL'],
        CALLE: ['CALLE', 'RISE', 'EQUAL'],
        PUTE: ['PUTE', 'FALL', 'EQUAL'],
        MULTUP: ['MULTUP', 'MULTIPLIERUP'],
        MULTDOWN: ['MULTDOWN', 'MULTIPLIERDOWN'],
        ACCU: ['ACCU', 'ACCUMULATOR'],
        VANILLALONGCALL: ['VANILLALONGCALL'],
        VANILLALONGPUT: ['VANILLALONGPUT'],
        TURBOSLONG: ['TURBOSLONG'],
        TURBOSSHORT: ['TURBOSSHORT'],
      };
      const aliases = contractAliases[signal.contractType] || [normalizedContractType];
      const contractMatches = aliases.some((alias) => normalizedDescriptor.includes(alias)) ||
        String(transaction.contract_type ?? '').toUpperCase() === signal.contractType;
      const appMatches = String(transaction.app_id ?? '') === appId;
      const timeMatches = transactionTime >= Math.floor(startedAt / 1000) - 5 && transactionTime <= to;
      const amountMatches = Number.isFinite(amount) && Math.abs(amount - target.stake) <= Math.max(0.05, target.stake * 0.05);
      return appMatches && timeMatches && amountMatches && symbolMatches && contractMatches;
    });

    if (matches.length === 0) return { kind: 'not_found' };
    if (matches.length !== 1 || !matches[0].contract_id) {
      return { kind: 'ambiguous', message: 'More than one possible purchase matched the Deriv statement. Account paused pending manual review.' };
    }

    const transaction = matches[0];
    return {
      kind: 'found',
      contractId: Number(transaction.contract_id),
      transactionId: transaction.transaction_id ? Number(transaction.transaction_id) : undefined,
      buyPrice: Math.abs(Number(transaction.amount ?? transaction.buy_price ?? target.stake)),
    };
  } catch (error) {
    return { kind: 'ambiguous', message: `Could not verify the purchase in the Deriv statement: ${safeError(error).message}` };
  } finally {
    try { socket?.close(); } catch { /* ignore close errors */ }
  }
}

async function applyStatementRecovery(
  target: TargetAccount,
  signal: TradeSignal,
  runId: string,
  startedAt: number
) {
  const recovery = await recoverPurchaseFromStatement(target, signal, startedAt);
  if (recovery.kind === 'found') {
    await updateExecutionOrder({
      runId,
      accountId: target.account.accountId,
      status: 'open',
      contractId: recovery.contractId,
      transactionId: recovery.transactionId,
      buyPrice: recovery.buyPrice,
    });
    return;
  }
  if (recovery.kind === 'not_found') {
    await updateExecutionOrder({
      runId,
      accountId: target.account.accountId,
      status: 'failed',
      errorCode: 'PURCHASE_NOT_FOUND',
      errorMessage: 'Deriv statement confirms no purchase was recorded.',
    });
    await releaseDailyStake(target.account.accountId, target.stake);
    return;
  }
  await updateExecutionOrder({
    runId,
    accountId: target.account.accountId,
    status: 'pending',
    errorCode: 'EXECUTION_UNCERTAIN',
    errorMessage: recovery.message,
  });
}

async function executeOAuthDemoOrder(target: TargetAccount, signal: TradeSignal) {
  const url = await requestOtpUrl(target.account);
  const socket = new WebSocket(url);
  try {
    await waitForSocketOpen(socket);

    const {
      symbol: _storedSymbol,
      contract_type: _storedContractType,
      ...proposalParameters
    } = signal.contractParameters;
    const proposalResponse: any = await requestSocket(socket, {
      proposal: 1,
      ...proposalParameters,
      amount: target.stake,
      basis: 'stake',
      contract_type: signal.contractType,
      currency: target.currency,
      ...(signal.contractParameters.duration !== undefined || signal.duration > 0
        ? { duration: signal.contractParameters.duration ?? signal.duration }
        : {}),
      ...(signal.contractParameters.duration_unit || signal.durationUnit
        ? { duration_unit: signal.contractParameters.duration_unit ?? signal.durationUnit }
        : {}),
      underlying_symbol: signal.symbol,
    }, 1);

    const proposal = proposalResponse.proposal;
    if (!proposal?.id || !Number.isFinite(Number(proposal.ask_price))) {
      throw new Error('Deriv did not return a valid price proposal');
    }

    const buyStartedAt = Date.now();
    let buyResponse: any;
    try {
      buyResponse = await requestSocket(socket, {
        buy: String(proposal.id),
        price: Number(proposal.ask_price),
      }, 2);
    } catch (error) {
      if (error instanceof DerivRequestTimeoutError) {
        const recovery = await recoverPurchaseFromStatement(target, signal, buyStartedAt);
        if (recovery.kind === 'found') {
          return {
            contractId: recovery.contractId,
            transactionId: recovery.transactionId,
            buyPrice: recovery.buyPrice,
          };
        }
        if (recovery.kind === 'not_found') {
          throw new Error('Deriv statement confirms the contract was not purchased.');
        }
        throw new UncertainExecutionError(recovery.message);
      }
      throw error;
    }

    const buy = buyResponse.buy;
    if (!buy?.contract_id) throw new Error('Deriv did not confirm a contract purchase');

    return {
      contractId: Number(buy.contract_id),
      transactionId: buy.transaction_id ? Number(buy.transaction_id) : undefined,
      buyPrice: Number(buy.buy_price ?? proposal.ask_price),
    };
  } finally {
    try { socket.close(); } catch { /* ignore close errors */ }
  }
}

async function executePatBulkDemoOrders(
  targets: TargetAccount[],
  signal: TradeSignal,
  runId: string
) {
  const appId = process.env.DERIV_PAT_APP_ID?.trim();
  if (!appId) {
    for (const target of targets) {
      await updateExecutionOrder({
        runId,
        accountId: target.account.accountId,
        status: 'failed',
        errorCode: 'PAT_APP_ID_MISSING',
        errorMessage: 'DERIV_PAT_APP_ID is not configured.',
      });
      await releaseDailyStake(target.account.accountId, target.stake);
    }
    return;
  }

  const groups = new Map<string, TargetAccount[]>();
  for (const target of targets) {
    const key = `${target.currency}:${target.stake}`;
    groups.set(key, [...(groups.get(key) || []), target]);
  }

  for (const group of Array.from(groups.values())) {
    for (let offset = 0; offset < group.length; offset += 100) {
      const batch = group.slice(offset, offset + 100);
      const startedAt = Date.now();
      try {
        const response = await fetch(
          `${DERIV_API_URL}/trading/v1/options/contracts/bulk-purchase/demo`,
          {
            method: 'POST',
            headers: {
              'Deriv-App-ID': appId,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              contract_parameters: {
                ...signal.contractParameters,
                contract_type: signal.contractType,
                symbol: signal.symbol,
                currency: batch[0].currency,
                amount: batch[0].stake,
                basis: 'stake',
                ...(signal.contractParameters.duration !== undefined || signal.duration > 0 ? { duration: signal.contractParameters.duration ?? signal.duration } : {}),
                ...(signal.contractParameters.duration_unit || signal.durationUnit ? { duration_unit: signal.contractParameters.duration_unit ?? signal.durationUnit } : {}),
              },
              accounts: batch.map((target: TargetAccount) => ({
                token: target.account.accessToken,
                account_id: target.account.accountId,
              })),
            }),
            cache: 'no-store',
          }
        );
        const result = await response.json();
        if (!response.ok) {
          if (response.status >= 400 && response.status < 500 && response.status !== 429) {
            throw new DefinitiveBulkError(result.errors?.[0]?.message || 'Deriv rejected the bulk purchase request');
          }
          throw new Error(result.errors?.[0]?.message || 'Deriv bulk purchase response was inconclusive');
        }

        const transactions = result.data?.transactions ?? [];
        const byAccount = new Map<string, any>(
          transactions.map((transaction: any) => [String(transaction.account_id), transaction])
        );

        for (const target of batch) {
          const transaction = byAccount.get(target.account.accountId);
          if (!transaction) {
            await applyStatementRecovery(target, signal, runId, startedAt);
          } else if (transaction.error) {
            await updateExecutionOrder({
              runId,
              accountId: target.account.accountId,
              status: 'failed',
              errorCode: String(transaction.error.code || 'DERIV_ERROR'),
              errorMessage: String(transaction.error.message || 'Account purchase failed').slice(0, 240),
            });
            await releaseDailyStake(target.account.accountId, target.stake);
          } else if (!transaction.contract_id) {
            await applyStatementRecovery(target, signal, runId, startedAt);
          } else {
            await updateExecutionOrder({
              runId,
              accountId: target.account.accountId,
              status: 'open',
              contractId: Number(transaction.contract_id),
              transactionId: Number(transaction.transaction_id),
              buyPrice: Number(transaction.buy_price),
            });
          }
        }
      } catch (error) {
        if (error instanceof DefinitiveBulkError) {
          const failure = safeError(error);
          for (const target of batch) {
            await updateExecutionOrder({
              runId,
              accountId: target.account.accountId,
              status: 'failed',
              errorCode: failure.code,
              errorMessage: failure.message,
            });
            await releaseDailyStake(target.account.accountId, target.stake);
          }
        } else {
          await mapWithConcurrency(batch, 20, async (target) => {
            await applyStatementRecovery(target, signal, runId, startedAt);
            return null;
          });
        }
      }
    }
  }
}

async function executeOAuthOrders(
  targets: TargetAccount[],
  signal: TradeSignal,
  runId: string
) {
  let nextIndex = 0;
  const worker = async () => {
    while (nextIndex < targets.length) {
      const target = targets[nextIndex++];
      try {
        const result = await executeOAuthDemoOrder(target, signal);
        await updateExecutionOrder({
          runId,
          accountId: target.account.accountId,
          status: 'open',
          contractId: result.contractId,
          transactionId: result.transactionId,
          buyPrice: result.buyPrice,
        });
      } catch (error) {
        const failure = safeError(error);
        const uncertain = error instanceof UncertainExecutionError;
        await updateExecutionOrder({
          runId,
          accountId: target.account.accountId,
          status: uncertain ? 'pending' : 'failed',
          errorCode: uncertain ? 'EXECUTION_UNCERTAIN' : failure.code,
          errorMessage: failure.message,
        });
        if (!uncertain) {
          await releaseDailyStake(target.account.accountId, target.stake);
        }
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(MAX_PARALLEL_OAUTH_ORDERS, targets.length) }, () => worker())
  );
}

export async function executeDemoSignal(
  broadcasterUserId: string,
  signal: TradeSignal
) {
  const ownAccounts = await getUserDerivAccounts(broadcasterUserId);
  const followerAccounts = await getBroadcasterFollowers(broadcasterUserId);
  const allAccounts = [
    ...ownAccounts.filter((account) => account.status === 'active'),
    ...followerAccounts.filter((account) => account.status === 'active'),
  ];

  const uniqueAccounts = Array.from(
    new Map(allAccounts.map((account) => [account.accountId, account])).values()
  );

  const skipped: Array<{ accountId: string; reason: string }> = [];
  const connectionGroups = new Map<string, FollowerAccount>();
  for (const account of uniqueAccounts) {
    const key = `${account.userId}:${account.connectionType}`;
    if (!connectionGroups.has(key)) connectionGroups.set(key, account);
  }

  const metadataResults = await mapWithConcurrency(
    Array.from(connectionGroups.entries()),
    20,
    async ([key, account]) => {
      try {
        const metadata = await getAccountMetadata(account);
        return {
          key,
          metadata: new Map(metadata.map((item) => [item.accountId, item] as const)),
          error: null as string | null,
        };
      } catch (error) {
        return { key, metadata: new Map<string, any>(), error: safeError(error).message };
      }
    }
  );
  const metadataByConnection = new Map(
    metadataResults.map((result) => [result.key, result] as const)
  );

  const [settingsList, dailyStakeMap] = await Promise.all([
    getExecutionSettingsForAccounts(uniqueAccounts.map((account) => account.accountId)),
    getDailyStakesForAccounts(uniqueAccounts.map((account) => account.accountId)),
  ]);
  const settingsByAccount = new Map(settingsList.map((settings) => [settings.accountId, settings] as const));
  const candidates: TargetAccount[] = [];
  const openCounts = await getOpenExecutionCounts(uniqueAccounts.map((account) => account.accountId));

  for (const account of uniqueAccounts) {
    if (
      account.connectionType === 'oauth' &&
      account.tokenExpiresAt &&
      Date.parse(account.tokenExpiresAt) <= Date.now() + 60_000
    ) {
      skipped.push({ accountId: account.accountId, reason: 'Deriv OAuth token has expired or is about to expire. Reconnect this customer account.' });
      continue;
    }

    const settings = settingsByAccount.get(account.accountId);
    if (!settings?.copyEnabled) {
      skipped.push({ accountId: account.accountId, reason: 'Customer has not enabled demo copy trading.' });
      continue;
    }

    const connectionKey = `${account.userId}:${account.connectionType}`;
    const metadataResult = metadataByConnection.get(connectionKey);
    if (metadataResult?.error) {
      skipped.push({ accountId: account.accountId, reason: metadataResult.error });
      continue;
    }

    const accountInfo = metadataResult?.metadata.get(account.accountId);
    if (!accountInfo || accountInfo.status !== 'active') {
      skipped.push({ accountId: account.accountId, reason: 'Deriv account is not active or could not be verified.' });
      continue;
    }
    if (String(accountInfo.accountType).toLowerCase() !== 'demo') {
      skipped.push({ accountId: account.accountId, reason: 'Real-money accounts are blocked by the demo-only execution engine.' });
      continue;
    }

    if ((openCounts.get(account.accountId) ?? 0) >= 1) {
      skipped.push({ accountId: account.accountId, reason: 'This account already has an open Forex Pulse demo contract.' });
      continue;
    }

    const dailyUsed = dailyStakeMap.get(account.accountId) ?? 0;
    const remainingDaily = settings.maxDailyStake - dailyUsed;
    const stake = Math.min(signal.stake, settings.maxStake, remainingDaily);
    if (stake < MIN_DEMO_STAKE) {
      skipped.push({ accountId: account.accountId, reason: 'The account has reached its daily demo stake cap.' });
      continue;
    }

    candidates.push({
      account,
      currency: accountInfo.currency,
      accountType: accountInfo.accountType,
      stake,
      dailyCap: settings.maxDailyStake,
    });
  }

  if (candidates.length === 0) {
    return {
      ok: false,
      message: 'No customer-approved demo accounts are eligible for this signal.',
      executed: 0,
      failed: 0,
      skipped,
      orders: [],
    };
  }

  const run = await createExecutionRun({
    broadcasterUserId,
    signalId: signal.signalId,
    symbol: signal.symbol,
    direction: signal.contractType,
    contractType: signal.contractType,
    contractParameters: signal.contractParameters,
    requestedStake: signal.stake,
    duration: signal.duration,
    durationUnit: signal.durationUnit,
  });
  if (run.duplicate) {
    return {
      ok: false,
      duplicate: true,
      message: 'This signal ID has already been processed. No duplicate purchases were sent.',
      runId: run.id,
      executed: 0,
      failed: 0,
      skipped,
      orders: await getExecutionOrders(run.id),
    };
  }

  const reservedTargets: TargetAccount[] = [];
  for (const target of candidates) {
    const reserved = await reserveDailyStake(
      target.account.accountId,
      target.stake,
      target.dailyCap
    );
    if (!reserved) {
      skipped.push({ accountId: target.account.accountId, reason: 'The daily demo stake cap was reached by another concurrent signal.' });
      continue;
    }

    const orderId = await createExecutionOrder({
      runId: run.id,
      userId: target.account.userId,
      accountId: target.account.accountId,
      connectionType: target.account.connectionType,
      currency: target.currency,
      stake: target.stake,
    });
    if (!orderId) {
      await releaseDailyStake(target.account.accountId, target.stake);
      skipped.push({ accountId: target.account.accountId, reason: 'An execution record already exists for this signal and account.' });
      continue;
    }
    reservedTargets.push(target);
  }

  const patTargets = reservedTargets.filter((target) => target.account.connectionType === 'pat');
  const oauthTargets = reservedTargets.filter((target) => target.account.connectionType === 'oauth');

  await Promise.all([
    executePatBulkDemoOrders(patTargets, signal, run.id),
    executeOAuthOrders(oauthTargets, signal, run.id),
  ]);

  const runStatus = await finalizeExecutionRun(run.id);
  const orders = await getExecutionOrders(run.id);
  const executed = orders.filter((order) => order.status === 'open').length;
  const failed = orders.filter((order) => order.status === 'failed' || order.status === 'rejected').length;

  return {
    ok: executed > 0,
    runId: run.id,
    runStatus,
    message: executed > 0
      ? `Demo signal processed for ${executed} account(s).`
      : 'No demo orders were placed. Review the per-account errors.',
    executed,
    failed,
    skipped,
    orders,
  };
}


export async function reconcileDemoExecutions(
  userId: string,
  role: 'owner' | 'broadcaster' | 'follower'
) {
  const pendingOrders = await getPendingExecutionOrdersForUser(userId, role);
  const pendingResults = await mapWithConcurrency(pendingOrders, 20, async (order) => {
    const target: TargetAccount = {
      account: {
        userId: order.userId,
        accountId: order.accountId,
        accessToken: order.accessToken,
        connectionType: order.connectionType,
        tokenExpiresAt: null,
      },
      currency: order.currency,
      accountType: 'demo',
      stake: order.stake,
      dailyCap: 5,
    };
    const signal: TradeSignal = {
      signalId: order.signalId,
      symbol: order.symbol,
      contractType: order.contractType,
      stake: order.stake,
      duration: order.duration,
      durationUnit: order.durationUnit,
      contractParameters: order.contractParameters,
    };
    const recovery = await recoverPurchaseFromStatement(
      target,
      signal,
      Date.parse(order.createdAt)
    );
    if (recovery.kind === 'found') {
      await updateExecutionOrder({
        runId: order.runId,
        accountId: order.accountId,
        status: 'open',
        contractId: recovery.contractId,
        transactionId: recovery.transactionId,
        buyPrice: recovery.buyPrice,
      });
      await finalizeExecutionRun(order.runId);
      return { accountId: order.accountId, checked: 1, recovered: 1, closed: 0, error: null };
    }
    if (recovery.kind === 'not_found') {
      await updateExecutionOrder({
        runId: order.runId,
        accountId: order.accountId,
        status: 'failed',
        errorCode: 'PURCHASE_NOT_FOUND',
        errorMessage: 'Deriv statement confirms no purchase was recorded.',
      });
      await releaseDailyStake(order.accountId, order.stake);
      await finalizeExecutionRun(order.runId);
      return { accountId: order.accountId, checked: 1, recovered: 0, closed: 0, error: null };
    }
    await updateExecutionOrder({
      runId: order.runId,
      accountId: order.accountId,
      status: 'pending',
      errorCode: 'EXECUTION_UNCERTAIN',
      errorMessage: recovery.message,
    });
    return { accountId: order.accountId, checked: 1, recovered: 0, closed: 0, error: recovery.message };
  });

  const openOrders = await getOpenExecutionOrdersForUser(userId, role);
  const grouped = new Map<string, typeof openOrders>();
  for (const order of openOrders) {
    grouped.set(order.accountId, [...(grouped.get(order.accountId) || []), order]);
  }

  const openResults = await mapWithConcurrency(
    Array.from(grouped.entries()),
    20,
    async ([accountId, orders]) => {
      const first = orders[0];
      const authAccount: AuthAccount = {
        accountId,
        accessToken: first.accessToken,
        connectionType: first.connectionType,
      };
      let socket: WebSocket | null = null;
      let closed = 0;
      try {
        const url = await requestOtpUrl(authAccount);
        socket = new WebSocket(url);
        await waitForSocketOpen(socket);

        let reqId = 100;
        for (const order of orders) {
          const response: any = await requestSocket(socket, {
            proposal_open_contract: 1,
            contract_id: order.contractId,
          }, reqId++);
          const contract = response.proposal_open_contract;
          if (contract?.is_sold) {
            await updateExecutionOrder({
              runId: order.runId,
              accountId,
              status: 'closed',
              profit: Number(contract.profit ?? 0),
              payout: Number(contract.payout ?? 0),
              sellPrice: Number(contract.sell_price ?? 0),
            });
            closed += 1;
          } else {
            await updateExecutionOrder({
              runId: order.runId,
              accountId,
              status: 'open',
            });
          }
        }
        return { accountId, checked: orders.length, closed, error: null };
      } catch (error) {
        return { accountId, checked: orders.length, closed, error: safeError(error).message };
      } finally {
        try { socket?.close(); } catch { /* ignore close errors */ }
      }
    }
  );

  return {
    checked: pendingResults.reduce((sum, item) => sum + item.checked, 0) +
      openResults.reduce((sum, item) => sum + item.checked, 0),
    recovered: pendingResults.reduce((sum, item) => sum + item.recovered, 0),
    closed: openResults.reduce((sum, item) => sum + item.closed, 0),
    accounts: [...pendingResults, ...openResults],
  };
}
