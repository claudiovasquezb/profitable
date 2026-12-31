/**
 * Side Panel - Tabbed panel for Orders, Trades, Metrics, and Account
 */

import React, { useState, useEffect } from 'react';
import { format } from 'date-fns';
import { 
  ChevronLeftIcon, 
  ChevronRightIcon,
  TrendingUpIcon, 
  TrendingDownIcon,
  MinusIcon,
  Loader2Icon,
  XIcon,
  ExternalLinkIcon,
} from 'lucide-react';

// ============================================
// Types
// ============================================

type TabType = 'orders' | 'trades' | 'metrics' | 'account';

interface Trade {
  id: string;
  session_id: string;
  entry_time: string;
  exit_time: string | null;
  entry_price: number;
  exit_price: number | null;
  quantity: number;
  side: 'long' | 'short';
  pnl: number | null;
  order_type: 'market' | 'limit' | 'stop';
  exit_reason: 'TP' | 'SL' | 'MANUAL' | 'SESSION_END' | null;
  created_at: string;
}

interface Order {
  id: string;
  session_id: string;
  trade_id: string | null;
  side: 'buy' | 'sell';
  order_type: 'market' | 'limit' | 'stop';
  quantity: number;
  price: number | null;
  stop_price: number | null;
  take_profit: number | null;
  stop_loss: number | null;
  status: 'pending' | 'filled' | 'cancelled' | 'rejected' | 'expired';
  filled_price: number | null;
  filled_quantity: number | null;
  filled_at: string | null;
  rejection_reason: string | null;
  created_at: string;
}

interface Metrics {
  session_id: string;
  total_trades: number;
  winning_trades: number;
  losing_trades: number;
  breakeven_trades: number;
  win_rate: number;
  gross_profit: number;
  gross_loss: number;
  net_pnl: number;
  profit_factor: number;
  avg_win: number;
  avg_loss: number;
  largest_win: number;
  largest_loss: number;
  max_consecutive_wins: number;
  max_consecutive_losses: number;
  max_drawdown: number;
  max_drawdown_pct: number;
  avg_trade_duration_minutes: number;
  total_commission: number;
  expectancy: number;
  sharpe_ratio: number;
}

interface SessionData {
  id: string;
  symbol: string;
  timeframe: string;
  start_date: string;
  end_date: string;
  initial_capital: number;
  created_at: string;
  updated_at: string;
  trades: Trade[];
  current_position: {
    id: string;
    entry_time: string;
    entry_price: number;
    quantity: number;
    side: 'long' | 'short';
    unrealized_pnl: number;
  } | null;
}

interface SidePanelProps {
  session: SessionData;
}

// ============================================
// SidePanel Component
// ============================================

export function SidePanel({ session }: SidePanelProps) {
  const [activeTab, setActiveTab] = useState<TabType>('orders');
  const [orders, setOrders] = useState<Order[]>([]);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [isLoading, setIsLoading] = useState({ orders: true, metrics: true });
  
  // Crosshair sync state
  const [crosshairData, setCrosshairData] = useState<{
    time: number;
    open?: number;
    high?: number;
    low?: number;
    close?: number;
    volume?: number;
  } | null>(null);

  const closedTrades = session.trades.filter(t => t.exit_time && t.pnl !== null);
  const totalRealizedPnL = closedTrades.reduce((sum, t) => sum + (t.pnl || 0), 0);
  const unrealizedPnL = session.current_position?.unrealized_pnl || 0;
  const totalPnL = totalRealizedPnL + unrealizedPnL;
  const equity = session.initial_capital + totalPnL;

  // Fetch orders
  useEffect(() => {
    const fetchOrders = async () => {
      setIsLoading(prev => ({ ...prev, orders: true }));
      try {
        const response = await fetch(`/api/sessions/${session.id}/orders`);
        if (response.ok) {
          const data = await response.json();
          setOrders(data);
        }
      } catch (err) {
        console.error('Failed to fetch orders:', err);
      } finally {
        setIsLoading(prev => ({ ...prev, orders: false }));
      }
    };
    fetchOrders();
  }, [session.id]);

  // Fetch metrics
  useEffect(() => {
    const fetchMetrics = async () => {
      setIsLoading(prev => ({ ...prev, metrics: true }));
      try {
        const response = await fetch(`/api/sessions/${session.id}/metrics`);
        if (response.ok) {
          const data = await response.json();
          setMetrics(data);
        }
      } catch (err) {
        console.error('Failed to fetch metrics:', err);
      } finally {
        setIsLoading(prev => ({ ...prev, metrics: false }));
      }
    };
    fetchMetrics();
  }, [session.id]);

  // Crosshair sync listener
  useEffect(() => {
    const handleCrosshair = (event: CustomEvent) => {
      const data = event.detail;
      if (data.time) {
        setCrosshairData({
          time: data.time,
          open: data.open,
          high: data.high,
          low: data.low,
          close: data.close,
          volume: data.volume,
        });
      }
    };

    window.addEventListener('chart-crosshair', handleCrosshair as EventListener);
    return () => window.removeEventListener('chart-crosshair', handleCrosshair as EventListener);
  }, []);

  const cancelOrder = async (orderId: string) => {
    try {
      const response = await fetch(`/api/sessions/${session.id}/orders/${orderId}`, {
        method: 'DELETE',
      });
      if (response.ok) {
        setOrders(prev => prev.map(o => o.id === orderId ? { ...o, status: 'cancelled' } : o));
      }
    } catch (err) {
      console.error('Failed to cancel order:', err);
    }
  };

  const formatCurrency = (value: number) => 
    new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 }).format(value);

  const formatPnL = (value: number) => 
    new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, signDisplay: 'always' }).format(value);

  const pnlColor = (value: number) => value > 0 ? 'text-green-400' : value < 0 ? 'text-red-400' : 'text-gray-400';

  // Tabs configuration
  const tabs: { id: TabType; label: string; icon: React.ReactNode }[] = [
    { id: 'orders', label: 'Orders', icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg> },
    { id: 'trades', label: 'Trades', icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" /></svg> },
    { id: 'metrics', label: 'Metrics', icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg> },
    { id: 'account', label: 'Account', icon: <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg> },
  ];

  return (
    <div className="flex flex-col h-full bg-gray-800 rounded-lg border border-gray-700 overflow-hidden">
      {/* Tab Bar */}
      <div className="flex border-b border-gray-700 bg-gray-900/50">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex-1 flex items-center justify-center gap-2 px-3 py-2.5 text-sm font-medium transition-colors ${
              activeTab === tab.id
                ? 'text-blue-400 border-b-2 border-blue-400 bg-gray-800'
                : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800/50'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Orders Tab */}
        {activeTab === 'orders' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-medium text-white">Orders</h4>
              <span className="px-2 py-0.5 text-xs bg-gray-700 rounded text-gray-400">
                {orders.length} orders
              </span>
            </div>

            {isLoading.orders ? (
              <div className="flex items-center justify-center py-8">
                <Loader2Icon size={24} className="animate-spin text-blue-500" />
              </div>
            ) : orders.length === 0 ? (
              <div className="text-center py-8 text-gray-500">
                <p>No orders yet</p>
                <p className="text-xs text-gray-600 mt-1">Place an order from the Order Entry panel</p>
              </div>
            ) : (
              <div className="space-y-2 max-h-[400px] overflow-y-auto">
                {orders.map((order) => (
                  <div key={order.id} className="bg-gray-900 rounded-lg border border-gray-700 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className={`font-medium px-2 py-0.5 text-xs rounded ${
                        order.side === 'buy' ? 'bg-green-900/30 text-green-400' : 'bg-red-900/30 text-red-400'
                      }`}>
                        {order.side.toUpperCase()}
                      </span>
                      <span className="px-2 py-0.5 text-xs bg-gray-700 rounded text-gray-300">
                        {order.order_type.toUpperCase()}
                      </span>
                      <span className={`px-2 py-0.5 text-xs rounded ${
                        order.status === 'pending' ? 'bg-yellow-900/30 text-yellow-400' :
                        order.status === 'filled' ? 'bg-green-900/30 text-green-400' :
                        order.status === 'cancelled' ? 'bg-gray-700 text-gray-400' :
                        'bg-red-900/30 text-red-400'
                      }`}>
                        {order.status.toUpperCase()}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs text-gray-400">
                      <div><span className="text-gray-500">Qty:</span> <span className="font-mono ml-1">{order.quantity}</span></div>
                      <div><span className="text-gray-500">Type:</span> <span className="font-mono ml-1 capitalize">{order.order_type}</span></div>
                      {order.price && (
                        <div><span className="text-gray-500">Price:</span> <span className="font-mono ml-1">{order.price.toLocaleString()}</span></div>
                      )}
                      {order.stop_price && (
                        <div><span className="text-gray-500">Stop:</span> <span className="font-mono ml-1">{order.stop_price.toLocaleString()}</span></div>
                      )}
                      {order.filled_price && (
                        <div className="col-span-2"><span className="text-gray-500">Filled:</span> <span className="font-mono ml-1">{order.filled_price.toLocaleString()}</span></div>
                      )}
                      <div className="col-span-2"><span className="text-gray-500">Created:</span> <span className="font-mono ml-1">{format(new Date(order.created_at), 'HH:mm:ss')}</span></div>
                    </div>

                    {order.take_profit && (
                      <div className="flex items-center gap-4 text-xs">
                        <span className="text-green-400">TP: {order.take_profit.toLocaleString()}</span>
                        {order.stop_loss && <span className="text-red-400">SL: {order.stop_loss.toLocaleString()}</span>}
                      </div>
                    )}

                    {order.status === 'pending' && (
                      <button
                        onClick={() => cancelOrder(order.id)}
                        aria-label="Cancel Order"
                        className="w-full py-1.5 text-xs text-red-400 hover:text-red-300 bg-red-900/20 rounded transition-colors"
                      >
                        Cancel Order
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Trades Tab */}
        {activeTab === 'trades' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-medium text-white">Trade History</h4>
              <span className="px-2 py-0.5 text-xs bg-gray-700 rounded text-gray-400">
                {closedTrades.length} closed
              </span>
            </div>

            {session.trades.length === 0 ? (
              <div className="text-center py-8 text-gray-500">
                <p>No trades yet</p>
              </div>
            ) : (
              <div className="space-y-2 max-h-[500px] overflow-y-auto">
                {[...session.trades].sort((a, b) => new Date(b.entry_time).getTime() - new Date(a.entry_time).getTime()).map((trade) => (
                  <div key={trade.id} className="bg-gray-900 rounded-lg border border-gray-700 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className={`font-medium px-2 py-0.5 text-xs rounded ${
                        trade.side === 'long' ? 'bg-green-900/30 text-green-400' : 'bg-red-900/30 text-red-400'
                      }`}>
                        {trade.side.toUpperCase()}
                      </span>
                      {trade.exit_time && trade.pnl !== null && (
                        <span className={`font-mono font-semibold ${trade.pnl >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                          {trade.pnl >= 0 ? '+' : ''}{trade.pnl.toLocaleString()}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs text-gray-400">
                      <div><span className="text-gray-500">Entry:</span> <span className="font-mono ml-1">{trade.entry_price.toLocaleString()}</span></div>
                      <div><span className="text-gray-500">Exit:</span> <span className="font-mono ml-1">{trade.exit_price ? trade.exit_price.toLocaleString() : '-'}</span></div>
                      <div><span className="text-gray-500">Qty:</span> <span className="font-mono ml-1">{trade.quantity}</span></div>
                      <div><span className="text-gray-500">Type:</span> <span className="font-mono ml-1 capitalize">{trade.order_type}</span></div>
                      <div className="col-span-2"><span className="text-gray-500">Entry Time:</span> <span className="font-mono ml-1">{format(new Date(trade.entry_time), 'MMM d, HH:mm:ss')}</span></div>
                      {trade.exit_time && (
                        <div className="col-span-2"><span className="text-gray-500">Exit Time:</span> <span className="font-mono ml-1">{format(new Date(trade.exit_time), 'MMM d, HH:mm:ss')}</span></div>
                      )}
                      {trade.exit_reason && (
                        <div className="col-span-2"><span className="text-gray-500">Exit:</span> <span className={`font-mono ml-1 px-1.5 py-0.5 rounded text-xs ${trade.exit_reason === 'TP' ? 'bg-green-900/30 text-green-400' : trade.exit_reason === 'SL' ? 'bg-red-900/30 text-red-400' : 'bg-gray-700 text-gray-300'}`}>{trade.exit_reason}</span></div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Metrics Tab */}
        {activeTab === 'metrics' && (
          <div className="space-y-4">
            <h4 className="font-medium text-white">Performance Metrics</h4>

            {isLoading.metrics ? (
              <div className="flex items-center justify-center py-8">
                <Loader2Icon size={24} className="animate-spin text-blue-500" />
              </div>
            ) : !metrics ? (
              <div className="text-center py-8 text-gray-500">
                <p>No metrics available</p>
                <p className="text-xs text-gray-600 mt-1">Complete trades to see metrics</p>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Key Metrics Grid */}
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { label: 'Net P&L', value: formatPnL(metrics.net_pnl), color: pnlColor(metrics.net_pnl) },
                    { label: 'Total Trades', value: metrics.total_trades.toString(), color: 'text-white' },
                    { label: 'Win Rate', value: `${(metrics.win_rate * 100).toFixed(1)}%`, color: metrics.win_rate > 0.5 ? 'text-green-400' : 'text-red-400' },
                    { label: 'Profit Factor', value: metrics.profit_factor >= 999999 ? '∞' : metrics.profit_factor.toFixed(2), color: metrics.profit_factor > 1 ? 'text-green-400' : 'text-red-400' },
                    { label: 'Avg Win', value: formatCurrency(metrics.avg_win), color: 'text-green-400' },
                    { label: 'Avg Loss', value: formatCurrency(metrics.avg_loss), color: 'text-red-400' },
                    { label: 'Largest Win', value: formatCurrency(metrics.largest_win), color: 'text-green-400' },
                    { label: 'Largest Loss', value: formatCurrency(metrics.largest_loss), color: 'text-red-400' },
                    { label: 'Max Drawdown', value: `${formatCurrency(metrics.max_drawdown)} (${metrics.max_drawdown_pct.toFixed(1)}%)`, color: 'text-red-400' },
                    { label: 'Expectancy', value: formatCurrency(metrics.expectancy), color: pnlColor(metrics.expectancy) },
                    { label: 'Sharpe Ratio', value: metrics.sharpe_ratio.toFixed(2), color: metrics.sharpe_ratio > 1 ? 'text-green-400' : 'text-yellow-400' },
                    { label: 'Avg Duration', value: `${metrics.avg_trade_duration_minutes.toFixed(1)} min`, color: 'text-white' },
                  ].map((item, i) => (
                    <div key={i} className="bg-gray-900 rounded-lg border border-gray-700 p-3">
                      <div className="text-xs text-gray-500">{item.label}</div>
                      <div className={`font-mono font-semibold ${item.color}`}>{item.value}</div>
                    </div>
                  ))}
                </div>

                {/* Additional Stats */}
                <div className="bg-gray-900 rounded-lg border border-gray-700 p-3">
                  <div className="text-xs font-medium text-gray-400 mb-2">Additional Statistics</div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div><span className="text-gray-500">Winning Trades:</span> <span className="font-mono text-green-400 ml-1">{metrics.winning_trades}</span></div>
                    <div><span className="text-gray-500">Losing Trades:</span> <span className="font-mono text-red-400 ml-1">{metrics.losing_trades}</span></div>
                    <div><span className="text-gray-500">Breakeven:</span> <span className="font-mono text-gray-400 ml-1">{metrics.breakeven_trades}</span></div>
                    <div><span className="text-gray-500">Max Consec. Wins:</span> <span className="font-mono text-green-400 ml-1">{metrics.max_consecutive_wins}</span></div>
                    <div><span className="text-gray-500">Max Consec. Losses:</span> <span className="font-mono text-red-400 ml-1">{metrics.max_consecutive_losses}</span></div>
                    <div><span className="text-gray-500">Total Commission:</span> <span className="font-mono ml-1">{formatCurrency(metrics.total_commission)}</span></div>
                    <div className="col-span-2"><span className="text-gray-500">Gross Profit:</span> <span className="font-mono text-green-400 ml-1">{formatCurrency(metrics.gross_profit)}</span></div>
                    <div className="col-span-2"><span className="text-gray-500">Gross Loss:</span> <span className="font-mono text-red-400 ml-1">{formatCurrency(metrics.gross_loss)}</span></div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Account Tab */}
        {activeTab === 'account' && (
          <div className="space-y-4">
            <h4 className="font-medium text-white">Account Summary</h4>

            <div className="bg-gray-900 rounded-lg border border-gray-700 p-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-gray-800 rounded p-3">
                  <div className="text-xs text-gray-500">Initial Capital</div>
                  <div className="font-mono text-white text-lg">{new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0 }).format(session.initial_capital)}</div>
                </div>
                <div className="bg-gray-800 rounded p-3">
                  <div className="text-xs text-gray-500">Current Equity</div>
                  <div className={`font-mono text-lg ${pnlColor(totalPnL)}`}>{formatCurrency(equity)}</div>
                </div>
                <div className="bg-gray-800 rounded p-3">
                  <div className="text-xs text-gray-500">Realized P&L</div>
                  <div className={`font-mono text-lg ${pnlColor(totalRealizedPnL)}`}>{formatPnL(totalRealizedPnL)}</div>
                </div>
                <div className="bg-gray-800 rounded p-3">
                  <div className="text-xs text-gray-500">Unrealized P&L</div>
                  <div className={`font-mono text-lg ${pnlColor(unrealizedPnL)}`}>{formatPnL(unrealizedPnL)}</div>
                </div>
                <div className="bg-gray-800 rounded p-3 col-span-2">
                  <div className="text-xs text-gray-500">Total P&L</div>
                  <div className={`font-mono text-xl ${pnlColor(totalPnL)}`}>{formatPnL(totalPnL)}</div>
                </div>
                <div className="bg-gray-800 rounded p-3 col-span-2">
                  <div className="text-xs text-gray-500">Return</div>
                  <div className={`font-mono text-xl ${pnlColor(totalPnL / session.initial_capital * 100)}`}>
                    {(totalPnL / session.initial_capital * 100).toFixed(2)}%
                  </div>
                </div>
              </div>

              {session.current_position && (
                <div className="pt-4 border-t border-gray-700">
                  <div className="text-xs font-medium text-gray-400 mb-2">Open Position</div>
                  <div className="bg-gray-800 rounded p-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className={`font-medium ${session.current_position.side === 'long' ? 'text-green-400' : 'text-red-400'}`}>
                        {session.current_position.side === 'long' ? '▲ LONG' : '▼ SHORT'}
                      </span>
                      <span className="font-mono">{session.current_position.quantity} contracts</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs text-gray-400">
                      <div><span className="text-gray-500">Entry:</span> <span className="font-mono">{session.current_position.entry_price.toLocaleString()}</span></div>
                      <div><span className="text-gray-500">Current:</span> <span className="font-mono">-</span></div>
                      <div><span className="text-gray-500">Unrealized P&L:</span> <span className={`font-mono ${pnlColor(unrealizedPnL)}`}>{formatPnL(unrealizedPnL)}</span></div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
        
        {/* Crosshair Info Panel */}
        {crosshairData && (
          <div className="mt-4 pt-4 border-t border-gray-700 animate-fade-in">
            <div className="text-xs font-medium text-gray-400 mb-2">Crosshair Data</div>
            <div className="space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-gray-500">Time:</span>
                <span className="font-mono text-white">
                  {new Date(crosshairData.time * 1000).toLocaleString()}
                </span>
              </div>
              {crosshairData.open !== undefined && (
                <div className="flex justify-between">
                  <span className="text-gray-500">Open:</span>
                  <span className="font-mono text-white">{crosshairData.open!.toLocaleString()}</span>
                </div>
              )}
              {crosshairData.high !== undefined && (
                <div className="flex justify-between">
                  <span className="text-gray-500">High:</span>
                  <span className="font-mono text-green-400">{crosshairData.high!.toLocaleString()}</span>
                </div>
              )}
              {crosshairData.low !== undefined && (
                <div className="flex justify-between">
                  <span className="text-gray-500">Low:</span>
                  <span className="font-mono text-red-400">{crosshairData.low!.toLocaleString()}</span>
                </div>
              )}
              {crosshairData.close !== undefined && (
                <div className="flex justify-between">
                  <span className="text-gray-500">Close:</span>
                  <span className="font-mono text-white">{crosshairData.close!.toLocaleString()}</span>
                </div>
              )}
              {crosshairData.volume !== undefined && (
                <div className="flex justify-between">
                  <span className="text-gray-500">Volume:</span>
                  <span className="font-mono text-gray-400">{crosshairData.volume!.toLocaleString()}</span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}