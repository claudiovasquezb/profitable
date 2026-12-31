/**
 * Contract specifications for CME futures
 * Source: CME Group product specifications
 * NOTE: Verify multiplier values before implementing P&L calculations
 */

export type SupportedSymbol = 'MYM' | 'MNQ' | 'ES' | 'NQ' | 'RTY';

export type Timeframe = '1s' | '5s' | '15s' | '30s' | '1m' | '5m' | '15m' | '30m' | '1h' | '4h' | '1d';

export interface ContractSpec {
  symbol: SupportedSymbol;
  name: string;
  exchange: 'CME' | 'CBOT' | 'NYMEX' | 'COMEX';
  /** Multiplier: dollar value per 1 point (index point) */
  multiplier: number;
  /** Tick size: minimum price increment */
  tickSize: number;
  /** Tick value: dollar value per tick */
  tickValue: number;
  /** Trading hours (CT timezone) */
  tradingHours: {
    open: string;  // HH:mm
    close: string; // HH:mm
    timezone: 'America/Chicago';
  };
  /** Month codes for futures contracts */
  monthCodes: Record<string, string>;
  /** Minimum quantity */
  minQuantity: number;
  /** Maximum quantity per order (for risk limits) */
  maxQuantity: number;
}

/**
 * Contract specifications
 * PENDING VERIFICATION: Multiplier values mix "per tick" and "per point"
 * Do not implement P&L calculation until confirmed
 */
export const CONTRACT_SPECS: Record<SupportedSymbol, ContractSpec> = {
  MYM: {
    symbol: 'MYM',
    name: 'Micro E-mini Dow Jones Industrial Average',
    exchange: 'CME',
    multiplier: 0.50,     // $0.50 per index point (VERIFY: is this per tick or per point?)
    tickSize: 1.0,        // 1 index point
    tickValue: 0.50,      // $0.50 per tick
    tradingHours: {
      open: '17:00',
      close: '16:00',
      timezone: 'America/Chicago',
    },
    monthCodes: {
      'F': 'Jan', 'G': 'Feb', 'H': 'Mar', 'J': 'Apr',
      'K': 'May', 'M': 'Jun', 'N': 'Jul', 'Q': 'Aug',
      'U': 'Sep', 'V': 'Oct', 'X': 'Nov', 'Z': 'Dec'
    },
    minQuantity: 1,
    maxQuantity: 100,
  },
  MNQ: {
    symbol: 'MNQ',
    name: 'Micro E-mini Nasdaq-100',
    exchange: 'CME',
    multiplier: 2.00,     // $2.00 per index point (VERIFY)
    tickSize: 0.25,       // 0.25 index points
    tickValue: 0.50,      // $0.50 per tick (0.25 * 2.00)
    tradingHours: {
      open: '17:00',
      close: '16:00',
      timezone: 'America/Chicago',
    },
    monthCodes: {
      'F': 'Jan', 'G': 'Feb', 'H': 'Mar', 'J': 'Apr',
      'K': 'May', 'M': 'Jun', 'N': 'Jul', 'Q': 'Aug',
      'U': 'Sep', 'V': 'Oct', 'X': 'Nov', 'Z': 'Dec'
    },
    minQuantity: 1,
    maxQuantity: 100,
  },
  ES: {
    symbol: 'ES',
    name: 'E-mini S&P 500',
    exchange: 'CME',
    multiplier: 50.00,    // $50.00 per index point (VERIFY)
    tickSize: 0.25,       // 0.25 index points
    tickValue: 12.50,     // $12.50 per tick (0.25 * 50.00)
    tradingHours: {
      open: '17:00',
      close: '16:00',
      timezone: 'America/Chicago',
    },
    monthCodes: {
      'F': 'Jan', 'G': 'Feb', 'H': 'Mar', 'J': 'Apr',
      'K': 'May', 'M': 'Jun', 'N': 'Jul', 'Q': 'Aug',
      'U': 'Sep', 'V': 'Oct', 'X': 'Nov', 'Z': 'Dec'
    },
    minQuantity: 1,
    maxQuantity: 50,
  },
  NQ: {
    symbol: 'NQ',
    name: 'E-mini Nasdaq-100',
    exchange: 'CME',
    multiplier: 20.00,    // $20.00 per index point (VERIFY)
    tickSize: 0.25,       // 0.25 index points
    tickValue: 5.00,      // $5.00 per tick (0.25 * 20.00)
    tradingHours: {
      open: '17:00',
      close: '16:00',
      timezone: 'America/Chicago',
    },
    monthCodes: {
      'F': 'Jan', 'G': 'Feb', 'H': 'Mar', 'J': 'Apr',
      'K': 'May', 'M': 'Jun', 'N': 'Jul', 'Q': 'Aug',
      'U': 'Sep', 'V': 'Oct', 'X': 'Nov', 'Z': 'Dec'
    },
    minQuantity: 1,
    maxQuantity: 50,
  },
  RTY: {
    symbol: 'RTY',
    name: 'E-mini Russell 2000',
    exchange: 'CME',
    multiplier: 50.00,    // $50.00 per index point (VERIFY)
    tickSize: 0.10,       // 0.10 index points
    tickValue: 5.00,      // $5.00 per tick (0.10 * 50.00)
    tradingHours: {
      open: '17:00',
      close: '16:00',
      timezone: 'America/Chicago',
    },
    monthCodes: {
      'F': 'Jan', 'G': 'Feb', 'H': 'Mar', 'J': 'Apr',
      'K': 'May', 'M': 'Jun', 'N': 'Jul', 'Q': 'Aug',
      'U': 'Sep', 'V': 'Oct', 'X': 'Nov', 'Z': 'Dec'
    },
    minQuantity: 1,
    maxQuantity: 50,
  },
} as const;

/**
 * Get contract spec by symbol
 */
export function getContractSpec(symbol: SupportedSymbol): ContractSpec {
  const spec = CONTRACT_SPECS[symbol];
  if (!spec) {
    throw new Error(`Unknown symbol: ${symbol}`);
  }
  return spec;
}

/**
 * Get all supported symbols
 */
export function getSupportedSymbols(): SupportedSymbol[] {
  return Object.keys(CONTRACT_SPECS) as SupportedSymbol[];
}

/**
 * Calculate tick value from multiplier and tick size
 */
export function calculateTickValue(multiplier: number, tickSize: number): number {
  return multiplier * tickSize;
}

/**
 * Calculate P&L for a position (to be verified)
 * P&L = (exitPrice - entryPrice) * quantity * multiplier
 * For shorts: P&L = (entryPrice - exitPrice) * quantity * multiplier
 */
export function calculatePnL(
  entryPrice: number,
  exitPrice: number,
  quantity: number,
  multiplier: number,
  side: 'long' | 'short'
): number {
  const priceDiff = side === 'long'
    ? exitPrice - entryPrice
    : entryPrice - exitPrice;
  return priceDiff * quantity * multiplier;
}