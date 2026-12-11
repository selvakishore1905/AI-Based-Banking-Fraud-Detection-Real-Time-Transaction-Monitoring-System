import { useEffect, useState, type FormEvent } from 'react';
import { Activity, Cpu, Lock, ShieldCheck, UserPlus } from 'lucide-react';
import { apiRequest } from '../api.ts';
import type { AuthUser } from '../types.ts';

interface BootstrapStatus {
  adminClaimed: boolean;
  hasEnvPasscode: boolean;
  adminEmailHint: string | null;
}

interface LoginViewProps {
  onAuthenticated: (token: string, user: AuthUser) => void;
}

export function LoginView({ onAuthenticated }: LoginViewProps) {
  const [bootstrap, setBootstrap] = useState<BootstrapStatus | null>(null);
  const [mode, setMode] = useState<'login' | 'setup-admin' | 'register-customer'>('login');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('+1-312-555-0148');
  const [homeCity, setHomeCity] = useState('Chicago');
  const [homeCountry, setHomeCountry] = useState('US');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiRequest<BootstrapStatus>('/api/auth/bootstrap-status')
      .then((data) => {
        setBootstrap(data);
        if (!data.adminClaimed && !data.hasEnvPasscode) {
          setMode('setup-admin');
          setEmail('admin@sentinelbank.demo');
          setFullName('Security Administrator');
        } else if (data.adminEmailHint) {
          setEmail(data.adminEmailHint);
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to check system initialization status.');
      });
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'setup-admin') {
        const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/setup-admin', {
          method: 'POST',
          body: { email, fullName, password },
        });
        onAuthenticated(res.token, res.user);
      } else if (mode === 'register-customer') {
        const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/register-customer', {
          method: 'POST',
          body: { email, fullName, password, phone, homeCity, homeCountry },
        });
        onAuthenticated(res.token, res.user);
      } else {
        const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
          method: 'POST',
          body: { email, password },
        });
        onAuthenticated(res.token, res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  }

  const showSetupAdminTab = bootstrap && !bootstrap.adminClaimed && !bootstrap.hasEnvPasscode;

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-50 via-slate-50 to-cyan-50 flex flex-col justify-center py-10 px-6">
      <div className="max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-6 bg-gradient-to-br from-indigo-950 via-blue-900 to-cyan-900 text-white rounded-2xl p-8 flex flex-col justify-between space-y-8">
          <div className="space-y-6">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-400 to-indigo-500 text-white flex items-center justify-center shadow-sm">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <span className="font-display text-xl font-bold tracking-tight">SentinelBank</span>
            </div>

            <div className="space-y-3">
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight leading-tight text-balance">
                AI-Based Banking Fraud Detection & Real-Time Monitoring
              </h1>
              <p className="text-sm text-indigo-100 leading-relaxed">
                Security operations platform combining configurable banking heuristics, Isolation Forest anomaly
                scoring, live WebSocket transaction streaming, and analyst case management.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-white/15 text-xs">
            <div className="bg-white/10 rounded-xl p-3.5 space-y-1.5">
              <div className="flex items-center gap-2 font-semibold text-cyan-200">
                <Cpu className="w-4 h-4" />
                Hybrid Detection Engine
              </div>
              <p className="text-indigo-100/90 leading-relaxed">
                Scores velocity bursts, cross-border distance, new devices, and ML isolation depth in real time.
              </p>
            </div>
            <div className="bg-white/10 rounded-xl p-3.5 space-y-1.5">
              <div className="flex items-center gap-2 font-semibold text-emerald-200">
                <Activity className="w-4 h-4" />
                Live Streaming & Triage
              </div>
              <p className="text-indigo-100/90 leading-relaxed">
                Simulated banking ledger with instant fraud alerts, analyst notes, and BCrypt + JWT protection.
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 flex items-center">
          <div className="bg-white border border-indigo-100 rounded-2xl p-6 sm:p-8 w-full shadow-xs">
            <div className="flex items-center gap-1 p-1 bg-indigo-50/80 rounded-xl mb-6">
              {showSetupAdminTab && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('setup-admin');
                    setError('');
                  }}
                  className={`flex-1 px-3 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    mode === 'setup-admin'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-indigo-700'
                  }`}
                >
                  Initialize Admin
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`flex-1 px-3 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'login' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:text-indigo-700'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register-customer');
                  setEmail('');
                  setFullName('');
                  setError('');
                }}
                className={`flex-1 px-3 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'register-customer'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-indigo-700'
                }`}
              >
                Customer Sign Up
              </button>
            </div>

            {mode === 'setup-admin' && (
              <div className="mb-5 pb-4 border-b border-slate-100">
                <h2 className="font-display text-lg font-semibold text-slate-900">Claim Primary Admin Account</h2>
                <p className="text-xs text-slate-600 mt-1">
                  First-run security setup: choose your administrator password (hashed via BCrypt on the server).
                </p>
              </div>
            )}

            {mode === 'login' && (
              <div className="mb-5 pb-4 border-b border-slate-100">
                <h2 className="font-display text-lg font-semibold text-slate-900">Sign In to Workspace</h2>
                <p className="text-xs text-slate-600 mt-1">
                  Access the Admin Risk Operations Console or your Customer Banking Portal.
                </p>
              </div>
            )}

            {mode === 'register-customer' && (
              <div className="mb-5 pb-4 border-b border-slate-100">
                <h2 className="font-display text-lg font-semibold text-slate-900">Open Simulated Customer Account</h2>
                <p className="text-xs text-slate-600 mt-1">
                  Creates a customer profile and an active checking account funded with $10,000.00 in demo USD.
                </p>
              </div>
            )}

            {error && (
              <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {(mode === 'setup-admin' || mode === 'register-customer') && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Full Name</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g., Priya Narayanan"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-transparent"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@sentinelbank.demo"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-transparent"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-transparent"
                />
              </div>

              {mode === 'register-customer' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">Phone</label>
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">Home City</label>
                    <input
                      type="text"
                      required
                      value={homeCity}
                      onChange={(e) => setHomeCity(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">Country (ISO-2)</label>
                    <input
                      type="text"
                      required
                      maxLength={2}
                      value={homeCountry}
                      onChange={(e) => setHomeCountry(e.target.value.toUpperCase())}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg uppercase focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-all cursor-pointer"
              >
                {mode === 'register-customer' ? <UserPlus className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                <span>
                  {loading
                    ? 'Processing...'
                    : mode === 'setup-admin'
                      ? 'Initialize Admin & Enter Console'
                      : mode === 'register-customer'
                        ? 'Create Customer Account'
                        : 'Sign In'}
                </span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
