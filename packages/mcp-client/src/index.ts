// MCP Client package - placeholder
export interface MCPClient {
  getAggregates(symbol: string, timeframe: string, from: string, to: string): Promise<unknown[]>;
}

export function createMCPClient(): MCPClient {
  return {
    async getAggregates() {
      throw new Error('Not implemented');
    },
  };
}