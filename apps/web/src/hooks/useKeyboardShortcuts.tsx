/**
 * Keyboard shortcuts hook for trading actions
 */

import { useEffect, useCallback } from 'react';
import { useSessionStore } from '../stores/useSessionStore';

interface KeyboardShortcutsConfig {
  onBuyMarket?: () => void;
  onSellMarket?: () => void;
  onCancelPending?: () => void;
  onClosePosition?: () => void;
  enabled?: boolean;
}

export function useKeyboardShortcuts(config: KeyboardShortcutsConfig) {
  const { enabled = true, onBuyMarket, onSellMarket, onCancelPending, onClosePosition } = config;

  const handleKeyDown = useCallback((event: KeyboardEvent) => {
    if (!enabled) return;

    const target = event.target as HTMLElement;
    if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
      return;
    }

    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    switch (event.key.toLowerCase()) {
      case 'b':
        event.preventDefault();
        onBuyMarket?.();
        break;
      case 's':
        event.preventDefault();
        onSellMarket?.();
        break;
      case 'escape':
        event.preventDefault();
        onCancelPending?.();
        break;
      case 'x':
        event.preventDefault();
        onClosePosition?.();
        break;
    }
  }, [enabled, onBuyMarket, onSellMarket, onCancelPending, onClosePosition]);

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);
}

// Keyboard shortcuts help component
export function KeyboardShortcutsHelp() {
  const shortcuts = [
    { key: 'B', description: 'Buy Market' },
    { key: 'S', description: 'Sell Market' },
    { key: 'Esc', description: 'Cancel Pending Order' },
    { key: 'X', description: 'Close Position' },
  ];

  return (
    <div className="fixed bottom-4 left-4 z-40 bg-gray-900/90 backdrop-blur-sm rounded-lg border border-gray-700 p-3 text-xs">
      <div className="font-medium text-white mb-2">Shortcuts</div>
      <div className="space-y-1 text-gray-400">
        {shortcuts.map(({ key, description }) => (
          <div key={key} className="flex items-center gap-2">
            <span className="px-1.5 py-0.5 bg-gray-800 border border-gray-600 rounded font-mono text-[10px]">{key}</span>
            <span className="text-[11px]">{description}</span>
          </div>
        ))}
      </div>
    </div>
  );
}