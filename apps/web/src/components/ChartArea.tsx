/**
 * Chart Area - Lightweight Charts integration for candlestick rendering
 * Placeholder implementation - will be enhanced in task 4.1
 */

import React, { useEffect, useRef, useState } from 'react';
import { createChart, IChartApi, CandlestickSeriesPartialOptions, Time } from 'lightweight-charts';
import { Loader2Icon } from 'lucide-react';

// ============================================
// Types
// ============================================

interface SessionData {
  id: string;
  symbol: string;
  timeframe: string;
  start_date: string;
  end_date: string;
  initial_capital: number;
  trades: Array<{
    id: string;
    entry_time: string;
    exit_time: string | null;
    entry_price: number;
    exit_price: number | null;
    quantity: number;
    side: 'long' | 'short';
    pnl: number | null;
    order_type: 'market' | 'limit' | 'stop';
    exit_reason: 'TP' | 'SL' | 'MANUAL' | 'SESSION_END' | null;
  }>;
  current_position: {
    id: string;
    entry_time: string;
    entry_price: number;
    quantity: number;
    side: 'long' | 'short';
    unrealized_pnl: number;
  } | null;
}

interface ChartBar {
  time: Time;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

// ============================================
// ChartArea Component
// ============================================

interface ChartAreaProps {
  session: SessionData;
}

export function ChartArea({ session }: ChartAreaProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ReturnType<IChartApi['addCandlestickSeries']> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bars, setBars] = useState<ChartBar[]>([]);

  // Fetch market data
  useEffect(() => {
    if (!session) return;

    const fetchData = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const response = await fetch(`/api/sessions/${session.id}/market-data?timeframe=${session.timeframe}`);
        if (!response.ok) {
          if (response.status === 404) throw new Error('No market data available');
          throw new Error('Failed to fetch market data');
        }
        const data = await response.json();
        
        // Convert to ChartBar format (time in seconds for lightweight-charts)
        const chartBars: ChartBar[] = data.map((bar: any) => ({
          time: bar.time, // Already in seconds from API
          open: bar.open,
          high: bar.high,
          low: bar.low,
          close: bar.close,
          volume: bar.volume,
        }));
        
        setBars(chartBars);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load chart data');
      } finally {
        setIsLoading(false);
      }
    };

    fetchData();
  }, [session?.id, session?.timeframe]);

  // Initialize chart
  useEffect(() => {
    if (!containerRef.current) return;

    const chart = createChart(containerRef.current, {
      width: containerRef.current.clientWidth,
      height: containerRef.current.clientHeight,
      layout: {
        background: { color: '#111827' }, // gray-900
        textColor: '#9ca3af', // gray-400
      },
      grid: {
        vertLines: { color: '#374151' }, // gray-700
        horzLines: { color: '#374151' },
      },
      crosshair: {
        mode: 1, // Normal
      },
      rightPriceScale: {
        borderColor: '#374151',
        scaleMargins: { top: 0.1, bottom: 0.1 },
      },
      timeScale: {
        borderColor: '#374151',
        timeVisible: true,
        secondsVisible: false,
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: true,
      },
      handleScale: {
        axisPressedMouseMove: true,
        mouseWheel: true,
        pinch: true,
      },
    });

    const series = chart.addCandlestickSeries({
      upColor: '#22c55e',      // green-500
      downColor: '#ef4444',    // red-500
      borderUpColor: '#22c55e',
      borderDownColor: '#ef4444',
      wickUpColor: '#22c55e',
      wickDownColor: '#ef4444',
    });

    chartRef.current = chart;
    seriesRef.current = series;

    // Apply data if already loaded
    if (bars.length > 0) {
      series.setData(bars);
    }

    // Handle resize
    const resizeObserver = new ResizeObserver(() => {
      if (containerRef.current) {
        chart.applyOptions({
          width: containerRef.current.clientWidth,
          height: containerRef.current.clientHeight,
        });
      }
    });
    resizeObserver.observe(containerRef.current);

    // Crosshair sync - subscribe to crosshair moves (v4 API)
    // In v4, subscribeCrosshairMove returns void, not a function
    chart.subscribeCrosshairMove((param) => {
      if (param.time) {
        // Get price data from the series using the time
        // Note: v4 API for getting price at time is different
        window.dispatchEvent(new CustomEvent('chart-crosshair', {
          detail: {
            time: param.time,
            // Price data would be retrieved from series in real implementation
          },
        }));
      }
    });

    return () => {
      // unsubscribeCrosshair is void in v4, no cleanup needed for it
      resizeObserver.disconnect();
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, []);

  // Update chart data when bars change
  useEffect(() => {
    if (seriesRef.current && bars.length > 0) {
      seriesRef.current.setData(bars);
    }
  }, [bars]);

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center bg-gray-800">
        <Loader2Icon size={32} className="animate-spin text-blue-500" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex-1 flex items-center justify-center bg-gray-800 text-red-400 p-4 text-center">
        <p>{error}</p>
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 relative">
      <div ref={containerRef} className="w-full h-full" style={{ minHeight: '400px' }} />
      
      {/* Timeframe indicator */}
      <div className="absolute top-2 left-2 px-2 py-1 bg-gray-900/80 backdrop-blur-sm rounded text-xs text-gray-400">
        {session.timeframe} • {session.symbol}
      </div>

      {/* Position marker overlay info */}
      {session.current_position && (
        <div className="absolute top-2 right-2 px-3 py-1.5 bg-gray-900/90 backdrop-blur-sm rounded border border-gray-700 text-xs">
          <div className="flex items-center gap-1">
            <span className={session.current_position.side === 'long' ? 'text-green-400' : 'text-red-400'}>
              {session.current_position.side === 'long' ? '▲ LONG' : '▼ SHORT'}
            </span>
            <span className="text-gray-400">{session.current_position.quantity} contracts</span>
          </div>
          <div className="flex items-center gap-1 mt-1">
            <span className="text-gray-400">Entry:</span>
            <span className="font-mono">{session.current_position.entry_price.toLocaleString()}</span>
          </div>
          <div className="flex items-center gap-1">
            <span className="text-gray-400">P&L:</span>
            <span className={`font-mono font-semibold ${session.current_position.unrealized_pnl >= 0 ? 'text-green-400' : 'text-red-400'}`}>
              {session.current_position.unrealized_pnl >= 0 ? '+' : ''}{session.current_position.unrealized_pnl.toLocaleString()}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}