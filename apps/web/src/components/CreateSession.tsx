/**
 * Create Session Page - Form for creating/editing backtest sessions
 */

import React, { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useSessionStore } from '../stores/useSessionStore';
import { getSupportedSymbols, getContractSpec, type SupportedSymbol, type Timeframe } from '@profitable/shared';
import { ChevronLeftIcon, Loader2Icon } from 'lucide-react';

// ============================================
// Constants
// ============================================

const SYMBOLS = getSupportedSymbols();
const TIMEFRAMES: { value: Timeframe; label: string }[] = [
  { value: '1s', label: '1 Second' },
  { value: '5s', label: '5 Seconds' },
  { value: '15s', label: '15 Seconds' },
  { value: '30s', label: '30 Seconds' },
  { value: '1m', label: '1 Minute' },
  { value: '5m', label: '5 Minutes' },
  { value: '15m', label: '15 Minutes' },
  { value: '30m', label: '30 Minutes' },
  { value: '1h', label: '1 Hour' },
  { value: '4h', label: '4 Hours' },
  { value: '1d', label: '1 Day' },
];

// ============================================
// Form Types
// ============================================

interface FormData {
  symbol: string;
  timeframe: string;
  start_date: string;
  end_date: string;
  initial_capital: string;
}

interface FormErrors {
  symbol?: string;
  timeframe?: string;
  start_date?: string;
  end_date?: string;
  initial_capital?: string;
  submit?: string;
}

// ============================================
// CreateSessionPage Component
// ============================================

export function CreateSessionPage() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const isEditing = !!id;

  const { createSession, updateSession, fetchSessionDetail } = useSessionStore();

  const [formData, setFormData] = useState<FormData>({
    symbol: 'MYM',
    timeframe: '1m',
    start_date: '',
    end_date: '',
    initial_capital: '100000',
  });
  const [errors, setErrors] = useState<FormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  // Load session data if editing
  useEffect(() => {
    if (isEditing && id) {
      fetchSessionDetail(id).then(() => {
        const { currentSession } = useSessionStore.getState();
        if (currentSession) {
          setFormData({
            symbol: currentSession.symbol,
            timeframe: currentSession.timeframe,
            start_date: currentSession.start_date.split('T')[0],
            end_date: currentSession.end_date.split('T')[0],
            initial_capital: currentSession.initial_capital.toString(),
          });
        }
      });
    }
  }, [id, isEditing, fetchSessionDetail]);

  // Validation
  const validateField = (name: keyof FormData, value: string): string | undefined => {
    switch (name) {
      case 'symbol':
        if (!value) return 'Symbol is required';
        if (!SYMBOLS.includes(value as SupportedSymbol)) return 'Invalid symbol';
        break;
      case 'timeframe':
        if (!value) return 'Timeframe is required';
        if (!TIMEFRAMES.some(t => t.value === value)) return 'Invalid timeframe';
        break;
      case 'start_date':
        if (!value) return 'Start date is required';
        break;
      case 'end_date':
        if (!value) return 'End date is required';
        if (formData.start_date && value < formData.start_date) {
          return 'End date must be after start date';
        }
        break;
      case 'initial_capital':
        if (!value) return 'Initial capital is required';
        const capital = parseFloat(value);
        if (isNaN(capital) || capital <= 0) return 'Capital must be a positive number';
        if (capital > 100000000) return 'Capital too large (max $100M)';
        break;
    }
    return undefined;
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
    // Clear error on change
    if (errors[name as keyof FormErrors]) {
      setErrors(prev => ({ ...prev, [name]: undefined }));
    }
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setTouched(prev => ({ ...prev, [name]: true }));
    const error = validateField(name as keyof FormData, value);
    setErrors(prev => ({ ...prev, [name]: error }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Validate all fields
    const newErrors: FormErrors = {};
    let hasErrors = false;
    (Object.keys(formData) as Array<keyof FormData>).forEach(key => {
      const error = validateField(key, formData[key]);
      if (error) {
        newErrors[key] = error;
        hasErrors = true;
      }
    });
    setErrors(newErrors);
    setTouched(Object.keys(formData).reduce((acc, key) => ({ ...acc, [key]: true }), {}));

    if (hasErrors) return;

    setIsSubmitting(true);
    setErrors(prev => ({ ...prev, submit: undefined }));

    try {
      const payload = {
        symbol: formData.symbol as SupportedSymbol,
        timeframe: formData.timeframe as Timeframe,
        start_date: new Date(formData.start_date + 'T00:00:00').toISOString(),
        end_date: new Date(formData.end_date + 'T23:59:59').toISOString(),
        initial_capital: parseFloat(formData.initial_capital),
      };

      let result: any = null;
      if (isEditing && id) {
        result = await updateSession(id, payload);
      } else {
        result = await createSession(payload);
      }

      if (result) {
        navigate('/sessions');
      } else {
        setErrors(prev => ({ ...prev, submit: 'Failed to save session. Please try again.' }));
      }
    } catch (err) {
      setErrors(prev => ({ ...prev, submit: err instanceof Error ? err.message : 'Failed to save session' }));
    } finally {
      setIsSubmitting(false);
    }
  };

  // Set default dates if empty
  useEffect(() => {
    if (!formData.start_date) {
      const today = new Date();
      const thirtyDaysAgo = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000);
      setFormData(prev => ({
        ...prev,
        start_date: thirtyDaysAgo.toISOString().split('T')[0],
        end_date: today.toISOString().split('T')[0],
      }));
    }
  }, []);

  return (
    <div className="max-w-2xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-4">
          <button
            onClick={() => navigate('/sessions')}
            className="p-2 text-gray-400 hover:text-white hover:bg-gray-800 rounded transition-colors"
          >
            <ChevronLeftIcon size={20} />
          </button>
          <div>
            <h2 className="text-2xl font-bold">{isEditing ? 'Edit Session' : 'New Session'}</h2>
            <p className="text-gray-400 text-sm">
              {isEditing ? 'Update your backtest session configuration' : 'Configure a new backtest session'}
            </p>
          </div>
        </div>
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit} className="space-y-6 bg-gray-800 p-6 rounded-lg border border-gray-700">
        {/* Global Error */}
        {errors.submit && (
          <div className="p-4 bg-red-900/30 border border-red-700 rounded text-red-300 text-sm">
            {errors.submit}
          </div>
        )}

        {/* Symbol */}
        <div>
          <label htmlFor="symbol" className="block text-sm font-medium text-gray-300 mb-2">
            Symbol <span className="text-red-400">*</span>
          </label>
          <select
            id="symbol"
            name="symbol"
            value={formData.symbol}
            onChange={handleChange}
            onBlur={handleBlur}
            className={`w-full px-4 py-2 bg-gray-900 border rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors ${
              touched.symbol && errors.symbol ? 'border-red-500' : 'border-gray-600'
            }`}
          >
            {SYMBOLS.map(symbol => {
              const spec = getContractSpec(symbol);
              return (
                <option key={symbol} value={symbol}>
                  {symbol} - {spec.name}
                </option>
              );
            })}
          </select>
          {touched.symbol && errors.symbol && (
            <p className="mt-1 text-sm text-red-400">{errors.symbol}</p>
          )}
        </div>

        {/* Timeframe */}
        <div>
          <label htmlFor="timeframe" className="block text-sm font-medium text-gray-300 mb-2">
            Timeframe <span className="text-red-400">*</span>
          </label>
          <select
            id="timeframe"
            name="timeframe"
            value={formData.timeframe}
            onChange={handleChange}
            onBlur={handleBlur}
            className={`w-full px-4 py-2 bg-gray-900 border rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors ${
              touched.timeframe && errors.timeframe ? 'border-red-500' : 'border-gray-600'
            }`}
          >
            {TIMEFRAMES.map(tf => (
              <option key={tf.value} value={tf.value}>{tf.label}</option>
            ))}
          </select>
          {touched.timeframe && errors.timeframe && (
            <p className="mt-1 text-sm text-red-400">{errors.timeframe}</p>
          )}
        </div>

        {/* Date Range */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="start_date" className="block text-sm font-medium text-gray-300 mb-2">
              Start Date <span className="text-red-400">*</span>
            </label>
            <input
              id="start_date"
              name="start_date"
              type="date"
              value={formData.start_date}
              onChange={handleChange}
              onBlur={handleBlur}
              max={formData.end_date || new Date().toISOString().split('T')[0]}
              className={`w-full px-4 py-2 bg-gray-900 border rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors ${
                touched.start_date && errors.start_date ? 'border-red-500' : 'border-gray-600'
              }`}
            />
            {touched.start_date && errors.start_date && (
              <p className="mt-1 text-sm text-red-400">{errors.start_date}</p>
            )}
          </div>
          <div>
            <label htmlFor="end_date" className="block text-sm font-medium text-gray-300 mb-2">
              End Date <span className="text-red-400">*</span>
            </label>
            <input
              id="end_date"
              name="end_date"
              type="date"
              value={formData.end_date}
              onChange={handleChange}
              onBlur={handleBlur}
              min={formData.start_date}
              max={new Date().toISOString().split('T')[0]}
              className={`w-full px-4 py-2 bg-gray-900 border rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors ${
                touched.end_date && errors.end_date ? 'border-red-500' : 'border-gray-600'
              }`}
            />
            {touched.end_date && errors.end_date && (
              <p className="mt-1 text-sm text-red-400">{errors.end_date}</p>
            )}
          </div>
        </div>

        {/* Initial Capital */}
        <div>
          <label htmlFor="initial_capital" className="block text-sm font-medium text-gray-300 mb-2">
            Initial Capital <span className="text-red-400">*</span>
          </label>
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">$</span>
            <input
              id="initial_capital"
              name="initial_capital"
              type="number"
              step="1000"
              min="1"
              max="100000000"
              value={formData.initial_capital}
              onChange={handleChange}
              onBlur={handleBlur}
              className={`w-full pl-8 pr-4 py-2 bg-gray-900 border rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors ${
                touched.initial_capital && errors.initial_capital ? 'border-red-500' : 'border-gray-600'
              }`}
              placeholder="100000"
            />
          </div>
          {touched.initial_capital && errors.initial_capital && (
            <p className="mt-1 text-sm text-red-400">{errors.initial_capital}</p>
          )}
          <p className="mt-1 text-xs text-gray-500">Minimum $1, Maximum $100,000,000</p>
        </div>

        {/* Contract Info */}
        <div className="p-4 bg-gray-900/50 rounded-lg border border-gray-700">
          <p className="text-sm font-medium text-gray-300 mb-2">Contract Specification</p>
          <p className="text-sm text-gray-400">
            {formData.symbol && (() => {
              const spec = getContractSpec(formData.symbol as SupportedSymbol);
              return `${spec.name} | Multiplier: $${spec.multiplier}/point | Tick: $${spec.tickValue}`;
            })()}
          </p>
        </div>

        {/* Submit Buttons */}
        <div className="flex items-center justify-end gap-4 pt-4 border-t border-gray-700">
          <button
            type="button"
            onClick={() => navigate('/sessions')}
            className="px-6 py-2 text-gray-300 hover:text-white hover:bg-gray-700 bg-gray-800 rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-2"
          >
            {isSubmitting && <Loader2Icon size={16} className="animate-spin" />}
            {isEditing ? 'Update Session' : 'Create Session'}
          </button>
        </div>
      </form>
    </div>
  );
}