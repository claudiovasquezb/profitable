/**
 * Session Store - Zustand store for session management
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// ============================================
// Types
// ============================================

export interface Session {
  id: string;
  symbol: string;
  timeframe: string;
  start_date: string;
  end_date: string;
  initial_capital: number;
  created_at: string;
  updated_at: string;
  // Computed fields from detail endpoint
  trades?: Trade[];
  current_position?: Position | null;
}

export interface Trade {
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

export interface Position {
  id: string;
  entry_time: string;
  entry_price: number;
  quantity: number;
  side: 'long' | 'short';
  unrealized_pnl: number;
}

export interface SessionsListResponse {
  sessions: Session[];
  total: number;
  page: number;
  pageSize: number;
}

export interface SessionDetailResponse extends Session {
  trades: Trade[];
  current_position: Position | null;
}

export interface CreateSessionInput {
  symbol: string;
  timeframe: string;
  start_date: string;
  end_date: string;
  initial_capital: number;
}

export interface UpdateSessionInput {
  symbol?: string;
  timeframe?: string;
  start_date?: string;
  end_date?: string;
  initial_capital?: number;
}

// ============================================
// API Base URL
// ============================================

const API_BASE = '/api';

// ============================================
// Store
// ============================================

interface SessionState {
  // Sessions list
  sessions: Session[];
  totalSessions: number;
  currentPage: number;
  pageSize: number;
  isLoadingSessions: boolean;
  sessionsError: string | null;

  // Current session detail
  currentSession: SessionDetailResponse | null;
  isLoadingSession: boolean;
  sessionError: string | null;

  // Actions
  fetchSessions: (page?: number) => Promise<void>;
  fetchSessionDetail: (id: string) => Promise<void>;
  createSession: (input: CreateSessionInput) => Promise<Session | null>;
  updateSession: (id: string, input: UpdateSessionInput) => Promise<Session | null>;
  deleteSession: (id: string) => Promise<boolean>;
  clearCurrentSession: () => void;
  setPage: (page: number) => void;
  setPageSize: (size: number) => void;
}

export const useSessionStore = create<SessionState>()(
  persist(
    (set, get) => ({
      // Initial state
      sessions: [],
      totalSessions: 0,
      currentPage: 1,
      pageSize: 20,
      isLoadingSessions: false,
      sessionsError: null,

      currentSession: null,
      isLoadingSession: false,
      sessionError: null,

      // Fetch sessions list
      fetchSessions: async (page = 1) => {
        set({ isLoadingSessions: true, sessionsError: null });
        try {
          const { pageSize } = get();
          const response = await fetch(`${API_BASE}/sessions?page=${page}&pageSize=${pageSize}`);
          if (!response.ok) throw new Error('Failed to fetch sessions');
          const data: SessionsListResponse = await response.json();
          set({
            sessions: data.sessions,
            totalSessions: data.total,
            currentPage: data.page,
            pageSize: data.pageSize,
            isLoadingSessions: false,
          });
        } catch (err) {
          set({
            isLoadingSessions: false,
            sessionsError: err instanceof Error ? err.message : 'Failed to fetch sessions',
          });
        }
      },

      // Fetch session detail
      fetchSessionDetail: async (id: string) => {
        set({ isLoadingSession: true, sessionError: null });
        try {
          const response = await fetch(`${API_BASE}/sessions/${id}`);
          if (!response.ok) {
            if (response.status === 404) throw new Error('Session not found');
            throw new Error('Failed to fetch session');
          }
          const data: SessionDetailResponse = await response.json();
          set({ currentSession: data, isLoadingSession: false });
        } catch (err) {
          set({
            isLoadingSession: false,
            sessionError: err instanceof Error ? err.message : 'Failed to fetch session',
            currentSession: null,
          });
        }
      },

      // Create new session
      createSession: async (input: CreateSessionInput) => {
        set({ sessionsError: null });
        try {
          const response = await fetch(`${API_BASE}/sessions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(input),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.message || 'Failed to create session');
          }
          const newSession: Session = await response.json();
          // Refresh sessions list
          await get().fetchSessions(get().currentPage);
          return newSession;
        } catch (err) {
          set({ sessionsError: err instanceof Error ? err.message : 'Failed to create session' });
          return null;
        }
      },

      // Update session
      updateSession: async (id: string, input: UpdateSessionInput) => {
        set({ sessionError: null });
        try {
          const response = await fetch(`${API_BASE}/sessions/${id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(input),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.message || 'Failed to update session');
          }
          const updatedSession: Session = await response.json();
          // Update current session if it's the one being viewed
          const { currentSession } = get();
          if (currentSession?.id === id) {
            set({ currentSession: { ...currentSession, ...updatedSession } });
          }
          // Refresh sessions list
          await get().fetchSessions(get().currentPage);
          return updatedSession;
        } catch (err) {
          set({ sessionError: err instanceof Error ? err.message : 'Failed to update session' });
          return null;
        }
      },

      // Delete session
      deleteSession: async (id: string) => {
        set({ sessionsError: null });
        try {
          const response = await fetch(`${API_BASE}/sessions/${id}`, {
            method: 'DELETE',
          });
          if (!response.ok) {
            if (response.status === 404) throw new Error('Session not found');
            throw new Error('Failed to delete session');
          }
          // Refresh sessions list
          await get().fetchSessions(get().currentPage);
          // Clear current session if it was deleted
          const { currentSession } = get();
          if (currentSession?.id === id) {
            set({ currentSession: null });
          }
          return true;
        } catch (err) {
          set({ sessionsError: err instanceof Error ? err.message : 'Failed to delete session' });
          return false;
        }
      },

      // Clear current session
      clearCurrentSession: () => {
        set({ currentSession: null, sessionError: null });
      },

      // Pagination
      setPage: (page: number) => {
        set({ currentPage: page });
        get().fetchSessions(page);
      },

      setPageSize: (size: number) => {
        set({ pageSize: size, currentPage: 1 });
        get().fetchSessions(1);
      },
    }),
    {
      name: 'session-store',
      partialize: (state) => ({
        // Only persist pagination preferences
        currentPage: state.currentPage,
        pageSize: state.pageSize,
      }),
    }
  )
);