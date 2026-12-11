import { useEffect, useState, type FormEvent } from 'react';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, ShieldAlert, Wallet } from 'lucide-react';
import { apiRequest } from '../api.ts';
import type { BankAccountRecord, CustomerRecord, FraudAlertRecord, TransactionRecord } from '../types.ts';
import { formatShortTime, formatUsd, RiskLevelLabel, TxStatusLabel } from './StatusText.tsx';

interface PortalPayload {
  customer: CustomerRecord;
  accounts: BankAccountRecord[];
  transactions: TransactionRecord[];
  alerts: FraudAlertRecord[];
}

export function CustomerPortalView({
  token,
  isAdmin,
  liveTick,
}: {
  token: string;
  isAdmin: boolean;
  liveTick: number;
}) {
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | null>(null);
  const [portal, setPortal] = useState<PortalPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [accountId, setAccountId] = useState<number>(0);
  const [txType, setTxType] = useState<'DEPOSIT' | 'WITHDRAWAL' | 'TRANSFER'>('TRANSFER');
  const [amount, setAmount] = useState('450');
  const [locationCity, setLocationCity] = useState('');
  const [locationCountry, setLocationCountry] = useState('');
  const [deviceId, setDeviceId] = useState('');
  const [channel, setChannel] = useState('Mobile Banking App');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'warn'; text: string } | null>(null);

  async function loadPortal(custId?: number | null) {
    try {
      const qs = custId ? `?customerId=${custId}` : '';
      const data = await apiRequest<PortalPayload>(`/api/customer/portal${qs}`, { token });
      setPortal(data);
      if (data.accounts.length > 0 && !data.accounts.some((a) => a.id === accountId)) {
        setAccountId(data.accounts[0].id);
      }
      setLocationCity((prev) => prev || data.customer.home_city);
      setLocationCountry((prev) => prev || data.customer.home_country);
      try {
        const devs = JSON.parse(data.customer.trusted_devices) as string[];
        setDeviceId((prev) => prev || devs[0] || 'DEV-WEB-PORTAL');
      } catch {
        setDeviceId((prev) => prev || 'DEV-WEB-PORTAL');
      }
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load customer portal.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (isAdmin) {
      apiRequest<{ customers: CustomerRecord[] }>('/api/customers', { token })
        .then((res) => setCustomers(res.customers))
        .catch(() => {});
    }
  }, [isAdmin, token]);

  useEffect(() => {
    loadPortal(selectedCustomerId);
  }, [token, selectedCustomerId, liveTick]);

  async function handleTransaction(e: FormEvent) {
    e.preventDefault();
    if (!accountId) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{
        transaction: TransactionRecord;
        evaluation: { combinedRiskScore: number; riskLevel: string; recommendedStatus: string };
      }>('/api/transactions', {
        method: 'POST',
        token,
        body: {
          accountId,
          txType,
          amount: Number(amount),
          locationCity,
          locationCountry,
          deviceId,
          merchantOrChannel: channel,
        },
      });
      setFeedback({
        type: res.evaluation.riskLevel === 'LOW' ? 'ok' : 'warn',
        text: `Transaction ${res.transaction.reference_code} ${res.evaluation.recommendedStatus} — Risk Score ${res.evaluation.combinedRiskScore}/100 (${res.evaluation.riskLevel})`,
      });
      await loadPortal(selectedCustomerId);
    } catch (err) {
      setFeedback({ type: 'warn', text: err instanceof Error ? err.message : 'Transaction failed.' });
    } finally {
      setSubmitting(false);
    }
  }

  if (loading && !portal) {
    return <div className="h-64 bg-white border border-indigo-100 rounded-xl animate-pulse" />;
  }

  if (error || !portal) {
    return (
      <div className="bg-white border border-rose-200 rounded-xl p-6 text-sm text-rose-700">
        {error || 'Customer portal unavailable.'}
      </div>
    );
  }

  const totalBal = portal.accounts.reduce((acc, a) => acc + a.balance, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">
            {isAdmin ? `Customer Portal Preview: ${portal.customer.full_name}` : `Welcome, ${portal.customer.full_name}`}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {portal.customer.home_city}, {portal.customer.home_country} · KYC {portal.customer.kyc_status} · Risk Tier{' '}
            {portal.customer.risk_tier}
          </p>
        </div>

        {isAdmin && customers.length > 0 && (
          <div className="flex items-center gap-2">
            <label className="text-xs text-slate-500 whitespace-nowrap">Preview Customer:</label>
            <select
              value={selectedCustomerId ?? portal.customer.id}
              onChange={(e) => {
                const nextId = Number(e.target.value);
                setSelectedCustomerId(nextId);
                setLocationCity('');
                setLocationCountry('');
                setDeviceId('');
              }}
              className="px-3 py-2 text-xs bg-white border border-indigo-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
            >
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.full_name} ({c.home_country})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Vibrant Simulated Accounts Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-gradient-to-br from-indigo-600 via-blue-600 to-cyan-600 text-white rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-indigo-100">
            <span>Combined Simulated Balance</span>
            <Wallet className="w-4 h-4 text-cyan-200" />
          </div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-bold">{formatUsd(totalBal)}</div>
          <div className="mt-2 text-xs text-indigo-100">
            {portal.accounts.length} linked demo account(s) · Avg spend {formatUsd(portal.customer.avg_tx_amount)}
          </div>
        </div>
        {portal.accounts.map((acc) => {
          const cardAccent =
            acc.account_type === 'CORPORATE'
              ? 'border-violet-200 bg-gradient-to-br from-white to-violet-50/70'
              : acc.account_type === 'SAVINGS'
                ? 'border-teal-200 bg-gradient-to-br from-white to-teal-50/70'
                : 'border-blue-200 bg-gradient-to-br from-white to-blue-50/70';

          return (
            <div key={acc.id} className={`border rounded-xl p-5 ${cardAccent}`}>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">{acc.account_type} Account</span>
                <span className={acc.status === 'ACTIVE' ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'}>
                  {acc.status}
                </span>
              </div>
              <div className="mt-2 font-mono tabular-nums text-xl font-bold text-slate-900">
                {formatUsd(acc.balance)}
              </div>
              <div className="mt-2 font-mono text-xs text-slate-500">{acc.account_number}</div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-indigo-100 rounded-xl p-5 space-y-4">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">Initiate Simulated Transaction</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Every transaction is scored in real time by the rule engine and Isolation Forest model.
            </p>
          </div>

          {feedback && (
            <div
              className={`px-3.5 py-2.5 rounded-lg border text-xs ${
                feedback.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-amber-50 border-amber-200 text-amber-800'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <form onSubmit={handleTransaction} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Source Account</label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              >
                {portal.accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.account_type} · {acc.account_number} ({formatUsd(acc.balance)})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 bg-indigo-50 rounded-lg">
              {(['DEPOSIT', 'WITHDRAWAL', 'TRANSFER'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTxType(t)}
                  className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer flex items-center justify-center gap-1 ${
                    txType === t ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:text-indigo-700'
                  }`}
                >
                  {t === 'DEPOSIT' && <ArrowDownLeft className="w-3.5 h-3.5" />}
                  {t === 'WITHDRAWAL' && <ArrowUpRight className="w-3.5 h-3.5" />}
                  {t === 'TRANSFER' && <ArrowLeftRight className="w-3.5 h-3.5" />}
                  {t.charAt(0) + t.slice(1).toLowerCase()}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3">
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
                  <option>Mobile Banking App</option>
                  <option>Online Banking Portal</option>
                  <option>ACH Wire Transfer</option>
                  <option>International SWIFT Gateway</option>
                  <option>ATM Cash Withdrawal</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
                <input
                  type="text"
                  value={locationCity}
                  onChange={(e) => setLocationCity(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Country</label>
                <input
                  type="text"
                  maxLength={2}
                  value={locationCountry}
                  onChange={(e) => setLocationCountry(e.target.value.toUpperCase())}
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
            </div>

            <button
              type="submit"
              disabled={submitting || portal.accounts.length === 0}
              className="w-full py-2.5 px-4 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 disabled:opacity-60 text-white text-xs font-semibold rounded-lg transition-all cursor-pointer"
            >
              {submitting ? 'Scoring & Executing...' : `Submit Simulated ${txType.toLowerCase()}`}
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-indigo-100 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-indigo-100 bg-indigo-50/40">
              <h3 className="font-display text-sm font-semibold text-slate-900">Personal Transaction History</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="py-2.5 px-4 font-medium">Ref & Type</th>
                    <th className="py-2.5 px-4 font-medium text-right">Amount</th>
                    <th className="py-2.5 px-4 font-medium">Location</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                    <th className="py-2.5 px-4 font-medium">Risk</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {portal.transactions.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500">
                        No transactions yet. Submit a simulated transaction on the left.
                      </td>
                    </tr>
                  ) : (
                    portal.transactions.map((tx) => (
                      <tr key={tx.id} className="hover:bg-indigo-50/30">
                        <td className="py-2.5 px-4">
                          <div className="font-mono font-medium text-slate-900">{tx.reference_code}</div>
                          <div className="text-slate-500">
                            {tx.tx_type} · {formatShortTime(tx.created_at)}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatUsd(tx.amount)}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600">
                          {tx.location_city}, {tx.location_country}
                        </td>
                        <td className="py-2.5 px-4">
                          <TxStatusLabel status={tx.status} />
                        </td>
                        <td className="py-2.5 px-4">
                          <RiskLevelLabel level={tx.risk_level} score={tx.risk_score} />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {portal.alerts.length > 0 && (
            <div className="bg-white border border-amber-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <ShieldAlert className="w-4 h-4 text-amber-600" />
                Account Security Notifications
              </div>
              <div className="divide-y divide-slate-100">
                {portal.alerts.slice(0, 4).map((a) => (
                  <div key={a.id} className="py-2.5 flex items-center justify-between gap-4 text-xs">
                    <div>
                      <div className="font-medium text-slate-900">{a.title}</div>
                      <div className="text-slate-500">{a.summary}</div>
                    </div>
                    <span className="font-mono text-slate-500 whitespace-nowrap">{formatShortTime(a.created_at)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
