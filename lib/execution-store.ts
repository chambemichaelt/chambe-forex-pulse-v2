import { randomUUID } from 'crypto';
import { sql } from '@/lib/neon';
import { decryptToken } from '@/lib/db';

export interface AccountExecutionSettings {
  accountId: string;
  copyEnabled: boolean;
  maxStake: number;
  maxDailyStake: number;
  allowLive: false;
}

export interface ExecutionRunInput {
  broadcasterUserId: string;
  signalId: string;
  symbol: string;
  direction: string;
  contractType: string;
  contractParameters: Record<string, unknown>;
  requestedStake: number;
  duration: number;
  durationUnit: 's' | 'm' | 'h' | 'd' | 't';
}

export interface ExecutionOrderInput {
  runId: string;
  userId: string;
  accountId: string;
  connectionType: 'oauth' | 'pat';
  currency: string;
  stake: number;
}

export const DEFAULT_EXECUTION_SETTINGS = {
  copyEnabled: false,
  maxStake: 1,
  maxDailyStake: 5,
  allowLive: false as const,
};

export async function getAccountExecutionSettings(
  userId: string,
  accountId: string
): Promise<AccountExecutionSettings> {
  const rows = await sql`
    SELECT deriv_account_id, copy_enabled, max_stake, max_daily_stake
    FROM account_execution_settings
    WHERE user_id = ${userId} AND deriv_account_id = ${accountId}
    LIMIT 1
  `;
  if (rows.length === 0) {
    return { accountId, ...DEFAULT_EXECUTION_SETTINGS };
  }
  const row = rows[0];
  return {
    accountId: row.deriv_account_id,
    copyEnabled: Boolean(row.copy_enabled),
    maxStake: Number(row.max_stake),
    maxDailyStake: Number(row.max_daily_stake),
    allowLive: false,
  };
}

export async function getUserExecutionSettings(
  userId: string,
  accountIds: string[]
): Promise<AccountExecutionSettings[]> {
  if (accountIds.length === 0) return [];
  const rows = await sql`
    SELECT deriv_account_id, copy_enabled, max_stake, max_daily_stake
    FROM account_execution_settings
    WHERE user_id = ${userId}
  `;
  const byAccount = new Map(rows.map((row) => [row.deriv_account_id, row]));
  return accountIds.map((accountId) => {
    const row = byAccount.get(accountId);
    return row
      ? {
          accountId,
          copyEnabled: Boolean(row.copy_enabled),
          maxStake: Number(row.max_stake),
          maxDailyStake: Number(row.max_daily_stake),
          allowLive: false as const,
        }
      : { accountId, ...DEFAULT_EXECUTION_SETTINGS };
  });
}

export async function saveAccountExecutionSettings(input: {
  userId: string;
  accountId: string;
  copyEnabled: boolean;
  maxStake: number;
  maxDailyStake: number;
}): Promise<AccountExecutionSettings> {
  const rows = await sql`
    INSERT INTO account_execution_settings (
      id, user_id, deriv_account_id, copy_enabled, max_stake,
      max_daily_stake, allow_live, created_at, updated_at
    )
    VALUES (
      ${`execset_${randomUUID()}`}, ${input.userId}, ${input.accountId},
      ${input.copyEnabled}, ${input.maxStake}, ${input.maxDailyStake},
      FALSE, NOW(), NOW()
    )
    ON CONFLICT (deriv_account_id)
    DO UPDATE SET
      copy_enabled = EXCLUDED.copy_enabled,
      max_stake = EXCLUDED.max_stake,
      max_daily_stake = EXCLUDED.max_daily_stake,
      allow_live = FALSE,
      updated_at = NOW()
    WHERE account_execution_settings.user_id = EXCLUDED.user_id
    RETURNING deriv_account_id, copy_enabled, max_stake, max_daily_stake
  `;
  if (!rows[0]) throw new Error('Execution settings could not be saved for this account.');
  const row = rows[0];
  return {
    accountId: row.deriv_account_id,
    copyEnabled: Boolean(row.copy_enabled),
    maxStake: Number(row.max_stake),
    maxDailyStake: Number(row.max_daily_stake),
    allowLive: false,
  };
}

export async function createExecutionRun(input: ExecutionRunInput): Promise<{
  id: string;
  duplicate: boolean;
  status: string;
}> {
  const id = `run_${randomUUID()}`;
  const rows = await sql`
    INSERT INTO execution_runs (
      id, broadcaster_user_id, signal_id, symbol, direction,
      contract_type, contract_parameters, requested_stake, duration, duration_unit, status, created_at
    )
    VALUES (
      ${id}, ${input.broadcasterUserId}, ${input.signalId}, ${input.symbol},
      ${input.direction}, ${input.contractType}, ${JSON.stringify(input.contractParameters)}::jsonb,
      ${input.requestedStake}, ${input.duration}, ${input.durationUnit}, 'processing', NOW()
    )
    ON CONFLICT (broadcaster_user_id, signal_id) DO NOTHING
    RETURNING id, status
  `;
  if (rows[0]) return { id: rows[0].id, duplicate: false, status: rows[0].status };

  const existing = await sql`
    SELECT id, status FROM execution_runs
    WHERE broadcaster_user_id = ${input.broadcasterUserId}
      AND signal_id = ${input.signalId}
    LIMIT 1
  `;
  return { id: existing[0]?.id ?? '', duplicate: true, status: existing[0]?.status ?? 'unknown' };
}

export async function createExecutionOrder(input: ExecutionOrderInput): Promise<string> {
  const id = `order_${randomUUID()}`;
  const rows = await sql`
    INSERT INTO execution_orders (
      id, run_id, user_id, deriv_account_id, connection_type,
      currency, stake, status, created_at, updated_at
    )
    VALUES (
      ${id}, ${input.runId}, ${input.userId}, ${input.accountId},
      ${input.connectionType}, ${input.currency}, ${input.stake},
      'pending', NOW(), NOW()
    )
    ON CONFLICT (run_id, deriv_account_id) DO NOTHING
    RETURNING id
  `;
  return rows[0]?.id ?? '';
}

export async function updateExecutionOrder(input: {
  runId: string;
  accountId: string;
  status: 'pending' | 'open' | 'failed' | 'rejected' | 'closed';
  contractId?: number;
  transactionId?: number;
  buyPrice?: number;
  errorCode?: string;
  errorMessage?: string;
  profit?: number;
  payout?: number;
  sellPrice?: number;
}): Promise<void> {
  await sql`
    UPDATE execution_orders
    SET status = ${input.status},
        contract_id = COALESCE(${input.contractId ?? null}, contract_id),
        transaction_id = COALESCE(${input.transactionId ?? null}, transaction_id),
        buy_price = COALESCE(${input.buyPrice ?? null}, buy_price),
        profit = COALESCE(${input.profit ?? null}, profit),
        payout = COALESCE(${input.payout ?? null}, payout),
        sell_price = COALESCE(${input.sellPrice ?? null}, sell_price),
        error_code = COALESCE(${input.errorCode ?? null}, error_code),
        error_message = COALESCE(${input.errorMessage ?? null}, error_message),
        last_checked_at = NOW(),
        updated_at = NOW()
    WHERE run_id = ${input.runId}
      AND deriv_account_id = ${input.accountId}
  `;
}

function getHarareUsageDate(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Harare' }).format(new Date());
}

export async function getExecutionSettingsForAccounts(
  accountIds: string[]
): Promise<AccountExecutionSettings[]> {
  if (accountIds.length === 0) return [];
  const jsonIds = JSON.stringify(accountIds);
  const rows = await sql`
    SELECT deriv_account_id, copy_enabled, max_stake, max_daily_stake
    FROM account_execution_settings
    WHERE deriv_account_id IN (
      SELECT jsonb_array_elements_text(${jsonIds}::jsonb)
    )
  `;
  const byAccount = new Map(rows.map((row) => [row.deriv_account_id, row]));
  return accountIds.map((accountId) => {
    const row = byAccount.get(accountId);
    return row
      ? {
          accountId,
          copyEnabled: Boolean(row.copy_enabled),
          maxStake: Number(row.max_stake),
          maxDailyStake: Number(row.max_daily_stake),
          allowLive: false as const,
        }
      : { accountId, ...DEFAULT_EXECUTION_SETTINGS };
  });
}

export async function getDailyStakesForAccounts(accountIds: string[]): Promise<Map<string, number>> {
  if (accountIds.length === 0) return new Map();
  const jsonIds = JSON.stringify(accountIds);
  const usageDate = getHarareUsageDate();
  const rows = await sql`
    SELECT deriv_account_id, reserved_stake
    FROM execution_daily_usage
    WHERE usage_date = ${usageDate}::date
      AND deriv_account_id IN (
        SELECT jsonb_array_elements_text(${jsonIds}::jsonb)
      )
  `;
  return new Map(rows.map((row) => [row.deriv_account_id, Number(row.reserved_stake)]));
}

export async function getAccountDailyStake(accountId: string): Promise<number> {
  const usageDate = getHarareUsageDate();
  const rows = await sql`
    SELECT COALESCE(reserved_stake, 0)::float8 AS total
    FROM execution_daily_usage
    WHERE deriv_account_id = ${accountId}
      AND usage_date = ${usageDate}::date
    LIMIT 1
  `;
  return Number(rows[0]?.total ?? 0);
}

export async function reserveDailyStake(
  accountId: string,
  stake: number,
  dailyCap: number
): Promise<boolean> {
  const usageDate = getHarareUsageDate();
  const rows = await sql`
    INSERT INTO execution_daily_usage (
      deriv_account_id, usage_date, reserved_stake, updated_at
    )
    SELECT ${accountId}, ${usageDate}::date, ${stake}, NOW()
    WHERE ${stake} <= ${dailyCap}
    ON CONFLICT (deriv_account_id, usage_date)
    DO UPDATE SET
      reserved_stake = execution_daily_usage.reserved_stake + EXCLUDED.reserved_stake,
      updated_at = NOW()
    WHERE execution_daily_usage.reserved_stake + EXCLUDED.reserved_stake <= ${dailyCap}
    RETURNING reserved_stake
  `;
  return rows.length > 0;
}

export async function releaseDailyStake(accountId: string, stake: number): Promise<void> {
  const usageDate = getHarareUsageDate();
  await sql`
    UPDATE execution_daily_usage
    SET reserved_stake = GREATEST(0, reserved_stake - ${stake}),
        updated_at = NOW()
    WHERE deriv_account_id = ${accountId}
      AND usage_date = ${usageDate}::date
  `;
}

export async function finalizeExecutionRun(runId: string): Promise<string> {
  const rows = await sql`
    SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE status IN ('open','closed'))::int AS succeeded,
      COUNT(*) FILTER (WHERE status IN ('failed','rejected'))::int AS failed,
      COUNT(*) FILTER (WHERE status = 'pending')::int AS pending
    FROM execution_orders
    WHERE run_id = ${runId}
  `;
  const succeeded = Number(rows[0]?.succeeded ?? 0);
  const failed = Number(rows[0]?.failed ?? 0);
  const pending = Number(rows[0]?.pending ?? 0);
  const status = pending > 0
    ? 'processing'
    : succeeded === 0
      ? 'failed'
      : failed > 0
        ? 'partial'
        : 'completed';
  await sql`
    UPDATE execution_runs
    SET status = ${status},
        completed_at = CASE WHEN ${status} = 'processing' THEN NULL ELSE NOW() END
    WHERE id = ${runId}
  `;
  return status;
}

export async function getExecutionRun(runId: string) {
  const rows = await sql`
    SELECT id, signal_id, symbol, direction, requested_stake,
      duration, duration_unit, status, created_at, completed_at
    FROM execution_runs
    WHERE id = ${runId}
    LIMIT 1
  `;
  return rows[0] ?? null;
}

export async function getExecutionOrders(runId: string) {
  const rows = await sql`
    SELECT deriv_account_id, currency, stake, status, contract_id,
      transaction_id, buy_price, profit, payout, sell_price, error_code, error_message
    FROM execution_orders
    WHERE run_id = ${runId}
    ORDER BY created_at ASC
  `;
  return rows.map((row) => ({
    accountId: row.deriv_account_id,
    currency: row.currency,
    stake: Number(row.stake),
    status: row.status,
    contractId: row.contract_id ? Number(row.contract_id) : null,
    transactionId: row.transaction_id ? Number(row.transaction_id) : null,
    buyPrice: row.buy_price === null ? null : Number(row.buy_price),
    profit: row.profit === null ? null : Number(row.profit),
    payout: row.payout === null ? null : Number(row.payout),
    sellPrice: row.sell_price === null ? null : Number(row.sell_price),
    commissionAmount: Number(row.commission_amount ?? 0),
    commissionRate: 0.03,
    errorCode: row.error_code,
    errorMessage: row.error_message,
  }));
}


export async function getExecutionHistory(
  userId: string,
  role: 'owner' | 'broadcaster' | 'follower'
) {
  const rows = await sql`
    SELECT
      er.id AS run_id,
      er.signal_id,
      er.symbol,
      er.direction,
      er.requested_stake,
      er.duration,
      er.duration_unit,
      er.status AS run_status,
      er.created_at AS run_created_at,
      eo.user_id,
      eo.deriv_account_id,
      eo.currency,
      eo.stake,
      eo.status AS order_status,
      eo.contract_id,
      eo.transaction_id,
      eo.buy_price,
      eo.profit,
      eo.payout,
      eo.sell_price,
      CASE WHEN eo.status IN ('open', 'closed') THEN ROUND(eo.stake * 0.03, 2) ELSE 0 END AS commission_amount,
      eo.error_code,
      eo.error_message
    FROM execution_runs er
    INNER JOIN execution_orders eo ON eo.run_id = er.id
    WHERE (
      ${role} = 'owner'
      OR (${role} = 'broadcaster' AND er.broadcaster_user_id = ${userId})
      OR (${role} = 'follower' AND eo.user_id = ${userId})
    )
    ORDER BY er.created_at DESC
    LIMIT 100
  `;
  return rows.map((row) => ({
    runId: row.run_id,
    signalId: row.signal_id,
    symbol: row.symbol,
    direction: row.direction,
    requestedStake: Number(row.requested_stake),
    duration: Number(row.duration),
    durationUnit: row.duration_unit,
    runStatus: row.run_status,
    createdAt: new Date(row.run_created_at).toISOString(),
    userId: row.user_id,
    accountId: row.deriv_account_id,
    currency: row.currency,
    stake: Number(row.stake),
    status: row.order_status,
    contractId: row.contract_id ? Number(row.contract_id) : null,
    transactionId: row.transaction_id ? Number(row.transaction_id) : null,
    buyPrice: row.buy_price === null ? null : Number(row.buy_price),
    profit: row.profit === null ? null : Number(row.profit),
    payout: row.payout === null ? null : Number(row.payout),
    sellPrice: row.sell_price === null ? null : Number(row.sell_price),
    commissionAmount: Number(row.commission_amount ?? 0),
    commissionRate: 0.03,
    errorCode: row.error_code,
    errorMessage: row.error_message,
  }));
}


export async function getOpenExecutionCounts(accountIds: string[]): Promise<Map<string, number>> {
  if (accountIds.length === 0) return new Map();
  const jsonIds = JSON.stringify(accountIds);
  const rows = await sql`
    SELECT deriv_account_id, COUNT(*)::int AS open_count
    FROM execution_orders
    WHERE status IN ('open','pending')
      AND deriv_account_id IN (
        SELECT jsonb_array_elements_text(${jsonIds}::jsonb)
      )
    GROUP BY deriv_account_id
  `;
  return new Map(rows.map((row) => [row.deriv_account_id, Number(row.open_count)]));
}

export async function getOpenExecutionOrdersForUser(
  userId: string,
  role: 'owner' | 'broadcaster' | 'follower'
) {
  const rows = await sql`
    SELECT
      eo.run_id,
      eo.user_id,
      eo.deriv_account_id,
      eo.contract_id,
      da.connection_type,
      da.access_token
    FROM execution_orders eo
    INNER JOIN execution_runs er ON er.id = eo.run_id
    INNER JOIN deriv_accounts da ON da.account_id = eo.deriv_account_id
    WHERE eo.status = 'open'
      AND eo.contract_id IS NOT NULL
      AND (
        ${role} = 'owner'
        OR (${role} = 'broadcaster' AND er.broadcaster_user_id = ${userId})
        OR (${role} = 'follower' AND eo.user_id = ${userId})
      )
    ORDER BY eo.created_at ASC
    LIMIT 500
  `;
  return rows.map((row) => ({
    runId: row.run_id,
    userId: row.user_id,
    accountId: row.deriv_account_id,
    contractId: Number(row.contract_id),
    connectionType: row.connection_type as 'oauth' | 'pat',
    accessToken: decryptToken(row.access_token),
  }));
}


export async function getPendingExecutionOrdersForUser(
  userId: string,
  role: 'owner' | 'broadcaster' | 'follower'
) {
  const rows = await sql`
    SELECT
      eo.run_id,
      eo.user_id,
      eo.deriv_account_id,
      da.connection_type,
      da.access_token,
      eo.currency,
      eo.stake,
      eo.created_at,
      er.signal_id,
      er.symbol,
      er.contract_type,
      er.contract_parameters,
      er.duration,
      er.duration_unit
    FROM execution_orders eo
    INNER JOIN execution_runs er ON er.id = eo.run_id
    INNER JOIN deriv_accounts da ON da.account_id = eo.deriv_account_id
    WHERE eo.status = 'pending'
      AND eo.contract_id IS NULL
      AND eo.created_at < NOW() - INTERVAL '90 seconds'
      AND (
        ${role} = 'owner'
        OR (${role} = 'broadcaster' AND er.broadcaster_user_id = ${userId})
        OR (${role} = 'follower' AND eo.user_id = ${userId})
      )
    ORDER BY eo.created_at ASC
    LIMIT 500
  `;
  return rows.map((row) => ({
    runId: row.run_id,
    userId: row.user_id,
    accountId: row.deriv_account_id,
    connectionType: row.connection_type as 'oauth' | 'pat',
    accessToken: decryptToken(row.access_token),
    currency: row.currency,
    stake: Number(row.stake),
    createdAt: new Date(row.created_at).toISOString(),
    signalId: row.signal_id,
    symbol: row.symbol,
    contractType: row.contract_type || row.direction,
    contractParameters: row.contract_parameters ?? {},
    duration: Number(row.duration),
    durationUnit: row.duration_unit as 's' | 'm' | 'h' | 'd' | 't',
  }));
}
