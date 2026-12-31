/**
 * Session List Page - Table with pagination and actions
 */

import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSessionStore } from '../stores/useSessionStore';
import { format } from 'date-fns';
import { PlusIcon, TrashIcon, EyeIcon, PencilIcon } from 'lucide-react';

// ============================================
// Column Definitions
// ============================================

const COLUMNS = [
  { key: 'symbol', header: 'Symbol', width: '100px' },
  { key: 'timeframe', header: 'Timeframe', width: '100px' },
  { key: 'dateRange', header: 'Date Range', width: '250px' },
  { key: 'capital', header: 'Capital', width: '150px' },
  { key: 'created', header: 'Created', width: '180px' },
  { key: 'actions', header: 'Actions', width: '120px' },
] as const;

// ============================================
// Session Row Component
// ============================================

interface SessionRowProps {
  session: {
    id: string;
    symbol: string;
    timeframe: string;
    start_date: string;
    end_date: string;
    initial_capital: number;
    created_at: string;
  };
  onView: (id: string) => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
}

function SessionRow({ session, onView, onEdit, onDelete }: SessionRowProps) {
  const dateRange = `${format(new Date(session.start_date), 'MMM d, yyyy')} - ${format(new Date(session.end_date), 'MMM d, yyyy')}`;
  const capital = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0 }).format(session.initial_capital);
  const created = format(new Date(session.created_at), 'MMM d, yyyy HH:mm');

  return (
    <tr className="border-b border-gray-700 hover:bg-gray-800/50 transition-colors">
      <td className="px-4 py-3 font-mono text-white">{session.symbol}</td>
      <td className="px-4 py-3 font-mono text-gray-300">{session.timeframe}</td>
      <td className="px-4 py-3 text-gray-300">{dateRange}</td>
      <td className="px-4 py-3 font-mono text-green-400">{capital}</td>
      <td className="px-4 py-3 text-gray-400">{created}</td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-2">
          <button
            onClick={() => onView(session.id)}
            className="p-2 text-gray-400 hover:text-white hover:bg-gray-700 rounded transition-colors"
            title="View session"
          >
            <EyeIcon size={16} />
          </button>
          <button
            onClick={() => onEdit(session.id)}
            className="p-2 text-gray-400 hover:text-yellow-400 hover:bg-gray-700 rounded transition-colors"
            title="Edit session"
          >
            <PencilIcon size={16} />
          </button>
          <button
            onClick={() => onDelete(session.id)}
            className="p-2 text-gray-400 hover:text-red-400 hover:bg-gray-700 rounded transition-colors"
            title="Delete session"
          >
            <TrashIcon size={16} />
          </button>
        </div>
      </td>
    </tr>
  );
}

// ============================================
// Pagination Component
// ============================================

interface PaginationProps {
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}

function Pagination({ currentPage, totalPages, onPageChange }: PaginationProps) {
  if (totalPages <= 1) return null;

  const pages = Array.from({ length: totalPages }, (_, i) => i + 1);
  const maxVisible = 5;
  let visiblePages: number[] = [];

  if (totalPages <= maxVisible) {
    visiblePages = pages;
  } else {
    if (currentPage <= 3) {
      visiblePages = [1, 2, 3, 4, 5];
    } else if (currentPage >= totalPages - 2) {
      visiblePages = [totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
    } else {
      visiblePages = [currentPage - 2, currentPage - 1, currentPage, currentPage + 1, currentPage + 2];
    }
  }

  return (
    <nav className="flex items-center justify-center gap-1" aria-label="Pagination">
      <button
        onClick={() => onPageChange(currentPage - 1)}
        disabled={currentPage === 1}
        className="px-3 py-1 text-sm text-gray-300 hover:text-white disabled:opacity-50 disabled:cursor-not-allowed bg-gray-800 rounded transition-colors"
      >
        ← Prev
      </button>
      {visiblePages.map((page) => (
        <button
          key={page}
          onClick={() => onPageChange(page)}
          className={`px-3 py-1 text-sm rounded transition-colors ${
            page === currentPage
              ? 'bg-blue-600 text-white'
              : 'bg-gray-800 text-gray-300 hover:text-white hover:bg-gray-700'
          }`}
        >
          {page}
        </button>
      ))}
      <button
        onClick={() => onPageChange(currentPage + 1)}
        disabled={currentPage === totalPages}
        className="px-3 py-1 text-sm text-gray-300 hover:text-white disabled:opacity-50 disabled:cursor-not-allowed bg-gray-800 rounded transition-colors"
      >
        Next →
      </button>
    </nav>
  );
}

// ============================================
// Session List Page Component
// ============================================

export function SessionListPage() {
  const navigate = useNavigate();
  const {
    sessions,
    totalSessions,
    currentPage,
    pageSize,
    isLoadingSessions,
    sessionsError,
    fetchSessions,
    deleteSession,
  } = useSessionStore();

  const totalPages = Math.ceil(totalSessions / pageSize);

  useEffect(() => {
    fetchSessions(currentPage);
  }, [currentPage, fetchSessions]);

  const handleView = (id: string) => {
    navigate(`/sessions/${id}`);
  };

  const handleEdit = (id: string) => {
    // TODO: Navigate to edit form (or open modal)
    navigate(`/sessions/${id}/edit`);
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Are you sure you want to delete this session? This action cannot be undone.')) {
      return;
    }
    await deleteSession(id);
  };

  if (isLoadingSessions) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500"></div>
      </div>
    );
  }

  if (sessionsError) {
    return (
      <div className="text-center py-12 text-red-400">
        <p>Error: {sessionsError}</p>
        <button
          onClick={() => fetchSessions(currentPage)}
          className="mt-4 px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-white">Sessions</h2>
        <button
          onClick={() => navigate('/sessions/new')}
          className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors flex items-center gap-2"
        >
          <PlusIcon size={20} />
          New Session
        </button>
      </div>

      {/* Table */}
      <div className="bg-gray-800 rounded-lg overflow-hidden border border-gray-700">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-900">
              <tr className="text-left text-gray-400 text-sm font-medium">
                {COLUMNS.map((col) => (
                  <th key={col.key} className="px-4 py-3" style={{ width: col.width }}>
                    {col.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-700">
              {sessions.length === 0 ? (
                <tr>
                  <td colSpan={COLUMNS.length} className="px-4 py-12 text-center text-gray-500">
                    No sessions yet. Create your first backtest session!
                  </td>
                </tr>
              ) : (
                sessions.map((session) => (
                  <SessionRow
                    key={session.id}
                    session={session}
                    onView={handleView}
                    onEdit={handleEdit}
                    onDelete={handleDelete}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-gray-700">
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              onPageChange={(page) => fetchSessions(page)}
            />
            <p className="text-sm text-gray-500 text-center mt-2">
              Showing {((currentPage - 1) * pageSize) + 1} to {Math.min(currentPage * pageSize, totalSessions)} of {totalSessions} sessions
            </p>
          </div>
        )}
      </div>
    </div>
  );
}