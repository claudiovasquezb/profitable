// Web App - Main App component with routing
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { SessionListPage } from './components/SessionList';
import { CreateSessionPage } from './components/CreateSession';

function App() {
  return (
    <BrowserRouter>
      <div className="min-h-screen bg-gray-900 text-white flex flex-col">
        <header className="border-b border-gray-700 px-4 py-3">
          <div className="max-w-6xl mx-auto flex items-center justify-between">
            <h1 className="text-xl font-bold">Profitable</h1>
            <nav className="flex items-center gap-4 text-sm text-gray-400">
              <span className="hidden sm:inline">Backtesting Platform</span>
            </nav>
          </div>
        </header>
        <main className="flex-1 p-4">
          <div className="max-w-6xl mx-auto">
            <Routes>
              <Route path="/" element={<SessionListPage />} />
              <Route path="/sessions" element={<SessionListPage />} />
              <Route path="/sessions/new" element={<CreateSessionPage />} />
              <Route path="/sessions/:id" element={<SessionListPage />} /> {/* Will be replaced with SessionDetailPage */}
              <Route path="/sessions/:id/edit" element={<CreateSessionPage />} /> {/* Will be replaced with EditSessionPage */}
            </Routes>
          </div>
        </main>
      </div>
    </BrowserRouter>
  );
}

export default App;