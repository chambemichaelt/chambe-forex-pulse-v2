import { neon } from '@neondatabase/serverless';

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is required to initialize the Forex Pulse database.');
}
const sql = neon(process.env.DATABASE_URL);

await sql`
CREATE TABLE IF NOT EXISTS forex_pulse_users (
  id TEXT PRIMARY KEY,
  forex_pulse_id TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner','broadcaster','follower')),
  status TEXT NOT NULL CHECK (status IN ('pending','active','suspended','disabled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)`;

await sql`
CREATE TABLE IF NOT EXISTS deriv_accounts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES forex_pulse_users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner','broadcaster','follower')),
  email TEXT NOT NULL,
  login_id TEXT NOT NULL,
  account_id TEXT NOT NULL UNIQUE,
  connection_type TEXT NOT NULL DEFAULT 'oauth' CHECK (connection_type IN ('oauth','pat')),
  access_token TEXT NOT NULL,
  refresh_token TEXT,
  scopes TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)`;

await sql`
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES forex_pulse_users(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  account_id TEXT NOT NULL,
  session_data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
)`;

await sql`
CREATE TABLE IF NOT EXISTS broadcaster_followers (
  id TEXT PRIMARY KEY,
  broadcaster_user_id TEXT NOT NULL REFERENCES forex_pulse_users(id) ON DELETE CASCADE,
  follower_user_id TEXT NOT NULL REFERENCES forex_pulse_users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('active','paused','inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (broadcaster_user_id, follower_user_id),
  CHECK (broadcaster_user_id <> follower_user_id)
)`;

await sql`
CREATE TABLE IF NOT EXISTS trades (
  id TEXT PRIMARY KEY,
  symbol TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('CALL','PUT')),
  amount NUMERIC NOT NULL,
  price NUMERIC NOT NULL,
  commission NUMERIC NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('open','closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  broadcaster TEXT NOT NULL,
  follower_count INTEGER NOT NULL DEFAULT 0,
  contract_id BIGINT,
  follower_id TEXT
)`;

await sql`
CREATE TABLE IF NOT EXISTS commissions (
  id TEXT PRIMARY KEY,
  trade_id TEXT NOT NULL REFERENCES trades(id) ON DELETE CASCADE,
  follower_id TEXT NOT NULL,
  amount NUMERIC NOT NULL,
  rate NUMERIC NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)`;

await sql`
CREATE TABLE IF NOT EXISTS account_execution_settings (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES forex_pulse_users(id) ON DELETE CASCADE,
  deriv_account_id TEXT NOT NULL UNIQUE REFERENCES deriv_accounts(account_id) ON DELETE CASCADE,
  copy_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  max_stake NUMERIC NOT NULL DEFAULT 1 CHECK (max_stake > 0 AND max_stake <= 1),
  max_daily_stake NUMERIC NOT NULL DEFAULT 5 CHECK (max_daily_stake > 0 AND max_daily_stake <= 5),
  allow_live BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)`;

await sql`
CREATE TABLE IF NOT EXISTS execution_runs (
  id TEXT PRIMARY KEY,
  broadcaster_user_id TEXT NOT NULL REFERENCES forex_pulse_users(id) ON DELETE CASCADE,
  signal_id TEXT NOT NULL,
  symbol TEXT NOT NULL,
  direction TEXT NOT NULL,
  contract_type TEXT NOT NULL,
  contract_parameters JSONB NOT NULL DEFAULT '{}'::jsonb,
  requested_stake NUMERIC NOT NULL CHECK (requested_stake > 0),
  duration INTEGER NOT NULL DEFAULT 0 CHECK (duration >= 0),
  duration_unit TEXT NOT NULL CHECK (duration_unit IN ('s','m','h','d','t')),
  status TEXT NOT NULL CHECK (status IN ('processing','completed','partial','failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  UNIQUE (broadcaster_user_id, signal_id)
)`;

await sql`
CREATE TABLE IF NOT EXISTS execution_orders (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES execution_runs(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES forex_pulse_users(id) ON DELETE CASCADE,
  deriv_account_id TEXT NOT NULL REFERENCES deriv_accounts(account_id) ON DELETE CASCADE,
  connection_type TEXT NOT NULL CHECK (connection_type IN ('oauth','pat')),
  currency TEXT NOT NULL,
  stake NUMERIC NOT NULL CHECK (stake > 0),
  status TEXT NOT NULL CHECK (status IN ('pending','open','closed','failed','rejected')),
  contract_id BIGINT,
  transaction_id BIGINT,
  buy_price NUMERIC,
  error_code TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (run_id, deriv_account_id)
)`;

await sql`ALTER TABLE execution_runs ADD COLUMN IF NOT EXISTS contract_type TEXT`;
await sql`ALTER TABLE execution_runs ADD COLUMN IF NOT EXISTS contract_parameters JSONB NOT NULL DEFAULT '{}'::jsonb`;
await sql`UPDATE execution_runs SET contract_type = direction WHERE contract_type IS NULL`;
await sql`ALTER TABLE execution_runs ALTER COLUMN contract_type SET NOT NULL`;
await sql`ALTER TABLE execution_runs DROP CONSTRAINT IF EXISTS execution_runs_direction_check`;
await sql`ALTER TABLE execution_runs DROP CONSTRAINT IF EXISTS execution_runs_duration_check`;
await sql`ALTER TABLE execution_runs DROP CONSTRAINT IF EXISTS execution_runs_duration_nonnegative_check`;
await sql`ALTER TABLE execution_runs ADD CONSTRAINT execution_runs_duration_nonnegative_check CHECK (duration >= 0)`;

await sql`CREATE INDEX IF NOT EXISTS idx_deriv_accounts_user ON deriv_accounts(user_id)`;
await sql`CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`;
await sql`CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at)`;
await sql`CREATE INDEX IF NOT EXISTS idx_bf_broadcaster ON broadcaster_followers(broadcaster_user_id)`;
await sql`CREATE INDEX IF NOT EXISTS idx_bf_follower ON broadcaster_followers(follower_user_id)`;
await sql`CREATE INDEX IF NOT EXISTS idx_trades_created ON trades(created_at DESC)`;
await sql`CREATE INDEX IF NOT EXISTS idx_commissions_created ON commissions(created_at DESC)`;
await sql`
CREATE TABLE IF NOT EXISTS execution_daily_usage (
  deriv_account_id TEXT NOT NULL REFERENCES deriv_accounts(account_id) ON DELETE CASCADE,
  usage_date DATE NOT NULL,
  reserved_stake NUMERIC NOT NULL DEFAULT 0 CHECK (reserved_stake >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (deriv_account_id, usage_date)
)`;

await sql`ALTER TABLE execution_orders ADD COLUMN IF NOT EXISTS profit NUMERIC`;
await sql`ALTER TABLE execution_orders ADD COLUMN IF NOT EXISTS payout NUMERIC`;
await sql`ALTER TABLE execution_orders ADD COLUMN IF NOT EXISTS sell_price NUMERIC`;
await sql`ALTER TABLE execution_orders ADD COLUMN IF NOT EXISTS last_checked_at TIMESTAMPTZ`;

await sql`CREATE INDEX IF NOT EXISTS idx_exec_settings_user ON account_execution_settings(user_id)`;
await sql`CREATE INDEX IF NOT EXISTS idx_exec_orders_account_date ON execution_orders(deriv_account_id, created_at DESC)`;
await sql`CREATE INDEX IF NOT EXISTS idx_exec_orders_run ON execution_orders(run_id)`;
await sql`CREATE INDEX IF NOT EXISTS idx_exec_usage_date ON execution_daily_usage(usage_date)`;

console.log('Forex Pulse database schema is ready.');
