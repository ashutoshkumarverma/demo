import { useState } from 'react';
import type { AppInterfaceMode } from '@masq/shared-types';
import { LayoutDashboard, LogOut, Smartphone } from 'lucide-react';
import { AdminApp } from '../apps/admin/src/AdminApp.tsx';
import { MobileApp } from '../apps/mobile/src/presentation/MobileApp.tsx';
import { EnterpriseAuthScreen } from './components/EnterpriseAuthScreen.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { EnterpriseAuthProvider, useEnterpriseAuth } from './contexts/EnterpriseAuthContext.tsx';
import { FirebaseAuthProvider } from './contexts/FirebaseAuthContext.tsx';

function detectInitialMode(): AppInterfaceMode {
  if (typeof window !== 'undefined' && window.location.pathname.startsWith('/mobile')) {
    return 'mobile';
  }
  return 'admin';
}

function AppShell() {
  const [mode, setMode] = useState<AppInterfaceMode>(detectInitialMode);
  const { user, isAuthenticated, logout } = useEnterpriseAuth();

  function switchMode(nextMode: AppInterfaceMode) {
    setMode(nextMode);
    if (typeof window !== 'undefined') {
      const targetPath = nextMode === 'mobile' ? '/mobile' : '/admin';
      window.history.replaceState({}, '', targetPath);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <nav className="h-16 border-b border-slate-200 bg-white px-4 sm:px-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-slate-900 text-amber-400 flex items-center justify-center font-bold text-sm">
            MQ
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900 leading-none">MAS Q TRADING</p>
            <p className="text-xs text-slate-500 mt-0.5 hidden sm:block">
              Used Mobile Purchase Management System
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="inline-flex rounded-lg bg-slate-100 p-1 border border-slate-200">
            <button
              type="button"
              onClick={() => switchMode('admin')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                mode === 'admin'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutDashboard className="h-3.5 w-3.5" />
              <span>Admin Web</span>
            </button>
            <button
              type="button"
              onClick={() => switchMode('mobile')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                mode === 'mobile'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              <span>Employee Mobile</span>
            </button>
          </div>

          {isAuthenticated && user && (
            <div className="flex items-center gap-2">
              <span className="hidden md:inline text-xs font-medium text-slate-700">
                {user.fullName} · <span className="font-mono text-slate-500">{user.roles[0]}</span>
              </span>
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          )}
        </div>
      </nav>

      {!isAuthenticated ? (
        <EnterpriseAuthScreen />
      ) : mode === 'admin' ? (
        <AdminApp />
      ) : (
        <MobileApp />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FirebaseAuthProvider>
        <EnterpriseAuthProvider>
          <AppShell />
        </EnterpriseAuthProvider>
      </FirebaseAuthProvider>
    </ErrorBoundary>
  );
}
