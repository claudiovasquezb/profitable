/**
 * Massive MCP Client - Polygon.io market data via Massive.com MCP
 * Handles OAuth authentication, token refresh, and API calls
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { homedir } from 'os';

// ============================================
// Types
// ============================================

export interface MCPConfig {
  baseUrl: string;
  clientId: string;
  tokenPath?: string;
}

export interface OHLCVBar {
  timestamp: Date;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  raw_json?: Record<string, unknown>;
}

export interface AggregatesResponse {
  results: Array<{
    t: number;    // timestamp (ms)
    o: number;    // open
    h: number;    // high
    l: number;    // low
    c: number;    // close
    v: number;    // volume
  }>;
  status: string;
  request_id: string;
}

export interface MCPClient {
  getAggregates(symbol: string, timeframe: string, from: Date, to: Date): Promise<OHLCVBar[]>;
  isAuthenticated(): boolean;
  authenticate(): Promise<void>;
}

// ============================================
// Token Storage
// ============================================

interface TokenData {
  access_token: string;
  refresh_token: string;
  expires_at: number; // Unix timestamp (ms)
  scope: string;
}

function getDefaultTokenPath(): string {
  return join(homedir(), '.profitable', 'mcp-tokens.json');
}

export function loadTokens(tokenPath: string): TokenData | null {
  try {
    if (!existsSync(tokenPath)) return null;
    const data = JSON.parse(readFileSync(tokenPath, 'utf-8'));
    return data;
  } catch {
    return null;
  }
}

export function saveTokens(tokenPath: string, tokens: TokenData): void {
  try {
    const dir = dirname(tokenPath);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    writeFileSync(tokenPath, JSON.stringify(tokens, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to save MCP tokens:', err);
  }
}

// ============================================
// Timeframe Mapping (Polygon.io format)
// ============================================

function mapTimeframeToPolygon(timeframe: string): { multiplier: number; timespan: string } {
  const map: Record<string, { multiplier: number; timespan: string }> = {
    '1s': { multiplier: 1, timespan: 'second' },
    '5s': { multiplier: 5, timespan: 'second' },
    '15s': { multiplier: 15, timespan: 'second' },
    '30s': { multiplier: 30, timespan: 'second' },
    '1m': { multiplier: 1, timespan: 'minute' },
    '5m': { multiplier: 5, timespan: 'minute' },
    '15m': { multiplier: 15, timespan: 'minute' },
    '30m': { multiplier: 30, timespan: 'minute' },
    '1h': { multiplier: 1, timespan: 'hour' },
    '4h': { multiplier: 4, timespan: 'hour' },
    '1d': { multiplier: 1, timespan: 'day' },
  };
  return map[timeframe] || { multiplier: 1, timespan: 'minute' };
}

function formatSymbolForPolygon(symbol: string): string {
  // CME futures format for Polygon.io (continuous front-month contracts)
  const futuresMap: Record<string, string> = {
    'MYM': 'CME:MYM1!',
    'MNQ': 'CME:MNQ1!',
    'ES': 'CME:ES1!',
    'NQ': 'CME:NQ1!',
    'RTY': 'CME:RTY1!',
  };
  return futuresMap[symbol] || symbol;
}

// ============================================
// MCP Client Implementation
// ============================================

export function createMCPClient(config?: Partial<MCPConfig>): MCPClient {
  const baseUrl = config?.baseUrl || 'https://mcp.massive.com';
  const clientId = config?.clientId || 'profitable-backtesting';
  const tokenPath = config?.tokenPath || getDefaultTokenPath();

  let tokens: TokenData | null = loadTokens(tokenPath);

  // ---------------------------------------------------------------------------
  // Auth helpers
  // ---------------------------------------------------------------------------

  function isTokenValid(): boolean {
    if (!tokens) return false;
    // Consider token expired 60 seconds before actual expiry for safety
    return Date.now() < tokens.expires_at - 60000;
  }

  async function refreshAccessToken(): Promise<void> {
    if (!tokens?.refresh_token) {
      throw new Error('No refresh token available, need full authentication');
    }

    const response = await fetch(`${baseUrl}/oauth/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: tokens.refresh_token,
        client_id: clientId,
      }),
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`Token refresh failed: ${response.status} ${err}`);
    }

    const data = await response.json() as { access_token: string; refresh_token?: string; expires_in?: number; scope?: string };
    tokens = {
      access_token: data.access_token,
      refresh_token: data.refresh_token || tokens.refresh_token,
      expires_at: Date.now() + (data.expires_in || 3600) * 1000,
      scope: data.scope || tokens.scope,
    };
    saveTokens(tokenPath, tokens);
  }

  async function ensureValidToken(): Promise<string> {
    if (!tokens) {
      throw new Error('Not authenticated. Run authentication flow first.');
    }
    if (!isTokenValid()) {
      await refreshAccessToken();
    }
    return tokens!.access_token;
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  const client: MCPClient = {
    async getAggregates(symbol: string, timeframe: string, from: Date, to: Date): Promise<OHLCVBar[]> {
      const accessToken = await ensureValidToken();
      const { multiplier, timespan } = mapTimeframeToPolygon(timeframe);

      // Build date strings for Polygon.io (YYYY-MM-DD)
      const fromStr = from.toISOString().split('T')[0];
      const toStr = to.toISOString().split('T')[0];

      // Format symbol for Polygon.io
      const polygonSymbol = formatSymbolForPolygon(symbol);

      const url = `${baseUrl}/v2/aggs/ticker/${encodeURIComponent(polygonSymbol)}/range/${multiplier}/${timespan}/${fromStr}/${toStr}`;

      const response = await fetch(url, {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Accept': 'application/json',
        },
      });

      // Handle rate limiting
      if (response.status === 429) {
        const retryAfter = response.headers.get('Retry-After');
        const waitMs = retryAfter ? parseInt(retryAfter, 10) * 1000 : 1000;
        await new Promise(r => setTimeout(r, waitMs));
        // Retry once
        return client.getAggregates(symbol, timeframe, from, to);
      }

      if (response.status === 401) {
        // Token might be invalid, force refresh and retry once
        tokens = null;
        saveTokens(tokenPath, { access_token: '', refresh_token: '', expires_at: 0, scope: '' });
        throw new Error('Authentication expired, please re-authenticate');
      }

      if (!response.ok) {
        const err = await response.text();
        throw new Error(`MCP request failed: ${response.status} ${err}`);
      }

      const data = await response.json() as AggregatesResponse;

      if (data.status !== 'OK' || !data.results) {
        return [];
      }

      // Convert to our format
      return data.results.map(r => ({
        timestamp: new Date(r.t),
        open: r.o,
        high: r.h,
        low: r.l,
        close: r.c,
        volume: r.v,
        raw_json: { t: r.t, o: r.o, h: r.h, l: r.l, c: r.c, v: r.v },
      }));
    },

    isAuthenticated(): boolean {
      return tokens !== null && isTokenValid();
    },

    async authenticate(): Promise<void> {
      // This would typically open a browser for OAuth flow
      // For now, we expect tokens to be pre-configured
      console.log(`Please authenticate at: ${baseUrl}/oauth/authorize?client_id=${clientId}&response_type=code&redirect_uri=http://localhost:3001/callback&scope=openid offline_access account`);
      throw new Error('OAuth flow not implemented. Please configure tokens manually or use opencode mcp auth massive');
    },
  };

  return client;
}

export { getDefaultTokenPath };
export type { TokenData };