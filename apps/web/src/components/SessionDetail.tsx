/**
 * Session Detail Page - Main layout with chart area and side panel
 */

import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useSessionStore } from '../stores/useSessionStore';
import { format } from 'date-fns';
import { ChevronLeftIcon, TrendingUpIcon, TrendingDownIcon, MinusIcon, Loader2Icon } from 'lucide-react';
import { OrderEntryPanel } from './OrderEntryPanel';
import { SidePanel } from './SidePanel';
import { ChartArea } from './ChartArea';
import { useKeyboardShortcuts, KeyboardShortcutsHelp } from '../hooks/useKeyboardShortcuts';
import { useErrorToast, useSuccessToast } from '../components/Toast';

// ============================================
// Types
// ============================================

import type { SessionDetailResponse, Trade } from '../stores/useSessionStore';

interface SessionDetailData extends Omit<SessionDetailResponse, 'trades' | 'current_position'> {
  trades: Trade[];
  current_position: SessionDetailResponse['current_position'];
}

// ============================================
// Header Component
// ============================================

interface SessionHeaderProps {
  session: SessionDetailData;
  onBack: () => void;
}

function SessionHeader({ session, onBack }: SessionHeaderProps) {
  const dateRange = `${format(new Date(session.start_date), 'MMM d, yyyy')} - ${format(new Date(session.end_date), 'MMM d, yyyy')}`;
  const capital = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0 }).format(session.initial_capital);
  
  // Calculate P&L summary
  const closedTrades = session.trades.filter(t => t.exit_time && t.pnl !== null);
  const totalRealizedPnL = closedTrades.reduce((sum, t) => sum + (t.pnl || 0), 0);
  const unrealizedPnL = session.current_position?.unrealized_pnl || 0;
  const totalPnL = totalRealizedPnL + unrealizedPnL;
  const totalPnLPct = session.initial_capital > 0 ? (totalPnL / session.initial_capital) * 100 : 0;

  const pnlColor = totalPnL > 0 ? 'text-green-400' : totalPnL < 0 ? 'text-red-400' : 'text-gray-400';
  const pnlIcon = totalPnL > 0 ? TrendingUpIcon : totalPnL < 0 ? TrendingDownIcon : MinusIcon;

  return (
    <div className="bg-gray-800 border-b border-gray-700 p-4">
      <div className="max-w-full mx-auto flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        {/* Back button + Symbol info */}
        <div className="flex items-center gap-4">
          <button
            onClick={onBack}
            className="p-2 text-gray-400 hover:text-white hover:bg-gray-700 rounded-lg transition-colors"
            title="Back to sessions"
          >
            <ChevronLeftIcon size={20} />
          </button>
          <div>
            <h1 className="text-2xl font-bold text-white">{session.symbol}</h1>
            <div className="flex items-center gap-4 text-sm text-gray-400">
              <span className="px-2 py-1 bg-gray-700 rounded">{session.timeframe}</span>
              <span>{dateRange}</span>
              <span>Capital: {capital}</span>
            </div>
          </div>
        </div>

        {/* P&L Summary */}
        <div className="flex flex-wrap items-center gap-6 text-sm">
          <div className="flex items-center gap-2">
            <span className="text-gray-400">Realized:</span>
            <span className="font-mono {totalRealizedPnL >= 0 ? 'text-green-400' : 'text-red-400'}">
              {new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 }).format(totalRealizedPnL)}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-gray-400">Unrealized:</span>
            <span className="font-mono {unrealizedPnL >= 0 ? 'text-green-400' : 'text-red-400'}">
              {new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 }).format(unrealizedPnL)}
            </span>
          </div>
          <div className={`flex items-center gap-2 px-3 py-1 rounded-lg bg-gray-900 border ${pnlColor.replace('text', 'border')}`.replace('text-', 'border-')}>
            {pnlIcon === TrendingUpIcon ? <TrendingUpIcon size={14} /> : pnlIcon === TrendingDownIcon ? <TrendingDownIcon size={14} /> : <MinusIcon size={14} />}
            <span className={`font-mono font-semibold ${pnlColor}`}>
              Total: {new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 }).format(totalPnL)} ({totalPnLPct >= 0 ? '+' : ''}{totalPnLPct.toFixed(2)}%)
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================
// Main Content Layout
// ============================================

interface SessionDetailContentProps {
  session: SessionDetailData;
}

function SessionDetailContent({ session }: SessionDetailContentProps) {
  return (
    <div className="flex flex-1 overflow-hidden lg:grid lg:grid-cols-[1fr_380px] gap-4 p-4">
      {/* Chart Area - Main */}
      <div className="lg:col-span-1 bg-gray-800 rounded-lg border border-gray-700 overflow-hidden flex flex-col min-h-0">
        <ChartArea session={session} />
      </div>

      {/* Side Panel - Right */}
      <div className="lg:col-span-1 flex flex-col gap-4 min-w-0">
        <SidePanel session={session} />
      </div>
    </div>
  );
}

// ============================================
// Session Detail Page
// ============================================

export function SessionDetailPage() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const { 
    currentSession, 
    isLoadingSession, 
    sessionError, 
    fetchSessionDetail, 
    clearCurrentSession,
    fetchSessionDetail: fetchDetail 
  } = useSessionStore();
  
  const showError = useErrorToast();
  const showSuccess = useSuccessToast();

  const [sessionData, setSessionData] = useState<SessionDetailData | null>(null);

  // Keyboard shortcuts
  const handleBuyMarket = () => {
    if (sessionData && !sessionData.current_position) {
      // The OrderEntryPanel handles the actual order placement
      // We could trigger a click on the Buy button programmatically
      const buyBtn = document.querySelector('button[aria-label="Buy Market"]') as HTMLButtonElement;
      buyBtn?.click();
    }
  };

  const handleSellMarket = () => {
    if (sessionData && !sessionData.current_position) {
      const sellBtn = document.querySelector('button[aria-label="Sell Market"]') as HTMLButtonElement;
      sellBtn?.click();
    }
  };

  const handleCancelPending = () => {
    // Find and click cancel button on pending order
    const cancelBtn = document.querySelector('button[aria-label="Cancel Order"]') as HTMLButtonElement;
    cancelBtn?.click();
  };

  const handleClosePosition = () => {
    if (sessionData && sessionData.current_position) {
      const closeBtn = document.querySelector('button[aria-label="Close Position"]') as HTMLButtonElement;
      closeBtn?.click();
    }
  };

  useKeyboardShortcuts({
    onBuyMarket: handleBuyMarket,
    onSellMarket: handleSellMarket,
    onCancelPending: handleCancelPending,
    onClosePosition: handleClosePosition,
  });

  useEffect(() => {
    if (id) {
      fetchDetail(id).then(() => {
        const state = useSessionStore.getState();
        if (state.currentSession) {
          setSessionData(state.currentSession as unknown as SessionDetailData);
        }
      }).catch((err) => {
        showError('Failed to load session', err.message);
      });
    } else {
      navigate('/sessions');
    }
  }, [id, fetchDetail, navigate, showError]);

  // Cleanup on unmount
  useEffect(() => {
    return () => clearCurrentSession();
  }, [clearCurrentSession]);

  if (isLoadingSession || !sessionData) {
    return (
      <div className="flex items-center justify-center h-[calc(100vh-200px)]">
        <Loader2Icon size={32} className="animate-spin text-blue-500" />
      </div>
    );
  }

  if (sessionError || !sessionData) {
    return (
      <div className="flex flex-col items-center justify-center h-[calc(100vh-200px)] text-center">
        <p className="text-red-400 mb-4">{sessionError || 'Session not found'}</p>
        <button
          onClick={() => navigate('/sessions')}
          className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
        >
          Back to Sessions
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-[calc(100vh-64px)] bg-gray-900">
      <SessionHeader session={sessionData} onBack={() => navigate('/sessions')} />
      <SessionDetailContent session={sessionData} />
      <KeyboardShortcutsHelp />
    </div>
  );
}