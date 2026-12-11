import { useEffect, useState, type FormEvent } from 'react';
import { Bar, Line } from 'react-chartjs-2';
import { Download, Save } from 'lucide-react';
import { apiRequest, downloadAuthenticatedCsv } from '../api.ts';
import type { AuditLogRecord, FraudRuleRecord } from '../types.ts';
import { formatShortTime, formatUsd } from './StatusText.tsx';

export function ReportsView({ token }: { token: string }) {
  const [analytics, setAnalytics] = useState<{
    dailySeries: { day: string; totalCount: number; suspiciousCount: number; totalAmount: number }[];
    ruleCounts: Record<string, number>;
  } | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    apiRequest<{
      dailySeries: { day: string; totalCount: number; suspiciousCount: number; totalAmount: number }[];
      ruleCounts: Record<string, number>;
    }>('/api/dashboard/analytics', { token }).then(setAnalytics);
  }, [token]);

  async function handleExportCsv() {
    setExporting(true);
    try {
      await downloadAuthenticatedCsv(
        '/api/reports/transactions.csv',
        'sentinelbank_transactions_report.csv',
        token
      );
    } finally {
      setExporting(false);
    }
  }

  const volumeData = {
    labels: analytics?.dailySeries.map((d) => d.day) ?? [],
    datasets: [
      {
        label: 'Daily Volume (USD)',
        data: analytics?.dailySeries.map((d) => d.totalAmount) ?? [],
        borderColor: '#0891b2',
        backgroundColor: 'rgba(8, 145, 178, 0.14)',
        pointBackgroundColor: '#4f46e5',
        borderWidth: 2.5,
        tension: 0.3,
      },
    ],
  };

  const ruleEntries = Object.entries(analytics?.ruleCounts ?? {});
  const barPalette = ['#4f46e5', '#0d9488', '#f59e0b', '#e11d48', '#7c3aed'];
  const rulesBarData = {
    labels: ruleEntries.map(([k]) => k),
    datasets: [
      {
        label: 'Triggered Count',
        data: ruleEntries.map(([, v]) => v),
        backgroundColor: ruleEntries.map((_, i) => barPalette[i % barPalette.length]),
        borderRadius: 5,
      },
    ],
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">Reports & Analytics</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Historical volume trends, rule hit distributions, and compliance CSV exports
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          disabled={exporting}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-indigo-600 to-blue-600 rounded-lg hover:from-indigo-700 hover:to-blue-700 cursor-pointer whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          {exporting ? 'Exporting...' : 'Export Transactions CSV'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-indigo-100 rounded-xl p-5">
          <h3 className="font-display text-sm font-semibold text-slate-900 mb-3">Transaction Dollar Volume Trend</h3>
          <div className="h-64">
            <Line
              data={volumeData}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                scales: { y: { beginAtZero: true }, x: { grid: { display: false } } },
              }}
            />
          </div>
        </div>

        <div className="bg-white border border-indigo-100 rounded-xl p-5">
          <h3 className="font-display text-sm font-semibold text-slate-900 mb-3">Fraud Rule Hit Frequency</h3>
          <div className="h-64">
            <Bar
              data={rulesBarData}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                scales: { y: { beginAtZero: true, ticks: { precision: 0 } }, x: { grid: { display: false } } },
              }}
            />
          </div>
        </div>
      </div>

      <div className="bg-white border border-indigo-100 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-indigo-100 bg-indigo-50/40 text-xs font-semibold text-slate-900">
          Daily Ledger Summary
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-2.5 px-4 font-medium">Date</th>
                <th className="py-2.5 px-4 font-medium text-right">Transactions</th>
                <th className="py-2.5 px-4 font-medium text-right">Suspicious</th>
                <th className="py-2.5 px-4 font-medium text-right">Total Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(analytics?.dailySeries ?? []).map((d) => (
                <tr key={d.day} className="hover:bg-indigo-50/30">
                  <td className="py-2.5 px-4 font-mono text-slate-900">{d.day}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{d.totalCount}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-700 font-semibold">
                    {d.suspiciousCount}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-indigo-700">
                    {formatUsd(d.totalAmount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function SettingsAuditView({ token }: { token: string }) {
  const [tab, setTab] = useState<'rules' | 'audit' | 'architecture'>('rules');
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [rules, setRules] = useState<FraudRuleRecord[]>([]);
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [savedMsg, setSavedMsg] = useState('');

  async function loadAll() {
    const [setRes, logRes] = await Promise.all([
      apiRequest<{ settings: Record<string, string>; rules: FraudRuleRecord[] }>('/api/settings', { token }),
      apiRequest<{ logs: AuditLogRecord[] }>('/api/audit-logs', { token }),
    ]);
    setSettings(setRes.settings);
    setRules(setRes.rules);
    setLogs(logRes.logs);
  }

  useEffect(() => {
    loadAll();
  }, [token]);

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    setSavedMsg('');
    await apiRequest('/api/settings', {
      method: 'PATCH',
      token,
      body: { settings },
    });
    setSavedMsg('Demo thresholds and stream settings updated.');
    await loadAll();
  }

  async function handleUpdateRule(rule: FraudRuleRecord) {
    setSavedMsg('');
    await apiRequest(`/api/rules/${rule.id}`, {
      method: 'PATCH',
      token,
      body: {
        thresholdValue: rule.threshold_value,
        weightScore: rule.weight_score,
        enabled: Boolean(rule.enabled),
      },
    });
    setSavedMsg(`Updated rule ${rule.rule_key}.`);
    await loadAll();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">System Settings, Audit Logs & Docs</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Configure demo fraud thresholds, review immutable admin audit logs, and inspect schema specifications
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-indigo-50 rounded-lg">
          {[
            { id: 'rules', label: 'Rules & Thresholds' },
            { id: 'audit', label: 'Audit Logs' },
            { id: 'architecture', label: 'Schema & API Docs' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as 'rules' | 'audit' | 'architecture')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                tab === t.id ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:text-indigo-700'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {savedMsg && <div className="px-4 py-2.5 bg-indigo-600 text-white rounded-xl text-xs">{savedMsg}</div>}

      {tab === 'rules' && (
        <div className="space-y-6">
          <form onSubmit={handleSaveSettings} className="bg-white border border-indigo-100 rounded-xl p-5 space-y-4">
            <div className="font-display text-sm font-semibold text-slate-900">
              Configurable Demo Risk Thresholds & Engine Blend
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
              <div>
                <label className="block text-slate-600 mb-1">Low Risk Max</label>
                <input
                  type="number"
                  value={settings.low_risk_max ?? '39'}
                  onChange={(e) => setSettings({ ...settings, low_risk_max: e.target.value })}
                  className="w-full px-3 py-2 font-mono bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Medium Risk Max</label>
                <input
                  type="number"
                  value={settings.medium_risk_max ?? '69'}
                  onChange={(e) => setSettings({ ...settings, medium_risk_max: e.target.value })}
                  className="w-full px-3 py-2 font-mono bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Auto-Block Min</label>
                <input
                  type="number"
                  value={settings.auto_block_threshold ?? '88'}
                  onChange={(e) => setSettings({ ...settings, auto_block_threshold: e.target.value })}
                  className="w-full px-3 py-2 font-mono bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Rule Weight Ratio</label>
                <input
                  type="number"
                  step="0.05"
                  value={settings.rule_weight_ratio ?? '0.45'}
                  onChange={(e) => setSettings({ ...settings, rule_weight_ratio: e.target.value })}
                  className="w-full px-3 py-2 font-mono bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">ML Weight Ratio</label>
                <input
                  type="number"
                  step="0.05"
                  value={settings.ml_weight_ratio ?? '0.55'}
                  onChange={(e) => setSettings({ ...settings, ml_weight_ratio: e.target.value })}
                  className="w-full px-3 py-2 font-mono bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Stream Interval (ms)</label>
                <input
                  type="number"
                  step="500"
                  min="3000"
                  value={settings.live_stream_interval_ms ?? '6500'}
                  onChange={(e) => setSettings({ ...settings, live_stream_interval_ms: e.target.value })}
                  className="w-full px-3 py-2 font-mono bg-white border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-indigo-600 to-blue-600 rounded-lg hover:from-indigo-700 hover:to-blue-700 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Save Thresholds
              </button>
            </div>
          </form>

          <div className="bg-white border border-indigo-100 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-indigo-100 bg-indigo-50/40 font-display text-sm font-semibold text-slate-900">
              Configurable Fraud Detection Rules
            </div>
            <div className="divide-y divide-slate-100">
              {rules.map((r, idx) => (
                <div key={r.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs">
                  <div className="max-w-xl">
                    <div className="font-semibold text-slate-900">
                      {r.rule_name} <span className="font-mono text-indigo-600">({r.rule_key})</span>
                    </div>
                    <div className="text-slate-600 mt-0.5">{r.description}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-1.5">
                      <span className="text-slate-500">Threshold:</span>
                      <input
                        type="number"
                        value={r.threshold_value}
                        onChange={(e) => {
                          const next = [...rules];
                          next[idx] = { ...r, threshold_value: Number(e.target.value) };
                          setRules(next);
                        }}
                        className="w-24 px-2 py-1 font-mono border border-slate-300 rounded"
                      />
                    </label>
                    <label className="flex items-center gap-1.5">
                      <span className="text-slate-500">Weight:</span>
                      <input
                        type="number"
                        value={r.weight_score}
                        onChange={(e) => {
                          const next = [...rules];
                          next[idx] = { ...r, weight_score: Number(e.target.value) };
                          setRules(next);
                        }}
                        className="w-16 px-2 py-1 font-mono border border-slate-300 rounded"
                      />
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(r.enabled)}
                        onChange={(e) => {
                          const next = [...rules];
                          next[idx] = { ...r, enabled: e.target.checked ? 1 : 0 };
                          setRules(next);
                        }}
                      />
                      <span>Enabled</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => handleUpdateRule(r)}
                      className="px-3 py-1.5 font-semibold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded cursor-pointer"
                    >
                      Apply
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="bg-white border border-indigo-100 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-2.5 px-4 font-medium">Timestamp</th>
                  <th className="py-2.5 px-4 font-medium">Actor</th>
                  <th className="py-2.5 px-4 font-medium">Action</th>
                  <th className="py-2.5 px-4 font-medium">Entity</th>
                  <th className="py-2.5 px-4 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((l) => (
                  <tr key={l.id} className="hover:bg-indigo-50/30">
                    <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap">
                      {formatShortTime(l.created_at)}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-slate-900">{l.actor_email}</div>
                      <div className="text-indigo-600">{l.actor_role}</div>
                    </td>
                    <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">{l.action}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-700">
                      {l.entity_type} #{l.entity_id ?? '—'}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-500 max-w-md truncate">{l.details_json}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'architecture' && (
        <div className="bg-white border border-indigo-100 rounded-xl p-6 space-y-5 text-xs">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">10-Table Relational Schema</h3>
            <p className="text-slate-600 mt-1">
              Implemented in SQLite (<span className="font-mono">data/bank_fraud_detection.db</span>) with foreign keys,
              indexes, and parameterized queries:
            </p>
            <div className="mt-3 grid grid-cols-2 sm:grid-cols-5 gap-2 font-mono">
              {[
                'users',
                'customers',
                'bank_accounts',
                'transactions',
                'fraud_rules',
                'fraud_predictions',
                'fraud_alerts',
                'investigation_cases',
                'investigation_notes',
                'audit_logs',
              ].map((tbl) => (
                <div key={tbl} className="px-3 py-2 bg-indigo-50/60 border border-indigo-100 rounded-lg text-indigo-800">
                  {tbl}
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-100 pt-4">
            <h3 className="font-display text-sm font-semibold text-slate-900">REST & WebSocket Endpoints</h3>
            <div className="mt-2 grid grid-cols-1 md:grid-cols-2 gap-2 font-mono text-[11px] text-slate-700">
              <div>POST /api/auth/login · /register-customer · /setup-admin</div>
              <div>GET  /api/dashboard/analytics</div>
              <div>GET/POST /api/customers · /api/accounts</div>
              <div>GET/POST /api/transactions · /simulate-attack</div>
              <div>GET  /api/fraud/results · /model-metrics</div>
              <div>GET/PATCH /api/alerts · /api/cases</div>
              <div>GET  /api/reports/transactions.csv</div>
              <div>WS   /ws?token=JWT (transaction:new, alert:new, case:new)</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
