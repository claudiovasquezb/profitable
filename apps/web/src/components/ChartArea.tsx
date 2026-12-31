/**
 * Chart Area - Lightweight Charts v4 integration for candlestick rendering
 * Features: Timeframe selector, candlestick + volume charts, crosshair sync,
 * Pending orders, active position with TP/SL lines
 */

import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { createChart, IChartApi, ISeriesApi, Time, LineSeriesPartialOptions, LineStyle } from 'lightweight-charts';
import { Loader2Icon, ChevronDownIcon, XIcon, Trash2Icon } from 'lucide-react';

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
  // Orders from API
  orders?: Array<{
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
  }>;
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
  onCancelOrder?: (orderId: string) => Promise<void>;
}

export function ChartArea({ session, onTimeframeChange, onCancelOrder }: ChartAreaProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  
  // Line series for orders/position
  const pendingLimitLinesRef = useRef<Map<string, ISeriesApi<'Line'>>>(new Map());
  const pendingStopLinesRef = useRef<Map<string, ISeriesApi<'Line'>>>(new Map());
  const entryLineRef = useRef<ISeriesApi<'Line'> | null>(null);
  const tpLineRef = useRef<ISeriesApi<'Line'> | null>(null);
  const slLineRef = useRef<ISeriesApi<'Line'> | null>(null);
  
  // Ghost lines for drag-and-drop
  const ghostTpLineRef = useRef<ISeriesApi<'Line'> | null>(null);
  const ghostSlLineRef = useRef<ISeriesApi<'Line'> | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bars, setBars] = useState<ChartBar[]>([]);
  const [currentTimeframe, setCurrentTimeframe] = useState<Timeframe>(session.timeframe as Timeframe);
  const [hoveredOrderId, setHoveredOrderId] = useState<string | null>(null);
  
  // Drag-and-drop state
  const [isDragging, setIsDragging] = useState(false);
  const [dragLineType, setDragLineType] = useState<'tp' | 'sl' | null>(null);
  const [dragOrderId, setDragOrderId] = useState<string | null>(null);
  const [dragPrice, setDragPrice] = useState<number | null>(null);
  const [dragStartY, setDragStartY] = useState<number | null>(null);
  const [showGhostLines, setShowGhostLines] = useState(false);
  
  // Color theme state
  const [colorBlindMode, setColorBlindMode] = useState(false);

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
        vertLines: { color: '#374151', style: 0 },
        horzLines: { color: '#374151', style: 0 },
      },
      crosshair: {
        mode: 1,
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

    // Candlestick series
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

    // Volume series
    const volumeSeries = chart.addHistogramSeries({
      color: '#6b7280',
      priceScaleId: 'volume',
      priceFormat: { type: 'volume', precision: 0 },
    });

    // Create line series for orders/position
    // Pending limit orders (blue dashed)
    const createPendingLimitLine = (orderId: string) => {
      const line = chart.addLineSeries({
        color: '#3b82f6',
        lineStyle: LineStyle.Dashed,
        lineWidth: 1,
        priceScaleId: 'right',
        priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
        crosshairMarkerVisible: false,
        lastValueVisible: false,
      });
      pendingLimitLinesRef.current.set(orderId, line);
      return line;
    };

    // Pending stop orders (orange dashed)
    const createPendingStopLine = (orderId: string) => {
      const line = chart.addLineSeries({
        color: '#f97316',
        lineStyle: LineStyle.Dashed,
        lineWidth: 1,
        priceScaleId: 'right',
        priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
        crosshairMarkerVisible: false,
        lastValueVisible: false,
      });
      pendingStopLinesRef.current.set(orderId, line);
      return line;
    };

    // Entry price line (green solid for long, red solid for short)
    const entryLine = chart.addLineSeries({
      color: '#22c55e',
      lineStyle: LineStyle.Solid,
      lineWidth: 2,
      priceScaleId: 'right',
      priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
      crosshairMarkerVisible: false,
      lastValueVisible: false,
    });
    entryLineRef.current = entryLine;

    // Take Profit line (green solid)
    const tpLine = chart.addLineSeries({
      color: '#22c55e',
      lineStyle: LineStyle.Solid,
      lineWidth: 1,
      priceScaleId: 'right',
      priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
      crosshairMarkerVisible: false,
      lastValueVisible: false,
    });
    tpLineRef.current = tpLine;

    // Stop Loss line (red solid)
    const slLine = chart.addLineSeries({
      color: '#ef4444',
      lineStyle: LineStyle.Solid,
      lineWidth: 1,
      priceScaleId: 'right',
      priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
      crosshairMarkerVisible: false,
      lastValueVisible: false,
    });
    slLineRef.current = slLine;

    // Ghost TP line (for drag preview - semi-transparent green)
    const ghostTpLine = chart.addLineSeries({
      color: '#22c55e',
      lineStyle: LineStyle.Solid,
      lineWidth: 1,
      priceScaleId: 'right',
      priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
      crosshairMarkerVisible: false,
      lastValueVisible: false,
    });
    ghostTpLineRef.current = ghostTpLine;
    ghostTpLine.applyOptions({ visible: false });

    // Ghost SL line (for drag preview - semi-transparent red)
    const ghostSlLine = chart.addLineSeries({
      color: '#ef4444',
      lineStyle: LineStyle.Solid,
      lineWidth: 1,
      priceScaleId: 'right',
      priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
      crosshairMarkerVisible: false,
      lastValueVisible: false,
    });
    ghostSlLineRef.current = ghostSlLine;
    ghostSlLine.applyOptions({ visible: false });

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

    // Crosshair sync - dispatch OHLCV data for side panel
    chart.subscribeCrosshairMove((param) => {
      if (param.time) {
        // Get price data from the candle series at this time
        // @ts-expect-error - dataByTime exists at runtime but not in types
        const priceData = candleSeriesRef.current?.dataByTime(param.time);
        
        window.dispatchEvent(new CustomEvent('chart-crosshair', {
          detail: { 
            time: param.time,
            open: priceData?.open,
            high: priceData?.high,
            low: priceData?.low,
            close: priceData?.close,
            volume: priceData?.volume,
          },
        }));
      }
    });

    return () => {
      resizeObserver.disconnect();
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
      entryLineRef.current = null;
      tpLineRef.current = null;
      slLineRef.current = null;
      ghostTpLineRef.current = null;
      ghostSlLineRef.current = null;
      pendingLimitLinesRef.current.clear();
      pendingStopLinesRef.current.clear();
    };
  }, []);

  // Color theme effect - updates chart colors when colorBlindMode changes
  useEffect(() => {
    if (!chartRef.current || !candleSeriesRef.current) return;

    const chart = chartRef.current;
    const candleSeries = candleSeriesRef.current;
    const volumeSeries = volumeSeriesRef.current;
    const entryLine = entryLineRef.current;
    const tpLine = tpLineRef.current;
    const slLine = slLineRef.current;
    const ghostTpLine = ghostTpLineRef.current;
    const ghostSlLine = ghostSlLineRef.current;

    if (colorBlindMode) {
      // Color-blind friendly colors (blue/orange instead of green/red)
      candleSeries.applyOptions({
        upColor: '#3b82f6',      // blue
        downColor: '#f97316',    // orange
        borderUpColor: '#3b82f6',
        borderDownColor: '#f97316',
        wickUpColor: '#3b82f6',
        wickDownColor: '#f97316',
      });

      // Volume series
      volumeSeries?.applyOptions({
        color: '#9ca3af', // gray
      });

      // Position lines - blue/orange for long/short
      entryLine?.applyOptions({ color: '#3b82f6' }); // blue for entry
      tpLine?.applyOptions({ color: '#3b82f6' });    // blue for TP
      slLine?.applyOptions({ color: '#f97316' });    // orange for SL
      ghostTpLine?.applyOptions({ color: '#3b82f6' });
      ghostSlLine?.applyOptions({ color: '#f97316' });
    } else {
      // Standard colors (green/red)
      candleSeries.applyOptions({
        upColor: '#22c55e',
        downColor: '#ef4444',
        borderUpColor: '#22c55e',
        borderDownColor: '#ef4444',
        wickUpColor: '#22c55e',
        wickDownColor: '#ef4444',
      });

      // Volume series
      volumeSeries?.applyOptions({
        color: '#6b7280',
      });

      // Position lines - green/red
      // entryLine color is dynamic based on position side, handled in position update effect
      tpLine?.applyOptions({ color: '#22c55e' });    // green for TP
      slLine?.applyOptions({ color: '#ef4444' });    // red for SL
      ghostTpLine?.applyOptions({ color: '#22c55e' });
      ghostSlLine?.applyOptions({ color: '#ef4444' });
    }

    // Update pending order lines (limit/stop)
    pendingLimitLinesRef.current.forEach((line) => {
      line.applyOptions({ color: colorBlindMode ? '#3b82f6' : '#3b82f6' }); // blue stays blue
    });
    pendingStopLinesRef.current.forEach((line) => {
      line.applyOptions({ color: colorBlindMode ? '#f97316' : '#f97316' }); // orange stays orange
    });

    // Update volume series data colors
    if (bars.length > 0) {
      volumeSeries?.setData(
        bars.map(b => ({ 
          time: b.time, 
          value: b.volume, 
          color: colorBlindMode 
            ? (b.close >= b.open ? '#3b82f6' : '#f97316') 
            : (b.close >= b.open ? '#22c55e' : '#ef4444')
        }))
      );
    }
  }, [colorBlindMode, bars]);

  // Drag-and-drop mouse event handlers for TP/SL lines
  useEffect(() => {
    if (!containerRef.current || !chartRef.current) return;

    const container = containerRef.current;
    const chart = chartRef.current;

    let isMouseDown = false;
    let dragStartPrice: number | null = null;
    let dragStartClientY: number | null = null;

    // Helper to convert client Y to price using visible bars
    const clientYToPrice = (clientY: number): number | null => {
      if (!containerRef.current || bars.length === 0) return null;
      
      const container = containerRef.current;
      const rect = container.getBoundingClientRect();
      
      // Calculate relative position within the chart container
      const yRelative = clientY - rect.top;
      const height = rect.height;
      
      if (yRelative < 0 || yRelative > height) return null;
      
      // Convert to logical coordinate (0 to 1, where 0 is top)
      const logicalY = yRelative / height;
      
      // Calculate price range from visible bars (high/low)
      let minPrice = Infinity;
      let maxPrice = -Infinity;
      
      for (const bar of bars) {
        if (bar.high > maxPrice) maxPrice = bar.high;
        if (bar.low < minPrice) minPrice = bar.low;
      }
      
      if (minPrice === Infinity || maxPrice === -Infinity) return null;
      
      // Add some padding (10%)
      const padding = (maxPrice - minPrice) * 0.1;
      minPrice -= padding;
      maxPrice += padding;
      
      // Invert because chart Y=0 is at top but price increases upward
      const priceRange = maxPrice - minPrice;
      const price = maxPrice - (yRelative / rect.height) * priceRange;
      
      return price;
    };

    // Helper to find if mouse is near TP/SL line
    const findLineAtY = (clientY: number): { type: 'tp' | 'sl'; price: number; orderId: string } | null => {
      if (!session.current_position || !bars.length || !chartRef.current) return null;

      const price = clientYToPrice(clientY);
      if (!price) return null;

      const pos = session.current_position;
      const isLong = pos.side === 'long';
      const allOrders = session.orders || [];
      const positionOrder = allOrders.find(o => o.trade_id === pos.id);
      const tpPrice = positionOrder?.take_profit ?? null;
      const slPrice = positionOrder?.stop_loss ?? null;
      const orderId = positionOrder?.id ?? null;

      if (!orderId) return null;

      const threshold = 0.002; // 0.2% threshold for hit detection

      // Check TP line
      if (tpPrice && Math.abs(price - tpPrice) / tpPrice < threshold) {
        return { type: 'tp', price: tpPrice, orderId };
      }

      // Check SL line
      if (slPrice && Math.abs(price - slPrice) / slPrice < threshold) {
        return { type: 'sl', price: slPrice, orderId };
      }

      return null;
    };

    // Helper to calculate P&L preview
    const calculatePnLPreview = (newTpPrice: number | null, newSlPrice: number | null): number => {
      if (!session.current_position) return 0;
      
      const pos = session.current_position;
      const entryPrice = pos.entry_price;
      const quantity = pos.quantity;
      const isLong = pos.side === 'long';
      const contractSpec = isLong ? 'MYM' : 'MYM'; // Would come from contracts, simplified
      const multiplier = 0.5; // Simplified - would come from contract specs

      let previewPnL = 0;

      // For TP preview: if TP would be hit
      if (newTpPrice) {
        const tpPnL = isLong 
          ? (newTpPrice - entryPrice) * quantity * multiplier
          : (entryPrice - newTpPrice) * quantity * multiplier;
        previewPnL = Math.max(previewPnL, tpPnL);
      }

      // For SL preview: if SL would be hit (loss)
      if (newSlPrice) {
        const slPnL = isLong 
          ? (newSlPrice - entryPrice) * quantity * multiplier
          : (entryPrice - newSlPrice) * quantity * multiplier;
        previewPnL = Math.min(previewPnL, slPnL);
      }

      return previewPnL;
    };

    const handleMouseDown = (e: MouseEvent) => {
      const lineInfo = findLineAtY(e.clientY);
      if (!lineInfo) return;

      isMouseDown = true;
      const price = lineInfo.price;
      dragStartPrice = price;
      dragStartClientY = e.clientY;

      setIsDragging(true);
      setDragLineType(lineInfo.type);
      setDragOrderId(lineInfo.orderId);
      setDragPrice(price);
      setDragStartY(e.clientY);
      setShowGhostLines(true);

      // Show ghost line at current position
      if (lineInfo.type === 'tp' && ghostTpLineRef.current) {
        ghostTpLineRef.current.applyOptions({ visible: true });
        if (bars.length > 0) {
          ghostTpLineRef.current.setData([
            { time: bars[0].time, value: price },
            { time: bars[bars.length - 1].time, value: price },
          ]);
        }
      } else if (lineInfo.type === 'sl' && ghostSlLineRef.current) {
        ghostSlLineRef.current.applyOptions({ visible: true });
        if (bars.length > 0) {
          ghostSlLineRef.current.setData([
            { time: bars[0].time, value: price },
            { time: bars[bars.length - 1].time, value: price },
          ]);
        }
      }

      // Hide real TP/SL lines while dragging
      if (lineInfo.type === 'tp' && tpLineRef.current) {
        tpLineRef.current.applyOptions({ visible: false });
      } else if (lineInfo.type === 'sl' && slLineRef.current) {
        slLineRef.current.applyOptions({ visible: false });
      }

      e.preventDefault();
      e.stopPropagation();
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (!isMouseDown || dragStartPrice === null || dragStartClientY === null) return;

      const price = clientYToPrice(e.clientY);
      if (!price) return;

      const deltaY = dragStartClientY - e.clientY;
      const newPrice = dragStartPrice + (deltaY * 0.1); // Scale factor for drag sensitivity

      setDragPrice(newPrice);

      // Update ghost line
      if (dragLineType === 'tp' && ghostTpLineRef.current) {
        ghostTpLineRef.current.applyOptions({ visible: true });
        if (bars.length > 0) {
          ghostTpLineRef.current.setData([
            { time: bars[0].time, value: newPrice },
            { time: bars[bars.length - 1].time, value: newPrice },
          ]);
        }
      } else if (dragLineType === 'sl' && ghostSlLineRef.current) {
        ghostSlLineRef.current.applyOptions({ visible: true });
        if (bars.length > 0) {
          ghostSlLineRef.current.setData([
            { time: bars[0].time, value: newPrice },
            { time: bars[bars.length - 1].time, value: newPrice },
          ]);
        }
      }
    };

    const handleMouseUp = async () => {
      if (!isMouseDown || !dragOrderId || dragPrice === null) {
        // Cleanup
        isMouseDown = false;
        dragStartPrice = null;
        dragStartClientY = null;
        setIsDragging(false);
        setDragLineType(null);
        setDragOrderId(null);
        setDragPrice(null);
        setDragStartY(null);
        setShowGhostLines(false);

        // Hide ghost lines
        ghostTpLineRef.current?.applyOptions({ visible: false });
        ghostSlLineRef.current?.applyOptions({ visible: false });

        // Show real lines again
        tpLineRef.current?.applyOptions({ visible: true });
        slLineRef.current?.applyOptions({ visible: true });

        return;
      }

      const finalPrice = dragPrice;

      // Call API to update order
      try {
        const response = await fetch(`/api/sessions/${session.id}/orders/${dragOrderId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(dragLineType === 'tp' ? { take_profit: finalPrice } : { stop_loss: finalPrice }),
        });

        if (!response.ok) {
          throw new Error('Failed to update order');
        }

        // Refresh session data
        // The session store will handle the refresh via the API response
      } catch (err) {
        console.error('Failed to update order:', err);
        // Could show error toast here
      } finally {
        // Cleanup
        isMouseDown = false;
        dragStartPrice = null;
        dragStartClientY = null;
        setIsDragging(false);
        setDragLineType(null);
        setDragOrderId(null);
        setDragPrice(null);
        setDragStartY(null);
        setShowGhostLines(false);

        // Hide ghost lines
        ghostTpLineRef.current?.applyOptions({ visible: false });
        ghostSlLineRef.current?.applyOptions({ visible: false });

        // Show real lines again
        tpLineRef.current?.applyOptions({ visible: true });
        slLineRef.current?.applyOptions({ visible: true });

        // Refresh session to get updated order
        // useSessionStore.getState().fetchSessionDetail(session.id);
      }
    };

    // Attach event listeners to container
    container.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      container.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [session, bars, isDragging]);
  useEffect(() => {
    if (candleSeriesRef.current && bars.length > 0) {
      candleSeriesRef.current.setData(bars);
      volumeSeriesRef.current?.setData(
        bars.map(b => ({ time: b.time, value: b.volume, color: b.close >= b.open ? '#22c55e' : '#ef4444' }))
      );
    }
  }, [bars]);

  // Update order/position lines when session data changes
  useEffect(() => {
    if (!chartRef.current) return;

    const pendingOrders = session.orders?.filter(o => o.status === 'pending') || [];
    const allOrders = session.orders || [];

    // Update pending limit orders
    const currentLimitIds = new Set(pendingLimitLinesRef.current.keys());
    const newLimitIds = new Set(pendingOrders.filter(o => o.order_type === 'limit').map(o => o.id));

    // Remove old lines
    for (const id of currentLimitIds) {
      if (!newLimitIds.has(id)) {
        const line = pendingLimitLinesRef.current.get(id);
        if (line) chartRef.current?.removeSeries(line);
        pendingLimitLinesRef.current.delete(id);
      }
    }

    // Add/update new lines
    for (const order of pendingOrders.filter(o => o.order_type === 'limit')) {
      let line = pendingLimitLinesRef.current.get(order.id);
      if (!line) {
        line = chartRef.current!.addLineSeries({
          color: '#3b82f6',
          lineStyle: LineStyle.Dashed,
          lineWidth: 1,
          priceScaleId: 'right',
          priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
          crosshairMarkerVisible: false,
          lastValueVisible: true,
        });
        pendingLimitLinesRef.current.set(order.id, line);
      }
      // Set data - horizontal line across visible range
      if (order.price && bars.length > 0) {
        const price = order.price;
        line.setData([
          { time: bars[0].time, value: price },
          { time: bars[bars.length - 1].time, value: price },
        ]);
      }
    }

    // Update pending stop orders
    const currentStopIds = new Set(pendingStopLinesRef.current.keys());
    const newStopIds = new Set(pendingOrders.filter(o => o.order_type === 'stop').map(o => o.id));

    for (const id of currentStopIds) {
      if (!newStopIds.has(id)) {
        const line = pendingStopLinesRef.current.get(id);
        if (line) chartRef.current?.removeSeries(line);
        pendingStopLinesRef.current.delete(id);
      }
    }

    for (const order of pendingOrders.filter(o => o.order_type === 'stop')) {
      let line = pendingStopLinesRef.current.get(order.id);
      if (!line) {
        line = chartRef.current!.addLineSeries({
          color: '#f97316',
          lineStyle: LineStyle.Dashed,
          lineWidth: 1,
          priceScaleId: 'right',
          priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
          crosshairMarkerVisible: false,
          lastValueVisible: true,
        });
        pendingStopLinesRef.current.set(order.id, line);
      }
      if (order.stop_price && bars.length > 0) {
        const price = order.stop_price;
        line.setData([
          { time: bars[0].time, value: price },
          { time: bars[bars.length - 1].time, value: price },
        ]);
      }
    }

    // Update active position lines
    if (session.current_position && bars.length > 0) {
      const pos = session.current_position;
      const isLong = pos.side === 'long';
      const entryPrice = pos.entry_price;
      const tpPrice = allOrders.find(o => o.trade_id === pos.id)?.take_profit ?? null;
      const slPrice = allOrders.find(o => o.trade_id === pos.id)?.stop_loss ?? null;

      // Entry line
      if (entryLineRef.current) {
        const color = isLong ? '#22c55e' : '#ef4444';
        entryLineRef.current.applyOptions({ color });
        entryLineRef.current.setData([
          { time: bars[0].time, value: entryPrice },
          { time: bars[bars.length - 1].time, value: entryPrice },
        ]);
      }

      // TP line
      if (tpLineRef.current && tpPrice) {
        tpLineRef.current.setData([
          { time: bars[0].time, value: tpPrice },
          { time: bars[bars.length - 1].time, value: tpPrice },
        ]);
      } else if (tpLineRef.current) {
        tpLineRef.current.setData([]);
      }

      // SL line
      if (slLineRef.current && slPrice) {
        slLineRef.current.setData([
          { time: bars[0].time, value: slPrice },
          { time: bars[bars.length - 1].time, value: slPrice },
        ]);
      } else if (slLineRef.current) {
        slLineRef.current.setData([]);
      }
    } else {
      // Clear position lines
      entryLineRef.current?.setData([]);
      tpLineRef.current?.setData([]);
      slLineRef.current?.setData([]);
    }
  }, [session, bars]);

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

  // Memoize pending orders for render
  const pendingOrders = useMemo(() => session.orders?.filter(o => o.status === 'pending') || [], [session.orders]);
  const hasPosition = !!session.current_position;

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
          {pendingOrders.length > 0 && (
            <span className="px-2 py-0.5 bg-blue-900/30 text-blue-400 rounded text-[10px]">
              {pendingOrders.length} pending
            </span>
          )}
          {hasPosition && (
            <span className="px-2 py-0.5 bg-green-900/30 text-green-400 rounded text-[10px]">
              Position Open
            </span>
          )}
          {/* Color theme toggle */}
          <button
            onClick={() => setColorBlindMode(!colorBlindMode)}
            className="px-2 py-1 bg-gray-800 border border-gray-600 rounded-lg text-gray-300 hover:bg-gray-700 hover:text-white transition-colors"
            title={colorBlindMode ? 'Standard colors' : 'Color-blind friendly'}
            aria-label={colorBlindMode ? 'Switch to standard colors' : 'Switch to color-blind friendly colors'}
          >
            {colorBlindMode ? '👁️ Standard' : '🎨 Color-blind'}
          </button>
        </div>
      </div>

      {/* Chart Container */}
      <div
        ref={containerRef}
        className="flex-1 min-h-0 relative"
        style={{ minHeight: '400px' }}
      />

      {/* Pending Orders Visualization */}
      {pendingOrders.length > 0 && (
        <div className="absolute top-8 left-2 z-10 flex flex-col gap-1 pointer-events-none">
          {pendingOrders.map((order) => (
            <div
              key={order.id}
              className={`pointer-events-auto flex items-center gap-1 px-2 py-1 bg-gray-900/95 backdrop-blur-sm rounded border text-xs ${
                order.order_type === 'limit' ? 'border-blue-500/50' : 'border-orange-500/50'
              }`}
              onMouseEnter={() => setHoveredOrderId(order.id)}
              onMouseLeave={() => setHoveredOrderId(null)}
            >
              <span className={`font-mono text-[10px] ${order.side === 'buy' ? 'text-green-400' : 'text-red-400'}`}>
                {order.side.toUpperCase()}
              </span>
              <span className="text-gray-400 text-[10px]">{order.order_type.toUpperCase()}</span>
              <span className="font-mono text-white text-[10px]">
                {order.price ? order.price.toLocaleString() : (order.stop_price ? order.stop_price.toLocaleString() : 'MKT')}
              </span>
              <span className="text-gray-500 text-[10px]">{order.quantity} cts</span>
              {hoveredOrderId === order.id && onCancelOrder && (
                <button
                  onClick={() => onCancelOrder(order.id)}
                  className="ml-1 p-0.5 text-red-400 hover:text-red-300 hover:bg-red-900/30 rounded"
                  title="Cancel order"
                >
                  <XIcon size={10} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Active Position Visualization */}
      {hasPosition && (
        <>
          {/* Position marker overlay (top right) */}
          <div className="absolute top-8 right-2 px-3 py-1.5 bg-gray-900/95 backdrop-blur-sm rounded border border-gray-700 text-xs z-10 pointer-events-none">
            <div className="flex items-center gap-1">
              <span className={session.current_position!.side === 'long' ? 'text-green-400' : 'text-red-400'}>
                {session.current_position!.side === 'long' ? '▲ LONG' : '▼ SHORT'}
              </span>
              <span className="text-gray-400">{session.current_position!.quantity} cts</span>
            </div>
            <div className="flex items-center gap-1 mt-1">
              <span className="text-gray-400">Entry:</span>
              <span className="font-mono">{session.current_position!.entry_price.toLocaleString()}</span>
            </div>
            <div className="flex items-center gap-1">
              <span className="text-gray-400">P&L:</span>
              <span className={`font-mono font-semibold ${session.current_position!.unrealized_pnl >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                {session.current_position!.unrealized_pnl >= 0 ? '+' : ''}{session.current_position!.unrealized_pnl.toLocaleString()}
              </span>
            </div>
          </div>

          {/* TP/SL Labels on chart right side */}
          {(session.orders?.find(o => o.trade_id === session.current_position!.id)?.take_profit || 
            session.orders?.find(o => o.trade_id === session.current_position!.id)?.stop_loss) && (
            <div className="absolute top-40 right-2 z-10 flex flex-col gap-1 pointer-events-none">
              {session.orders?.find(o => o.trade_id === session.current_position!.id)?.take_profit && (
                <div className="px-1.5 py-0.5 bg-green-900/90 text-green-300 text-[10px] rounded border border-green-500/50 whitespace-nowrap">
                  TP: {session.orders!.find(o => o.trade_id === session.current_position!.id)!.take_profit!.toLocaleString()}
                </div>
              )}
              {session.orders?.find(o => o.trade_id === session.current_position!.id)?.stop_loss && (
                <div className="px-1.5 py-0.5 bg-red-900/90 text-red-300 text-[10px] rounded border border-red-500/50 whitespace-nowrap">
                  SL: {session.orders!.find(o => o.trade_id === session.current_position!.id)!.stop_loss!.toLocaleString()}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Crosshair sync event listener for side panel (handled by chart subscribeCrosshairMove) */}
    </div>
  );
}

