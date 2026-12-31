/**
 * Toast notifications for error handling and user feedback
 */

import React, { createContext, useContext, useState, useCallback, ReactNode } from 'react';
import { XIcon, AlertCircleIcon, CheckCircleIcon, InfoIcon } from 'lucide-react';

interface Toast {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  message?: string;
  duration?: number;
}

interface ToastContextType {
  toasts: Toast[];
  showToast: (toast: Omit<Toast, 'id'>) => void;
  hideToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextType | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const showToast = useCallback((toast: Omit<Toast, 'id'>) => {
    const id = Math.random().toString(36).substring(2, 9);
    const newToast = { ...toast, id, duration: toast.duration ?? 5000 };
    setToasts(prev => [...prev, newToast]);

    if (newToast.duration && newToast.duration > 0) {
      setTimeout(() => {
        setToasts(prev => prev.filter(t => t.id !== id));
      }, newToast.duration);
    }
  }, []);

  const hideToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  return (
    <ToastContext.Provider value={{ toasts, showToast, hideToast }}>
      {children}
      <ToastContainer toasts={toasts} onHide={hideToast} />
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
}

interface ToastContainerProps {
  toasts: Toast[];
  onHide: (id: string) => void;
}

function ToastContainer({ toasts, onHide }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  const getIcon = (type: Toast['type']) => {
    switch (type) {
      case 'success': return <CheckCircleIcon size={20} className="text-green-400" />;
      case 'error': return <AlertCircleIcon size={20} className="text-red-400" />;
      case 'warning': return <AlertCircleIcon size={20} className="text-yellow-400" />;
      case 'info': return <InfoIcon size={20} className="text-blue-400" />;
    }
  };

  const getBgColor = (type: Toast['type']) => {
    switch (type) {
      case 'success': return 'bg-green-900/30 border-green-700';
      case 'error': return 'bg-red-900/30 border-red-700';
      case 'warning': return 'bg-yellow-900/30 border-yellow-700';
      case 'info': return 'bg-blue-900/30 border-blue-700';
    }
  };

  const getTextColor = (type: Toast['type']) => {
    switch (type) {
      case 'success': return 'text-green-300';
      case 'error': return 'text-red-300';
      case 'warning': return 'text-yellow-300';
      case 'info': return 'text-blue-300';
    }
  };

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm pointer-events-none">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`pointer-events-auto flex items-start gap-3 p-4 rounded-lg border ${getBgColor(toast.type)} animate-slide-in`}
        >
          <div className="flex-shrink-0 mt-0.5">
            {getIcon(toast.type)}
          </div>
          <div className="flex-1 min-w-0">
            <p className={`font-medium ${getTextColor(toast.type)}`}>{toast.title}</p>
            {toast.message && (
              <p className="text-sm text-gray-400 mt-1">{toast.message}</p>
            )}
          </div>
          <button
            onClick={() => onHide(toast.id)}
            className="flex-shrink-0 text-gray-500 hover:text-gray-300 transition-colors"
          >
            <XIcon size={16} />
          </button>
        </div>
      ))}
    </div>
  );
}

// Helper hooks for common toast types
export function useErrorToast() {
  const { showToast } = useToast();
  return useCallback((title: string, message?: string) => {
    showToast({ type: 'error', title, message });
  }, [showToast]);
}

export function useSuccessToast() {
  const { showToast } = useToast();
  return useCallback((title: string, message?: string) => {
    showToast({ type: 'success', title, message });
  }, [showToast]);
}

export function useWarningToast() {
  const { showToast } = useToast();
  return useCallback((title: string, message?: string) => {
    showToast({ type: 'warning', title, message });
  }, [showToast]);
}