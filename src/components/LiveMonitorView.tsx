import { Pause, Play, ShieldAlert, Zap } from 'lucide-react';
import { useState } from 'react';
import { apiRequest } from '../api.ts';
import type { TransactionRecord } from '../types.ts';
import { formatShortTime, formatUsd, RiskLevelLabel, TxStatusLabel } from './StatusText.tsx';

export function LiveMonitorView({
  token,
  wsConnected,
  liveStreamEnabled,
  liveFeed,
  onToggleStream,
  onRefreshData,
}: {
  token: string;
  wsConnected: boolean;
  liveStreamEnabled: boolean;
  liveFeed: TransactionRecord[];
  onToggleStream: (next: boolean) => void;
  onRefreshData: () => void;
}) {
  const [notice, setNotice] = useState('');

  async function triggerBurst() {
    setNotice('');
    try {
      await apiRequest('/api/transactions/simulate-attack', {
        method: 'POST',
        token,
        body: { scenario: 'HIGH_VALUE_FOREIGN' },
      });
      setNotice('Injected simulated anomalous transaction onto live WebSocket stream.');
      onRefreshData();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to trigger test transaction.');
    }
  }

  async function escalateTx(txId: number) {
    try {
      const res = await apiRequest<{ caseNumber: string }>('/api/cases', {
        method: 'POST',
        token,
        body: { transactionId: txId },
      });
      setNotice(`Escalated to ${res.caseNumber}.`);
      onRefreshData();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Case already exists or could not be created.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">Real-Time Transaction Monitoring</h2>
          <div className="mt-1 flex items-center gap-2 text-xs text-slate-600">
            <span
              className={`w-2 h-2 rounded-full ${wsConnected ? 'bg-emerald-500' : 'bg-rose-500'}`}
              aria-hidden="true"
            />
            <span className={wsConnected ? 'text-emerald-700 font-medium' : 'text-rose-700 font-medium'}>
              {wsConnected ? 'WebSocket Connected' : 'Reconnecting WebSocket...'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-indigo-700 font-medium">
              {liveStreamEnabled ? 'Simulated Traffic Active' : 'Traffic Stream Paused'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={triggerBurst}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100 cursor-pointer whitespace-nowrap"
          >
            <Zap className="w-3.5 h-3.5 text-amber-600" />
            Inject Anomaly Event
          </button>
          <button
            type="button"
            onClick={() => onToggleStream(!liveStreamEnabled)}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer whitespace-nowrap ${
              liveStreamEnabled
                ? 'bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700'
                : 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700'
            }`}
          >
            {liveStreamEnabled ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {liveStreamEnabled ? 'Pause Stream' : 'Resume Stream'}
          </button>
        </div>
      </div>

      {notice && <div className="px-4 py-2.5 bg-indigo-600 text-white rounded-xl text-xs">{notice}</div>}

      <div className="bg-white border border-indigo-100 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-indigo-100 bg-indigo-50/40 flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-900">Live Scoring Feed (Newest First)</span>
          <span className="font-mono tabular-nums text-indigo-700 font-medium">{liveFeed.length} recent events</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-2.5 px-4 font-medium">Reference & Timestamp</th>
                <th className="py-2.5 px-4 font-medium">Customer</th>
                <th className="py-2.5 px-4 font-medium">Type & Channel</th>
                <th className="py-2.5 px-4 font-medium text-right">Amount</th>
                <th className="py-2.5 px-4 font-medium">Location & Device</th>
                <th className="py-2.5 px-4 font-medium">Decision</th>
                <th className="py-2.5 px-4 font-medium">Risk Assessment</th>
                <th className="py-2.5 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {liveFeed.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500">
                    Waiting for incoming transactions on the live WebSocket channel...
                  </td>
                </tr>
              ) : (
                liveFeed.map((tx) => (
                  <tr
                    key={`${tx.id}-${tx.reference_code}`}
                    className={
                      tx.risk_level === 'HIGH'
                        ? 'bg-rose-50/60 hover:bg-rose-50'
                        : tx.risk_level === 'MEDIUM'
                          ? 'bg-amber-50/45 hover:bg-amber-50/80'
                          : 'hover:bg-indigo-50/30'
                    }
                  >
                    <td className="py-2.5 px-4">
                      <div className="font-mono font-semibold text-indigo-900">{tx.reference_code}</div>
                      <div className="font-mono text-slate-500">{formatShortTime(tx.created_at)}</div>
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-slate-900">{tx.customer_name}</div>
                      <div className="font-mono text-slate-500">{tx.account_number}</div>
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-slate-800">{tx.tx_type}</div>
                      <div className="text-slate-500">{tx.merchant_or_channel}</div>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                      {formatUsd(tx.amount)}
                    </td>
                    <td className="py-2.5 px-4">
                      <div>
                        {tx.location_city}, {tx.location_country}
                      </div>
                      <div className="font-mono text-slate-500">{tx.device_id}</div>
                    </td>
                    <td className="py-2.5 px-4">
                      <TxStatusLabel status={tx.status} />
                    </td>
                    <td className="py-2.5 px-4">
                      <RiskLevelLabel level={tx.risk_level} score={tx.risk_score} />
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {tx.risk_level !== 'LOW' && (
                        <button
                          type="button"
                          onClick={() => escalateTx(tx.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded hover:bg-indigo-100 cursor-pointer whitespace-nowrap"
                        >
                          <ShieldAlert className="w-3 h-3" />
                          Open Case
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
