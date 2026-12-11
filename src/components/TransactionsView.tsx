import { useEffect, useState, type FormEvent } from 'react';
import { Eye, Plus, Search, ShieldAlert, X, Zap } from 'lucide-react';
import { apiRequest } from '../api.ts';
import type { BankAccountRecord, FeatureContribution, TransactionRecord } from '../types.ts';
import { formatShortTime, formatUsd, RiskLevelLabel, TxStatusLabel } from './StatusText.tsx';

export function TransactionsView({
  token,
  isAdmin,
  liveTick,
}: {
  token: string;
  isAdmin: boolean;
  liveTick: number;
}) {
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [accounts, setAccounts] = useState<BankAccountRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [riskFilter, setRiskFilter] = useState('');
  const [search, setSearch] = useState('');
  const [selectedTx, setSelectedTx] = useState<TransactionRecord | null>(null);
  const [showNewTx, setShowNewTx] = useState(false);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState('');

  // Form
  const [accountId, setAccountId] = useState<number>(0);
  const [txType, setTxType] = useState<'DEPOSIT' | 'WITHDRAWAL' | 'TRANSFER'>('TRANSFER');
  const [amount, setAmount] = useState('1250');
  const [city, setCity] = useState('New York');
  const [country, setCountry] = useState('US');
  const [deviceId, setDeviceId] = useState('DEV-WEB-PORTAL');
  const [channel, setChannel] = useState('ACH Wire Transfer');

  async function loadTransactions() {
    const params = new URLSearchParams();
    if (statusFilter) params.set('status', statusFilter);
    if (riskFilter) params.set('riskLevel', riskFilter);
    if (search.trim()) params.set('q', search.trim());

    const [txRes, accRes] = await Promise.all([
      apiRequest<{ transactions: TransactionRecord[] }>(`/api/transactions?${params.toString()}`, { token }),
      apiRequest<{ accounts: BankAccountRecord[] }>('/api/accounts', { token }),
    ]);
    setTransactions(txRes.transactions);
    setAccounts(accRes.accounts);
    if (accRes.accounts.length > 0 && accountId === 0) {
      setAccountId(accRes.accounts[0].id);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadTransactions();
  }, [token, statusFilter, riskFilter, liveTick]);

  async function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    await loadTransactions();
  }

  async function handleCreateTx(e: FormEvent) {
    e.preventDefault();
    setFeedback('');
    try {
      const res = await apiRequest<{ transaction: TransactionRecord }>('/api/transactions', {
        method: 'POST',
        token,
        body: {
          accountId,
          txType,
          amount: Number(amount),
          locationCity: city,
          locationCountry: country,
          deviceId,
          merchantOrChannel: channel,
        },
      });
      setShowNewTx(false);
      setFeedback(
        `Processed ${res.transaction.reference_code}: ${res.transaction.status} (${res.transaction.risk_score}/100 ${res.transaction.risk_level})`
      );
      await loadTransactions();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Transaction failed.');
    }
  }

  async function handleSimulateAttack(scenario: 'HIGH_VALUE_FOREIGN' | 'VELOCITY_BURST') {
    setFeedback('');
    try {
      const res = await apiRequest<{ simulatedCount: number }>('/api/transactions/simulate-attack', {
        method: 'POST',
        token,
        body: { scenario },
      });
      setFeedback(`Injected ${res.simulatedCount} simulated anomalous transaction(s) into pipeline.`);
      await loadTransactions();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Simulation failed.');
    }
  }

  async function openCaseForTx(txId: number) {
    try {
      const res = await apiRequest<{ caseNumber: string }>('/api/cases', {
        method: 'POST',
        token,
        body: { transactionId: txId },
      });
      setFeedback(`Opened investigation ${res.caseNumber} for transaction.`);
      await loadTransactions();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Could not open case.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900">Transaction Ledger & Simulator</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Inspect deposits, withdrawals, transfers, or inject simulated fraud patterns to test detection
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => handleSimulateAttack('HIGH_VALUE_FOREIGN')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 cursor-pointer whitespace-nowrap"
              >
                <Zap className="w-3.5 h-3.5" />
                Simulate Foreign High-Value
              </button>
              <button
                type="button"
                onClick={() => handleSimulateAttack('VELOCITY_BURST')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-800 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 cursor-pointer whitespace-nowrap"
              >
                <Zap className="w-3.5 h-3.5" />
                Simulate Velocity Burst
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setShowNewTx((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-indigo-600 to-blue-600 rounded-lg hover:from-indigo-700 hover:to-blue-700 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New Transaction
          </button>
        </div>
      </div>

      {feedback && (
        <div className="px-4 py-2.5 bg-indigo-600 text-white rounded-xl text-xs flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="text-indigo-100 hover:text-white cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {showNewTx && (
        <form onSubmit={handleCreateTx} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="font-display text-sm font-semibold text-slate-900">Execute Simulated Banking Transaction</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Account</label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              >
                {accounts
                  .filter((a) => a.status === 'ACTIVE')
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.customer_name} · {a.account_number} ({formatUsd(a.balance)})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Type</label>
              <select
                value={txType}
                onChange={(e) => setTxType(e.target.value as 'DEPOSIT' | 'WITHDRAWAL' | 'TRANSFER')}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="TRANSFER">TRANSFER</option>
                <option value="DEPOSIT">DEPOSIT</option>
                <option value="WITHDRAWAL">WITHDRAWAL</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Amount (USD)</label>
              <input
                type="number"
                step="0.01"
                min="1"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Channel</label>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option>ACH Wire Transfer</option>
                <option>International SWIFT Gateway</option>
                <option>Mobile Banking App</option>
                <option>Merchant POS Terminal</option>
                <option>ATM Cash Withdrawal</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Country (ISO-2)</label>
              <input
                type="text"
                maxLength={2}
                value={country}
                onChange={(e) => setCountry(e.target.value.toUpperCase())}
                className="w-full px-3 py-2 text-xs uppercase bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Device ID</label>
              <input
                type="text"
                value={deviceId}
                onChange={(e) => setDeviceId(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex items-end gap-2">
              <button
                type="submit"
                className="w-full py-2 px-4 text-xs font-semibold text-white bg-gradient-to-r from-indigo-600 to-blue-600 rounded-lg hover:from-indigo-700 hover:to-blue-700 cursor-pointer"
              >
                Submit & Score
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Filter Toolbar */}
      <div className="bg-white border border-indigo-100 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 flex-1 min-w-[220px] max-w-md">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search reference, customer, account, city..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
            <button
              type="submit"
              className="px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg cursor-pointer"
            >
              Search
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
            >
              <option value="">All Statuses</option>
              <option value="APPROVED">Approved</option>
              <option value="FLAGGED">Flagged</option>
              <option value="UNDER_REVIEW">Under Review</option>
              <option value="BLOCKED">Blocked</option>
            </select>
            <select
              value={riskFilter}
              onChange={(e) => setRiskFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
            >
              <option value="">All Risk Levels</option>
              <option value="LOW">Low Risk</option>
              <option value="MEDIUM">Medium Risk</option>
              <option value="HIGH">High Risk</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-2.5 px-4 font-medium">Reference & Time</th>
                <th className="py-2.5 px-4 font-medium">Customer & Account</th>
                <th className="py-2.5 px-4 font-medium">Type & Channel</th>
                <th className="py-2.5 px-4 font-medium text-right">Amount</th>
                <th className="py-2.5 px-4 font-medium">Origin & Device</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                <th className="py-2.5 px-4 font-medium">Risk Score</th>
                <th className="py-2.5 px-4 font-medium text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    Loading transactions...
                  </td>
                </tr>
              ) : transactions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    No transactions match the selected filters.
                  </td>
                </tr>
              ) : (
                transactions.map((tx) => (
                  <tr
                    key={tx.id}
                    className={
                      tx.risk_level === 'HIGH'
                        ? 'bg-rose-50/40 hover:bg-rose-50/70'
                        : tx.risk_level === 'MEDIUM'
                          ? 'bg-amber-50/30 hover:bg-amber-50/60'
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
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatUsd(tx.amount)}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="text-slate-800">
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
                      <button
                        type="button"
                        onClick={() => setSelectedTx(tx)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded hover:bg-indigo-100 cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        Details
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Inspection Modal */}
      {selectedTx && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <div className="font-mono text-xs text-slate-500">{selectedTx.reference_code}</div>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  {selectedTx.customer_name} · {formatUsd(selectedTx.amount)} ({selectedTx.tx_type})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTx(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div>
                <div className="text-slate-500">Status</div>
                <div className="mt-1">
                  <TxStatusLabel status={selectedTx.status} />
                </div>
              </div>
              <div>
                <div className="text-slate-500">Combined Score</div>
                <div className="mt-1">
                  <RiskLevelLabel level={selectedTx.risk_level} score={selectedTx.risk_score} />
                </div>
              </div>
              <div>
                <div className="text-slate-500">Rule Engine Score</div>
                <div className="mt-1 font-mono tabular-nums font-semibold text-slate-900">
                  {selectedTx.rule_score ?? 0}/100
                </div>
              </div>
              <div>
                <div className="text-slate-500">Isolation Forest Prob.</div>
                <div className="mt-1 font-mono tabular-nums font-semibold text-slate-900">
                  {((selectedTx.ml_probability ?? 0) * 100).toFixed(1)}%
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-900">Triggered Fraud Rules</div>
              <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3">
                {(() => {
                  try {
                    const rules = JSON.parse(selectedTx.triggered_rules_json ?? '[]') as string[];
                    return rules.length > 0 ? rules.join(' · ') : 'No static rules triggered.';
                  } catch {
                    return 'None';
                  }
                })()}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-900">ML Feature Contributions</div>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {(() => {
                  try {
                    const feats = JSON.parse(selectedTx.feature_contributions_json ?? '[]') as FeatureContribution[];
                    return feats.map((f, i) => (
                      <div key={i} className="px-3 py-2 flex items-center justify-between gap-4 text-xs">
                        <div>
                          <div className="font-medium text-slate-800">{f.feature}</div>
                          {f.value && <div className="text-slate-500">{f.value}</div>}
                        </div>
                        <span className="font-mono tabular-nums font-semibold text-slate-900">
                          +{(f.contribution * 100).toFixed(0)} pts
                        </span>
                      </div>
                    ));
                  } catch {
                    return <div className="p-3 text-xs text-slate-500">Feature breakdown unavailable.</div>;
                  }
                })()}
              </div>
            </div>

            <div className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-3">
              {selectedTx.disclaimer_note ||
                'Risk predictions represent statistical anomalies and require analyst investigation before confirming actual fraud.'}
            </div>

            {isAdmin && (
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    openCaseForTx(selectedTx.id);
                    setSelectedTx(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-indigo-600 to-blue-600 rounded-lg hover:from-indigo-700 hover:to-blue-700 cursor-pointer"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Escalate to Investigation Case
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
