import { useEffect, useState } from 'react';
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
} from 'chart.js';
import { Bar, Doughnut } from 'react-chartjs-2';
import { Activity, AlertTriangle, ArrowUpRight, RefreshCw, ShieldAlert, Users } from 'lucide-react';
import { apiRequest } from '../api.ts';
import type { FraudAlertRecord, ModelMetrics, NavPage } from '../types.ts';
import { formatShortTime, formatUsd } from './StatusText.tsx';

ChartJS.register(CategoryScale, LinearScale, BarElement, LineElement, PointElement, ArcElement, Tooltip, Legend);

interface DashboardAnalyticsPayload {
  totals: {
    totalCustomers: number;
    totalAccounts: number;
    totalLiquidity: number;
    totalTransactions: number;
    totalVolume: number;
    suspiciousTransactions: number;
    highRiskTransactions: number;
    unreadAlerts: number;
    activeCases: number;
  };
  riskDistribution: { level: string; count: number }[];
  dailySeries: { day: string; totalCount: number; suspiciousCount: number; totalAmount: number }[];
  ruleCounts: Record<string, number>;
  recentAlerts: FraudAlertRecord[];
  modelMetrics: ModelMetrics;
}

export function AdminDashboardView({
  token,
  onNavigate,
  liveTick,
}: {
  token: string;
  onNavigate: (page: NavPage) => void;
  liveTick: number;
}) {
  const [data, setData] = useState<DashboardAnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadAnalytics() {
    try {
      const res = await apiRequest<DashboardAnalyticsPayload>('/api/dashboard/analytics', { token });
      setData(res);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAnalytics();
  }, [token, liveTick]);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white border border-indigo-100 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-80 bg-white border border-indigo-100 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white border border-rose-200 rounded-xl p-6 text-sm text-rose-700">
        {error || 'Dashboard analytics unavailable.'}
      </div>
    );
  }

  const { totals, dailySeries, riskDistribution, ruleCounts, recentAlerts, modelMetrics } = data;
  const lowCount = riskDistribution.find((r) => r.level === 'LOW')?.count ?? 0;
  const medCount = riskDistribution.find((r) => r.level === 'MEDIUM')?.count ?? 0;
  const highCount = riskDistribution.find((r) => r.level === 'HIGH')?.count ?? 0;

  const dailyChartData = {
    labels: dailySeries.map((d) => d.day.slice(5)),
    datasets: [
      {
        label: 'Total Transactions',
        data: dailySeries.map((d) => d.totalCount),
        backgroundColor: '#4f46e5',
        hoverBackgroundColor: '#4338ca',
        borderRadius: 5,
      },
      {
        label: 'Flagged / High-Risk',
        data: dailySeries.map((d) => d.suspiciousCount),
        backgroundColor: '#e11d48',
        hoverBackgroundColor: '#be123c',
        borderRadius: 5,
      },
    ],
  };

  const riskChartData = {
    labels: ['Low Risk (0-39)', 'Medium Risk (40-69)', 'High Risk (70-100)'],
    datasets: [
      {
        data: [lowCount, medCount, highCount],
        backgroundColor: ['#10b981', '#f59e0b', '#ef4444'],
        hoverBackgroundColor: ['#059669', '#d97706', '#dc2626'],
        borderWidth: 2,
        borderColor: '#ffffff',
      },
    ],
  };

  const suspiciousRate =
    totals.totalTransactions > 0 ? ((totals.suspiciousTransactions / totals.totalTransactions) * 100).toFixed(1) : '0.0';

  const ruleColors = ['#4f46e5', '#0d9488', '#d97706', '#e11d48', '#7c3aed'];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">Security Operations Overview</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Simulated transaction monitoring · Isolation Forest ({modelMetrics.modelVersion}) · Real-time metrics
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={loadAnalytics}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-indigo-700 bg-white border border-indigo-200 rounded-lg hover:bg-indigo-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => onNavigate('live-monitor')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-indigo-600 to-blue-600 rounded-lg hover:from-indigo-700 hover:to-blue-700 transition-all cursor-pointer whitespace-nowrap"
          >
            Open Live Monitor
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 4 Colourful KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-gradient-to-br from-indigo-600 to-blue-700 text-white rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-indigo-100">Customers & Accounts</span>
            <span className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center">
              <Users className="w-4 h-4 text-white" />
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono tabular-nums text-2xl font-bold">{totals.totalCustomers}</span>
            <span className="text-xs text-indigo-100">
              customers · <span className="font-mono tabular-nums">{totals.totalAccounts}</span> accounts
            </span>
          </div>
          <div className="mt-2 text-xs text-indigo-100 font-mono tabular-nums">
            {formatUsd(totals.totalLiquidity)} simulated balance
          </div>
        </div>

        <div className="bg-gradient-to-br from-teal-600 to-emerald-700 text-white rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-teal-100">Monitored Volume</span>
            <span className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center">
              <Activity className="w-4 h-4 text-white" />
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono tabular-nums text-2xl font-bold">{totals.totalTransactions}</span>
            <span className="text-xs text-teal-100">transactions</span>
          </div>
          <div className="mt-2 text-xs text-teal-100 font-mono tabular-nums">
            {formatUsd(totals.totalVolume)} total processed
          </div>
        </div>

        <div className="bg-gradient-to-br from-amber-500 to-orange-600 text-white rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-amber-50">Suspicious & Flagged</span>
            <span className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center">
              <AlertTriangle className="w-4 h-4 text-white" />
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono tabular-nums text-2xl font-bold">{totals.suspiciousTransactions}</span>
            <span className="text-xs text-amber-50 font-mono tabular-nums">({suspiciousRate}% rate)</span>
          </div>
          <div className="mt-2 text-xs text-amber-50">
            <span className="font-mono tabular-nums font-semibold">{totals.highRiskTransactions}</span> high-risk
            detections
          </div>
        </div>

        <div className="bg-gradient-to-br from-rose-600 to-pink-700 text-white rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-rose-100">Active Alerts & Cases</span>
            <span className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center">
              <ShieldAlert className="w-4 h-4 text-white" />
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono tabular-nums text-2xl font-bold">{totals.unreadAlerts}</span>
            <span className="text-xs text-rose-100">unread alerts</span>
          </div>
          <div className="mt-2 text-xs text-rose-100">
            <span className="font-mono tabular-nums font-semibold">{totals.activeCases}</span> open investigation cases
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white border border-indigo-100 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900">Daily Transaction & Anomaly Volume</h3>
              <p className="text-xs text-slate-500">Comparison of all simulated traffic against flagged anomalies</p>
            </div>
          </div>
          <div className="h-64">
            <Bar
              data={dailyChartData}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { position: 'top', align: 'end', labels: { boxWidth: 10, font: { size: 11 } } } },
                scales: {
                  y: { beginAtZero: true, ticks: { precision: 0, font: { size: 11 } }, grid: { color: '#f1f5f9' } },
                  x: { ticks: { font: { size: 11 } }, grid: { display: false } },
                },
              }}
            />
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-indigo-100 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">Risk Tier Distribution</h3>
            <p className="text-xs text-slate-500">Hybrid rule + ML score breakdown</p>
          </div>
          <div className="h-48 my-3 flex items-center justify-center">
            <Doughnut
              data={riskChartData}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                cutout: '64%',
                plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 11 } } } },
              }}
            />
          </div>
          <div className="pt-3 border-t border-slate-100 grid grid-cols-3 gap-2 text-center text-xs">
            <div className="bg-emerald-50 rounded-lg py-1.5">
              <div className="font-mono tabular-nums font-semibold text-emerald-700">{lowCount}</div>
              <div className="text-emerald-700/80">Low</div>
            </div>
            <div className="bg-amber-50 rounded-lg py-1.5">
              <div className="font-mono tabular-nums font-semibold text-amber-700">{medCount}</div>
              <div className="text-amber-700/80">Medium</div>
            </div>
            <div className="bg-rose-50 rounded-lg py-1.5">
              <div className="font-mono tabular-nums font-semibold text-rose-700">{highCount}</div>
              <div className="text-rose-700/80">High</div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Grid: Recent Alerts + Rule & ML Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-indigo-100 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-indigo-100 flex items-center justify-between bg-indigo-50/40">
            <h3 className="font-display text-sm font-semibold text-slate-900">Recent Fraud Alerts</h3>
            <button
              type="button"
              onClick={() => onNavigate('fraud-alerts')}
              className="text-xs font-semibold text-indigo-600 hover:underline cursor-pointer"
            >
              Manage all alerts
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-2.5 px-4 font-medium">Alert</th>
                  <th className="py-2.5 px-4 font-medium">Customer</th>
                  <th className="py-2.5 px-4 font-medium">Severity</th>
                  <th className="py-2.5 px-4 font-medium text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentAlerts.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-500">
                      No fraud alerts recorded yet.
                    </td>
                  </tr>
                ) : (
                  recentAlerts.map((alert) => (
                    <tr key={alert.id} className="hover:bg-indigo-50/30">
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900">{alert.title}</div>
                        <div className="text-slate-500 truncate max-w-xs">{alert.summary}</div>
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">{alert.customer_name}</td>
                      <td className="py-2.5 px-4">
                        <span
                          className={`font-semibold ${
                            alert.severity === 'CRITICAL' || alert.severity === 'HIGH'
                              ? 'text-rose-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {alert.severity} · {alert.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {formatShortTime(alert.created_at)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-indigo-100 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900">ML & Rule Trigger Breakdown</h3>
              <p className="text-xs text-slate-500">
                Validation metrics on {modelMetrics.validationSamples} synthetic samples
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('fraud-detection')}
              className="text-xs font-semibold text-indigo-600 hover:underline cursor-pointer"
            >
              Inspect ML
            </button>
          </div>

          <div className="grid grid-cols-4 gap-2 py-3 border-y border-slate-100 text-center">
            <div className="bg-indigo-50/70 rounded-lg py-2">
              <div className="font-mono tabular-nums text-sm font-bold text-indigo-700">
                {(modelMetrics.accuracy * 100).toFixed(1)}%
              </div>
              <div className="text-[11px] text-indigo-700/80">Accuracy</div>
            </div>
            <div className="bg-teal-50/70 rounded-lg py-2">
              <div className="font-mono tabular-nums text-sm font-bold text-teal-700">
                {(modelMetrics.precision * 100).toFixed(1)}%
              </div>
              <div className="text-[11px] text-teal-700/80">Precision</div>
            </div>
            <div className="bg-violet-50/70 rounded-lg py-2">
              <div className="font-mono tabular-nums text-sm font-bold text-violet-700">
                {(modelMetrics.recall * 100).toFixed(1)}%
              </div>
              <div className="text-[11px] text-violet-700/80">Recall</div>
            </div>
            <div className="bg-blue-50/70 rounded-lg py-2">
              <div className="font-mono tabular-nums text-sm font-bold text-blue-700">
                {(modelMetrics.f1Score * 100).toFixed(1)}%
              </div>
              <div className="text-[11px] text-blue-700/80">F1 Score</div>
            </div>
          </div>

          <div className="space-y-3">
            {Object.entries(ruleCounts).length === 0 ? (
              <div className="text-xs text-slate-500">No rules triggered yet.</div>
            ) : (
              Object.entries(ruleCounts)
                .sort((a, b) => b[1] - a[1])
                .map(([ruleKey, count], idx) => {
                  const maxHits = Math.max(...Object.values(ruleCounts), 1);
                  const pct = Math.round((count / maxHits) * 100);
                  return (
                    <div key={ruleKey} className="space-y-1 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-slate-700">{ruleKey}</span>
                        <span className="font-mono tabular-nums font-semibold text-slate-900">{count} hits</span>
                      </div>
                      <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${pct}%`, backgroundColor: ruleColors[idx % ruleColors.length] }}
                        />
                      </div>
                    </div>
                  );
                })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
