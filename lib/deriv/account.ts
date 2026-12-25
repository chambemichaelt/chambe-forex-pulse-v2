const DERIV_API_URL = 'https://api.derivws.com';

export interface DerivAccountInfo {
  accountId: string;
  loginId: string;
  balance: number;
  currency: string;
  email: string;
  accountType: string;
  status: string;
}

interface DerivAccount {
  account_id: string;
  balance?: number;
  currency?: string;
  account_type?: string;
  status?: string;
  loginid?: string;
}

interface DerivAccountsResponse {
  data?: DerivAccount[];
  errors?: Array<{ code?: string; message?: string }>;
}

async function getAccounts(accessToken: string): Promise<DerivAccount[]> {
  if (!accessToken) throw new Error('Deriv access token is required');
  const response = await fetch(`${DERIV_API_URL}/trading/v1/options/accounts`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: 'no-store',
  });
  const data = (await response.json()) as DerivAccountsResponse;
  if (!response.ok) {
    throw new Error(data.errors?.[0]?.message || 'Failed to retrieve Deriv accounts');
  }
  return data.data || [];
}

/**
 * Returns every Options account visible to the authenticated Deriv user.
 * A single OAuth authorization may expose multiple demo/real accounts.
 */
export async function getDerivAccountsInfo(accessToken: string): Promise<DerivAccountInfo[]> {
  const accounts = await getAccounts(accessToken);
  if (accounts.length === 0) throw new Error('No Deriv Options account was found');

  return accounts.map((account) => ({
    accountId: account.account_id,
    loginId: account.loginid || account.account_id,
    balance: Number(account.balance ?? 0),
    currency: account.currency || 'USD',
    email: '',
    accountType: account.account_type || 'unknown',
    status: account.status || 'unknown',
  }));
}

/** Backward-compatible default account helper. */
export async function getDerivAccountInfo(accessToken: string): Promise<DerivAccountInfo> {
  const accounts = await getDerivAccountsInfo(accessToken);
  return accounts.find((account) => account.status === 'active') || accounts[0];
}

/**
 * Resolve the verified Deriv account email from the OAuth token.
 * The Options accounts REST response intentionally does not include
 * the profile email, so use Deriv's authenticated authorize response.
 */
export async function getDerivUserEmail(accessToken: string): Promise<string | null> {
  if (!accessToken) return null;
  const appId = (process.env.DERIV_APP_ID || process.env.NEXT_PUBLIC_DERIV_APP_ID || '').trim();
  if (!appId) return null;

  return new Promise((resolve) => {
    let settled = false;
    let socket: WebSocket | null = null;
    const finish = (email: string | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      try { socket?.close(); } catch {}
      resolve(email && /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email) ? email.trim().toLowerCase() : null);
    };
    const timeout = setTimeout(() => finish(null), 10000);

    try {
      socket = new WebSocket(`wss://ws.derivws.com/websockets/v3?app_id=${encodeURIComponent(appId)}`);
      socket.addEventListener('open', () => {
        socket?.send(JSON.stringify({ authorize: accessToken, req_id: 801 }));
      }, { once: true });
      socket.addEventListener('message', (event) => {
        try {
          const response = JSON.parse(String(event.data));
          if (response.req_id !== 801) return;
          if (response.error) return finish(null);
          finish(typeof response.authorize?.email === 'string' ? response.authorize.email : null);
        } catch {
          finish(null);
        }
      });
      socket.addEventListener('error', () => finish(null), { once: true });
    } catch {
      finish(null);
    }
  });
}
