import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Briefcase,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { apiRequest } from './api.ts';
import { AdminDashboardView } from './components/AdminDashboardView.tsx';
import { FraudAlertsView, InvestigationsView } from './components/AlertsCasesView.tsx';
import { AccountsView, CustomersView } from './components/CustomersAccountsView.tsx';
import { CustomerPortalView } from './components/CustomerPortalView.tsx';
import { FraudDetectionView } from './components/FraudDetectionView.tsx';
import { LiveMonitorView } from './components/LiveMonitorView.tsx';
import { LoginView } from './components/LoginView.tsx';
import { ReportsView, SettingsAuditView } from './components/ReportsSettingsView.tsx';
import { TransactionsView } from './components/TransactionsView.tsx';
import type { AuthUser, NavPage, TransactionRecord } from './types.ts';

interface NavItem {
  id: NavPage;
  label: string;
  icon: typeof LayoutDashboard;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'admin-dashboard', label: 'Admin Dashboard', icon: LayoutDashboard, adminOnly: true },
  { id: 'live-monitor', label: 'Live Monitoring', icon: Activity, adminOnly: true },
  { id: 'fraud-alerts', label: 'Fraud Alerts', icon: Bell, adminOnly: true },
  { id: 'investigations', label: 'Investigations', icon: Briefcase, adminOnly: true },
  { id: 'fraud-detection', label: 'AI/ML Detection', icon: ShieldAlert, adminOnly: true },
  { id: 'transactions', label: 'Transactions', icon: CreditCard },
  { id: 'customers', label: 'Customers', icon: Users, adminOnly: true },
  { id: 'accounts', label: 'Bank Accounts', icon: CreditCard, adminOnly: true },
  { id: 'customer-dashboard', label: 'Customer Portal', icon: UserCheck },
  { id: 'reports', label: 'Reports & CSV', icon: BarChart3, adminOnly: true },
  { id: 'settings', label: 'Settings & Audit', icon: Settings, adminOnly: true },
];

export default function App() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [page, setPage] = useState<NavPage>('admin-dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [wsConnected, setWsConnected] = useState(false);
  const [liveStreamEnabled, setLiveStreamEnabled] = useState(true);
  const [liveFeed, setLiveFeed] = useState<TransactionRecord[]>([]);
  const [liveTick, setLiveTick] = useState(0);
  const [unreadAlertCount, setUnreadAlertCount] = useState(0);
  const wsRef = useRef<WebSocket | null>(null);

  function handleAuthenticated(newToken: string, newUser: AuthUser) {
    setToken(newToken);
    setUser(newUser);
    setPage(newUser.role === 'ADMIN' ? 'admin-dashboard' : 'customer-dashboard');
  }

  function handleLogout() {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setToken(null);
    setUser(null);
    setWsConnected(false);
    setLiveFeed([]);
  }

  useEffect(() => {
    if (!token || !user) return;

    apiRequest<{ transactions: TransactionRecord[] }>('/api/transactions', { token })
      .then((res) => setLiveFeed(res.transactions.slice(0, 35)))
      .catch(() => {});

    if (user.role === 'ADMIN') {
      apiRequest<{ alerts: unknown[] }>('/api/alerts?status=UNREAD', { token })
        .then((res) => setUnreadAlertCount(res.alerts.length))
        .catch(() => {});
    }
  }, [token, user, liveTick]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    function connect() {
      if (cancelled || !token) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws?token=${encodeURIComponent(token)}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!cancelled) setWsConnected(true);
      };

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data) as { event: string; payload: unknown };
          if (parsed.event === 'stream:status') {
            const status = parsed.payload as { liveStreamEnabled?: boolean };
            if (typeof status.liveStreamEnabled === 'boolean') {
              setLiveStreamEnabled(status.liveStreamEnabled);
            }
          } else if (parsed.event === 'transaction:new') {
            const tx = parsed.payload as TransactionRecord;
            setLiveFeed((prev) => {
              if (prev.some((item) => item.id === tx.id)) return prev;
              return [tx, ...prev].slice(0, 40);
            });
            setLiveTick((t) => t + 1);
          } else if (parsed.event === 'alert:new') {
            setUnreadAlertCount((c) => c + 1);
            setLiveTick((t) => t + 1);
          } else if (parsed.event === 'case:new') {
            setLiveTick((t) => t + 1);
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (!cancelled) {
          setWsConnected(false);
          reconnectTimer = setTimeout(connect, 3000);
        }
      };
    }

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (wsRef.current) wsRef.current.close();
    };
  }, [token]);

  async function handleToggleStream(next: boolean) {
    if (!token) return;
    const res = await apiRequest<{ liveStreamEnabled: boolean }>('/api/stream/toggle', {
      method: 'POST',
      token,
      body: { enabled: next },
    });
    setLiveStreamEnabled(res.liveStreamEnabled);
  }

  if (!token || !user) {
    return <LoginView onAuthenticated={handleAuthenticated} />;
  }

  const visibleNav = NAV_ITEMS.filter((item) => {
    if (user.role === 'CUSTOMER') {
      return !item.adminOnly;
    }
    return true;
  });

  const activeNavItem = visibleNav.find((n) => n.id === page) ?? visibleNav[0];

  return (
    <div className="min-h-screen bg-[#f4f7fb] text-slate-900 flex">
      {/* Desktop Deep Indigo Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-gradient-to-b from-slate-950 via-indigo-950 to-slate-900 text-slate-100 sticky top-0 h-screen">
        <div className="h-16 px-5 border-b border-white/10 flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-400 to-indigo-500 text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap">
            SentinelBank
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = page === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setPage(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-gradient-to-r from-indigo-600 to-blue-600 text-white shadow-xs'
                    : 'text-indigo-200/80 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-cyan-200' : ''}`} />
                  <span>{item.label}</span>
                </span>
                {item.id === 'fraud-alerts' && unreadAlertCount > 0 && (
                  <span
                    className={`font-mono tabular-nums text-[11px] font-semibold ${
                      active ? 'text-amber-200' : 'text-rose-400'
                    }`}
                  >
                    {unreadAlertCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="text-xs">
            <div className="font-semibold text-white truncate">{user.fullName}</div>
            <div className="text-indigo-200/75 truncate">
              {user.email} · {user.role}
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-indigo-100 bg-white/10 hover:bg-white/20 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-64 max-w-xs bg-gradient-to-b from-slate-950 via-indigo-950 to-slate-900 text-white h-full flex flex-col z-10">
            <div className="h-16 px-4 border-b border-white/10 flex items-center justify-between">
              <span className="font-display text-base font-bold">SentinelBank</span>
              <button type="button" onClick={() => setMobileMenuOpen(false)} className="p-1.5 text-indigo-200">
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                const active = page === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setPage(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium cursor-pointer ${
                      active
                        ? 'bg-gradient-to-r from-indigo-600 to-blue-600 text-white'
                        : 'text-indigo-200 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-white/10">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-white/10 rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white/95 backdrop-blur-xs border-b border-indigo-100 px-4 sm:px-6 flex items-center justify-between gap-8 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 text-slate-600 hover:text-indigo-700"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-xs sm:text-sm text-slate-500 truncate whitespace-nowrap">
              <span className="text-indigo-700 font-semibold">SentinelBank</span>
              <span className="mx-2 text-slate-300">/</span>
              <span className="text-slate-900 font-medium">{activeNavItem.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            {user.role === 'ADMIN' && (
              <button
                type="button"
                onClick={() => setPage('fraud-alerts')}
                className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 hover:text-rose-800 cursor-pointer whitespace-nowrap"
              >
                <Bell className="w-3.5 h-3.5" />
                <span>{unreadAlertCount} Unread Alerts</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setPage(user.role === 'ADMIN' ? 'transactions' : 'customer-dashboard')}
              className="px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 rounded-lg transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              {user.role === 'ADMIN' ? 'Simulate Transaction' : 'New Transfer'}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {page === 'admin-dashboard' && user.role === 'ADMIN' && (
            <AdminDashboardView token={token} onNavigate={setPage} liveTick={liveTick} />
          )}
          {page === 'customer-dashboard' && (
            <CustomerPortalView token={token} isAdmin={user.role === 'ADMIN'} liveTick={liveTick} />
          )}
          {page === 'customers' && user.role === 'ADMIN' && <CustomersView token={token} />}
          {page === 'accounts' && user.role === 'ADMIN' && <AccountsView token={token} />}
          {page === 'transactions' && (
            <TransactionsView token={token} isAdmin={user.role === 'ADMIN'} liveTick={liveTick} />
          )}
          {page === 'live-monitor' && user.role === 'ADMIN' && (
            <LiveMonitorView
              token={token}
              wsConnected={wsConnected}
              liveStreamEnabled={liveStreamEnabled}
              liveFeed={liveFeed}
              onToggleStream={handleToggleStream}
              onRefreshData={() => setLiveTick((t) => t + 1)}
            />
          )}
          {page === 'fraud-detection' && user.role === 'ADMIN' && (
            <FraudDetectionView token={token} liveTick={liveTick} />
          )}
          {page === 'fraud-alerts' && user.role === 'ADMIN' && (
            <FraudAlertsView
              token={token}
              liveTick={liveTick}
              onNavigateInvestigations={() => setPage('investigations')}
            />
          )}
          {page === 'investigations' && user.role === 'ADMIN' && (
            <InvestigationsView token={token} liveTick={liveTick} />
          )}
          {page === 'reports' && user.role === 'ADMIN' && <ReportsView token={token} />}
          {page === 'settings' && user.role === 'ADMIN' && <SettingsAuditView token={token} />}
        </main>
      </div>
    </div>
  );
}
