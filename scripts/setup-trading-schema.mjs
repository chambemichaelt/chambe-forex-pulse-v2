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

await sql`CREATE INDEX IF NOT EXISTS idx_deriv_accounts_user ON deriv_accounts(user_id)`;
await sql`CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`;
await sql`CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at)`;
await sql`CREATE INDEX IF NOT EXISTS idx_bf_broadcaster ON broadcaster_followers(broadcaster_user_id)`;
await sql`CREATE INDEX IF NOT EXISTS idx_bf_follower ON broadcaster_followers(follower_user_id)`;
await sql`CREATE INDEX IF NOT EXISTS idx_trades_created ON trades(created_at DESC)`;
await sql`CREATE INDEX IF NOT EXISTS idx_commissions_created ON commissions(created_at DESC)`;

console.log('Forex Pulse database schema is ready.');
