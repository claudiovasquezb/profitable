/**
 * Order Entry Panel - Buy/Sell buttons, order type, price, quantity
 */

import React, { useState, useEffect } from 'react';
import { useSessionStore } from '../stores/useSessionStore';
import { Loader2Icon, AlertCircleIcon, CheckCircleIcon } from 'lucide-react';

// ============================================
// Types
// ============================================

type OrderType = 'market' | 'limit' | 'stop';
type Side = 'buy' | 'sell';

interface OrderEntryPanelProps {
  session: {
    id: string;
    symbol: string;
    timeframe: string;
    current_position: {
      id: string;
      entry_price: number;
      quantity: number;
      side: 'long' | 'short';
      unrealized_pnl: number;
    } | null;
  };
}

// ============================================
// OrderEntryPanel Component
// ============================================

export function OrderEntryPanel({ session }: OrderEntryPanelProps) {
  const [side, setSide] = useState<Side>('buy');
  const [orderType, setOrderType] = useState<OrderType>('market');
  const [price, setPrice] = useState('');
  const [stopPrice, setStopPrice] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [takeProfit, setTakeProfit] = useState('');
  const [stopLoss, setStopLoss] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const { currentSession } = useSessionStore();
  const currentPrice = currentSession?.current_position?.unrealized_pnl !== undefined 
    ? currentSession.current_position?.entry_price 
    : null;

  // Auto-clear message after 5 seconds
  useEffect(() => {
    if (message) {
      const timer = setTimeout(() => setMessage(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [message]);

  // Validate price inputs based on order type
  const needsPrice = orderType === 'limit' || orderType === 'stop';
  const needsStopPrice = orderType === 'stop';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);

    // Validation
    if (!quantity || parseInt(quantity) <= 0) {
      setMessage({ type: 'error', text: 'Quantity must be > 0' });
      return;
    }

    if (needsPrice && (!price || parseFloat(price) <= 0)) {
      setMessage({ type: 'error', text: `${orderType} orders require a price` });
      return;
    }

    if (needsStopPrice && (!stopPrice || parseFloat(stopPrice) <= 0)) {
      setMessage({ type: 'error', text: 'Stop orders require a stop price' });
      return;
    }

    if (orderType === 'market' && price) {
      setMessage({ type: 'error', text: 'Market orders cannot have a limit price' });
      return;
    }

    // Validate TP/SL
    const entryPrice = parseFloat(price) || currentPrice;
    if (takeProfit && stopLoss && entryPrice) {
      const tp = parseFloat(takeProfit);
      const sl = parseFloat(stopLoss);
      if (side === 'buy') {
        if (tp <= entryPrice) { setMessage({ type: 'error', text: 'Take profit must be above entry price for buy orders' }); return; }
        if (sl >= entryPrice) { setMessage({ type: 'error', text: 'Stop loss must be below entry price for buy orders' }); return; }
      } else {
        if (tp >= entryPrice) { setMessage({ type: 'error', text: 'Take profit must be below entry price for sell orders' }); return; }
        if (sl <= entryPrice) { setMessage({ type: 'error', text: 'Stop loss must be above entry price for sell orders' }); return; }
      }
    }

    setIsSubmitting(true);

    try {
      const payload = {
        side,
        order_type: orderType,
        quantity: parseInt(quantity),
        price: needsPrice ? parseFloat(price) : undefined,
        stop_price: needsStopPrice ? parseFloat(stopPrice) : undefined,
        take_profit: takeProfit ? parseFloat(takeProfit) : undefined,
        stop_loss: stopLoss ? parseFloat(stopLoss) : undefined,
      };

      const response = await fetch(`/api/sessions/${session.id}/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.message || 'Failed to place order');
      }

      const order = await response.json();
      setMessage({ type: 'success', text: `${side.toUpperCase()} ${orderType} order placed successfully` });
      
      // Refresh session to get updated orders
      useSessionStore.getState().fetchSessionDetail(session.id);
      
      // Reset form
      setQuantity('1');
      setPrice('');
      setStopPrice('');
      setTakeProfit('');
      setStopLoss('');
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to place order' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const hasPosition = session.current_position !== null;
  const hasPendingOrder = currentSession?.trades?.some(t => !t.exit_time) || false;

  return (
    <div className="bg-gray-800 rounded-lg border border-gray-700 p-4 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-white">Order Entry</h3>
        <span className="px-2 py-0.5 text-xs rounded bg-gray-700 text-gray-300">
          {session.symbol} • {session.timeframe}
        </span>
      </div>

      {/* Buy/Sell Buttons */}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setSide('buy')}
          aria-label="Buy Market"
          className={`flex-1 py-2.5 rounded-lg font-medium transition-colors ${
            side === 'buy'
              ? 'bg-green-600 text-white'
              : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
          }`}
          disabled={hasPosition || isSubmitting}
        >
          Buy
        </button>
        <button
          type="button"
          onClick={() => setSide('sell')}
          aria-label="Sell Market"
          className={`flex-1 py-2.5 rounded-lg font-medium transition-colors ${
            side === 'sell'
              ? 'bg-red-600 text-white'
              : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
          }`}
          disabled={hasPosition || isSubmitting}
        >
          Sell
        </button>
      </div>

      {/* Order Type */}
      <div>
        <label className="block text-xs text-gray-400 mb-1">Order Type</label>
        <select
          value={orderType}
          onChange={(e) => setOrderType(e.target.value as OrderType)}
          className="w-full px-3 py-2 bg-gray-900 border border-gray-600 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          disabled={hasPosition || isSubmitting}
        >
          <option value="market">Market</option>
          <option value="limit">Limit</option>
          <option value="stop">Stop</option>
        </select>
      </div>

      {/* Price Input (Limit/Stop) */}
      {needsPrice && (
        <div>
          <label className="block text-xs text-gray-400 mb-1">
            {orderType === 'limit' ? 'Limit Price' : 'Stop Price'}
          </label>
          <input
            type="number"
            step="0.01"
            min="0.01"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder={currentPrice ? `Current: ${currentPrice}` : 'Enter price'}
            className="w-full px-3 py-2 bg-gray-900 border border-gray-600 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            disabled={hasPosition || isSubmitting}
          />
        </div>
      )}

      {/* Stop Price (Stop orders) */}
      {needsStopPrice && (
        <div>
          <label className="block text-xs text-gray-400 mb-1">Stop Trigger Price</label>
          <input
            type="number"
            step="0.01"
            min="0.01"
            value={stopPrice}
            onChange={(e) => setStopPrice(e.target.value)}
            placeholder="Enter stop trigger price"
            className="w-full px-3 py-2 bg-gray-900 border border-gray-600 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            disabled={hasPosition || isSubmitting}
          />
        </div>
      )}

      {/* Quantity */}
      <div>
        <label className="block text-xs text-gray-400 mb-1">Quantity</label>
        <input
          type="number"
          min="1"
          max="100"
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
          className="w-full px-3 py-2 bg-gray-900 border border-gray-600 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          disabled={hasPosition || isSubmitting}
        />
      </div>

      {/* TP/SL Section */}
      <div className="pt-2 border-t border-gray-700 space-y-3">
        <div className="text-xs font-medium text-gray-400">Take Profit / Stop Loss (Optional)</div>
        
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-xs text-gray-400 mb-1">Take Profit</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={takeProfit}
              onChange={(e) => setTakeProfit(e.target.value)}
              placeholder="TP price"
              className="w-full px-3 py-2 bg-gray-900 border border-gray-600 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-green-500"
              disabled={hasPosition || isSubmitting}
            />
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1">Stop Loss</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={stopLoss}
              onChange={(e) => setStopLoss(e.target.value)}
              placeholder="SL price"
              className="w-full px-3 py-2 bg-gray-900 border border-gray-600 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-red-500"
              disabled={hasPosition || isSubmitting}
            />
          </div>
        </div>
      </div>

      {/* Submit Button */}
      <div className="flex gap-2 pt-2">
        <button
          type="submit"
          onClick={handleSubmit}
          form="order-form"
          disabled={hasPosition || isSubmitting}
          className={`flex-1 py-2.5 rounded-lg font-semibold transition-colors ${
            side === 'buy'
              ? 'bg-green-600 hover:bg-green-700 text-white'
              : 'bg-red-600 hover:bg-red-700 text-white'
          } disabled:opacity-50 disabled:cursor-not-allowed`}
        >
          {isSubmitting ? (
            <>
              <Loader2Icon size={18} className="animate-spin mr-2" />
              Placing...
            </>
          ) : (
            `${side.toUpperCase()} ${orderType.charAt(0).toUpperCase() + orderType.slice(1)}`
          )}
        </button>
        
        {hasPosition && (
          <button
            type="button"
            onClick={async () => {
              try {
                setIsSubmitting(true);
                await fetch(`/api/sessions/${session.id}/position/close`, { method: 'POST' });
                setMessage({ type: 'success', text: 'Position closed manually' });
                useSessionStore.getState().fetchSessionDetail(session.id);
              } catch (err) {
                setMessage({ type: 'error', text: 'Failed to close position' });
              } finally {
                setIsSubmitting(false);
              }
            }}
            disabled={isSubmitting}
            aria-label="Close Position"
            className="px-4 py-2.5 bg-yellow-600 hover:bg-yellow-700 text-white rounded-lg font-medium transition-colors disabled:opacity-50"
          >
            Close Position
          </button>
        )}
      </div>

      {/* Message */}
      {message && (
        <div className={`flex items-center gap-2 p-3 rounded-lg text-sm ${
          message.type === 'success'
            ? 'bg-green-900/30 border border-green-700 text-green-300'
            : 'bg-red-900/30 border border-red-700 text-red-300'
        }`}>
          {message.type === 'success' ? <CheckCircleIcon size={16} /> : <AlertCircleIcon size={16} />}
          <span>{message.text}</span>
        </div>
      )}

      {/* Status Warning */}
      {(hasPosition || hasPendingOrder) && (
        <div className="p-3 bg-yellow-900/30 border border-yellow-700 rounded-lg text-yellow-300 text-xs">
          {hasPosition && <p>⚠ Position is open. Close it before placing new orders.</p>}
          {hasPendingOrder && !hasPosition && <p>⚠ Pending order exists. Cancel it before placing new orders.</p>}
        </div>
      )}

      {/* Hidden form for Enter key submit */}
      <form id="order-form" onSubmit={handleSubmit} className="hidden">
        <input type="submit" />
      </form>
    </div>
  );
}