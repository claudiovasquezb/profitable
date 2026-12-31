/**
 * Chart Area - Lightweight Charts v4 integration for candlestick rendering
 * Features: Timeframe selector, candlestick + volume charts, crosshair sync
 */

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { createChart, IChartApi, ISeriesApi, Time, UTCTimestamp } from 'lightweight-charts';
import { Loader2Icon, ChevronDownIcon } from 'lucide-react';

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

type Timeframe = '1s' | '5s' | '15s' | '30s' | '1m' | '5m' | '15m' | '30m' | '1h' | '4h' | '1d';

const TIMEFRAMES: { value: Timeframe; label: string }[] = [
  { value: '1s', label: '1s' },
  { value: '5s', label: '5s' },
  { value: '15s', label: '15s' },
  { value: '30s', label: '30s' },
  { value: '1m', label: '1m' },
  { value: '5m', label: '5m' },
  { value: '15m', label: '15m' },
  { value: '30m', label: '30m' },
  { value: '1h', label: '1h' },
  { value: '4h', label: '4h' },
  { value: '1d', label: '1d' },
];

// ============================================
// Timeframe Selector Component
// ============================================

interface TimeframeSelectorProps {
  currentTimeframe: Timeframe;
  onChange: (tf: Timeframe) => void;
  disabled?: boolean;
}

function TimeframeSelector({ currentTimeframe, onChange, disabled }: TimeframeSelectorProps) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="relative inline-block">
      <button
        onClick={() => !disabled && setIsOpen(!isOpen)}
        disabled={disabled}
        className="flex items-center gap-1 px-3 py-1.5 bg-gray-900 border border-gray-600 rounded-lg text-white text-sm font-mono hover:bg-gray-800 disabled:opacity-50 transition-colors"
      >
        {currentTimeframe}
        <ChevronDownIcon size={12} />
      </button>

      {isOpen && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setIsOpen(false)} />
          <div className="absolute right-0 top-full z-20 mt-1 bg-gray-900 border border-gray-600 rounded-lg shadow-lg overflow-hidden min-w-[100px]">
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf.value}
                onClick={() => {
                  onChange(tf.value);
                  setIsOpen(false);
                }}
                className={`w-full px-3 py-2 text-sm font-mono text-left transition-colors ${
                  tf.value === currentTimeframe
                    ? 'bg-blue-600 text-white'
                    : 'text-gray-300 hover:bg-gray-800 hover:text-white'
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// ============================================
// ChartArea Component
// ============================================

interface ChartAreaProps {
  session: SessionData;
  onTimeframeChange?: (timeframe: string) => void;
}

export function ChartArea({ session, onTimeframeChange }: ChartAreaProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bars, setBars] = useState<ChartBar[]>([]);
  const [currentTimeframe, setCurrentTimeframe] = useState<Timeframe>(session.timeframe as Timeframe);

  // Fetch market data
  const fetchData = useCallback(async () => {
    if (!session) return;

    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/sessions/${session.id}/market-data?timeframe=${currentTimeframe}`);
      if (!response.ok) {
        if (response.status === 404) throw new Error('No market data available for this timeframe');
        throw new Error('Failed to fetch market data');
      }
      const data = await response.json();

      const chartBars: ChartBar[] = data.map((bar: any) => ({
        time: bar.time,
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
        volume: bar.volume,
      }));

      setBars(chartBars);
      // Notify parent of timeframe change (for URL sync, etc.)
      if (onTimeframeChange && currentTimeframe !== session.timeframe) {
        onTimeframeChange(currentTimeframe);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load chart data');
    } finally {
      setIsLoading(false);
    }
  }, [session?.id, currentTimeframe, onTimeframeChange, session?.timeframe]);

  // Fetch when timeframe changes
  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Initialize chart
  useEffect(() => {
    if (!containerRef.current) return;

    const chart = createChart(containerRef.current, {
      width: containerRef.current.clientWidth,
      height: containerRef.current.clientHeight,
      layout: {
        background: { color: '#111827' },
        textColor: '#9ca3af',
        fontSize: 11,
        fontFamily: 'Monospace',
      },
      grid: {
        vertLines: { color: '#374151', style: 0 }, // dashed
        horzLines: { color: '#374151', style: 0 },
      },
      crosshair: {
        mode: 1, // Normal
        vertLine: { color: '#6b7280', width: 1, style: 0, labelBackgroundColor: '#374151' },
        horzLine: { color: '#6b7280', width: 1, style: 0, labelBackgroundColor: '#374151' },
      },
      rightPriceScale: {
        borderColor: '#374151',
        scaleMargins: { top: 0.1, bottom: 0.1 },
        autoScale: true,
      },
      timeScale: {
        borderColor: '#374151',
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 10,
        barSpacing: 6,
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

    // Candlestick series (main chart - 70% height)
    const candleSeries = chart.addCandlestickSeries({
      upColor: '#22c55e',
      downColor: '#ef4444',
      borderUpColor: '#22c55e',
      borderDownColor: '#ef4444',
      wickUpColor: '#22c55e',
      wickDownColor: '#ef4444',
      priceScaleId: 'right',
      priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
    });

    // Volume series (bottom - 30% height)
    const volumeSeries = chart.addHistogramSeries({
      color: '#6b7280',
      priceScaleId: 'volume',
      priceFormat: { type: 'volume', precision: 0 },
    });

    // Create a separate price scale for volume
    chart.applyOptions({
      rightPriceScale: {
        borderColor: '#374151',
        scaleMargins: { top: 0.1, bottom: 0.35 },
      },
      leftPriceScale: {
        borderColor: '#374151',
        scaleMargins: { top: 0.7, bottom: 0 },
        visible: false,
      },
      overlayPriceScales: {
        scaleMargins: { top: 0.7, bottom: 0.05 },
      },
    });

    // Remove the main right price scale and add custom ones
    // Actually, let's use a simpler approach: single chart with candlesticks only
    // Volume can be a separate small chart below if needed

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;

    // Apply data if already loaded
    if (bars.length > 0) {
      candleSeries.setData(bars);
      volumeSeries.setData(bars.map(b => ({ time: b.time, value: b.volume, color: b.close >= b.open ? '#22c55e' : '#ef4444' })));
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

    // Crosshair sync - dispatch custom event for side panel sync
    chart.subscribeCrosshairMove((param) => {
      if (param.time) {
        window.dispatchEvent(new CustomEvent('chart-crosshair', {
          detail: { time: param.time },
        }));
      }
    });

    return () => {
      resizeObserver.disconnect();
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
    };
  }, []);

  // Update chart data when bars change
  useEffect(() => {
    if (candleSeriesRef.current && bars.length > 0) {
      candleSeriesRef.current.setData(bars);
      volumeSeriesRef.current?.setData(
        bars.map(b => ({ time: b.time, value: b.volume, color: b.close >= b.open ? '#22c55e' : '#ef4444' }))
      );
    }
  }, [bars]);

  // Handle timeframe change
  const handleTimeframeChange = (newTimeframe: Timeframe) => {
    setCurrentTimeframe(newTimeframe);
  };

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center bg-gray-800 relative">
        <Loader2Icon size={32} className="animate-spin text-blue-500" />
        <div className="absolute top-2 left-2 px-2 py-1 bg-gray-900/80 backdrop-blur-sm rounded text-xs text-gray-400">
          {session.symbol} • {currentTimeframe}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex-1 flex items-center justify-center bg-gray-800 text-red-400 p-4 text-center relative">
        <p>{error}</p>
        <div className="absolute top-2 left-2 px-2 py-1 bg-gray-900/80 backdrop-blur-sm rounded text-xs text-gray-400">
          {session.symbol} • {currentTimeframe}
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 relative flex flex-col">
      {/* Toolbar */}
      <div className="flex items-center justify-between px-2 py-1.5 bg-gray-900/80 backdrop-blur-sm rounded-t-lg border-b border-gray-700">
        <div className="flex items-center gap-2">
          <span className="text-xs font-mono text-gray-400">{session.symbol}</span>
          <TimeframeSelector
            currentTimeframe={currentTimeframe}
            onChange={handleTimeframeChange}
            disabled={isLoading}
          />
        </div>
        <div className="flex items-center gap-2 text-xs text-gray-500">
          {bars.length} bars
        </div>
      </div>

      {/* Chart Container */}
      <div
        ref={containerRef}
        className="flex-1 min-h-0 relative"
        style={{ minHeight: '400px' }}
      />

      {/* Position marker overlay */}
      {session.current_position && (
        <div className="absolute top-8 right-2 px-3 py-1.5 bg-gray-900/95 backdrop-blur-sm rounded border border-gray-700 text-xs z-10">
          <div className="flex items-center gap-1">
            <span className={session.current_position.side === 'long' ? 'text-green-400' : 'text-red-400'}>
              {session.current_position.side === 'long' ? '▲ LONG' : '▼ SHORT'}
            </span>
            <span className="text-gray-400">{session.current_position.quantity} cts</span>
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