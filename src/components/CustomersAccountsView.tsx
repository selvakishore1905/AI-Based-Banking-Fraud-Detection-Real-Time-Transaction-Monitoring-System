import { useEffect, useState, type FormEvent } from 'react';
import { Lock, Plus, Search, Unlock } from 'lucide-react';
import { apiRequest } from '../api.ts';
import type { BankAccountRecord, CustomerRecord } from '../types.ts';
import { formatShortTime, formatUsd } from './StatusText.tsx';

export function CustomersView({ token }: { token: string }) {
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Form fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+1-415-555-0190');
  const [homeCity, setHomeCity] = useState('Seattle');
  const [homeCountry, setHomeCountry] = useState('US');
  const [accountType, setAccountType] = useState<'CHECKING' | 'SAVINGS' | 'CORPORATE'>('CHECKING');
  const [initialDeposit, setInitialDeposit] = useState('15000');

  async function loadCustomers() {
    try {
      const res = await apiRequest<{ customers: CustomerRecord[] }>('/api/customers', { token });
      setCustomers(res.customers);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load customers.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCustomers();
  }, [token]);

  async function handleCreateCustomer(e: FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/customers', {
        method: 'POST',
        token,
        body: {
          fullName,
          email,
          phone,
          homeCity,
          homeCountry,
          accountType,
          initialDeposit: Number(initialDeposit),
        },
      });
      setShowCreate(false);
      setFullName('');
      setEmail('');
      await loadCustomers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create customer.');
    }
  }

  async function handleUpdateTier(id: number, kycStatus: string, riskTier: string) {
    await apiRequest(`/api/customers/${id}`, {
      method: 'PATCH',
      token,
      body: { kycStatus, riskTier },
    });
    await loadCustomers();
  }

  const filtered = customers.filter((c) => {
    const q = search.toLowerCase();
    return (
      !q ||
      c.full_name.toLowerCase().includes(q) ||
      c.email.toLowerCase().includes(q) ||
      c.home_city.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900">Customer Profiles & KYC</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Simulated customer identities, home jurisdictions, trusted devices, and risk classifications
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-indigo-600 to-blue-600 rounded-lg hover:from-indigo-700 hover:to-blue-700 transition-all cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          New Customer Profile
        </button>
      </div>

      {error && (
        <div className="px-4 py-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">{error}</div>
      )}

      {showCreate && (
        <form onSubmit={handleCreateCustomer} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="font-display text-sm font-semibold text-slate-900">Create Simulated Customer & Initial Account</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Home City</label>
              <input
                type="text"
                required
                value={homeCity}
                onChange={(e) => setHomeCity(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Home Country (ISO-2)</label>
              <input
                type="text"
                required
                maxLength={2}
                value={homeCountry}
                onChange={(e) => setHomeCountry(e.target.value.toUpperCase())}
                className="w-full px-3 py-2 text-xs uppercase bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Account Type</label>
                <select
                  value={accountType}
                  onChange={(e) => setAccountType(e.target.value as 'CHECKING' | 'SAVINGS' | 'CORPORATE')}
                  className="w-full px-2 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  <option value="CHECKING">Checking</option>
                  <option value="SAVINGS">Savings</option>
                  <option value="CORPORATE">Corporate</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Deposit ($)</label>
                <input
                  type="number"
                  min="0"
                  value={initialDeposit}
                  onChange={(e) => setInitialDeposit(e.target.value)}
                  className="w-full px-2 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-indigo-600 to-blue-600 rounded-lg hover:from-indigo-700 hover:to-blue-700 cursor-pointer"
            >
              Save Customer
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-indigo-100 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="relative max-w-xs w-full">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by name, email, or city..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">{filtered.length} profiles</div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-2.5 px-4 font-medium">Customer</th>
                <th className="py-2.5 px-4 font-medium">Jurisdiction</th>
                <th className="py-2.5 px-4 font-medium text-right">Accounts</th>
                <th className="py-2.5 px-4 font-medium text-right">Total Balance</th>
                <th className="py-2.5 px-4 font-medium text-right">Avg Spend</th>
                <th className="py-2.5 px-4 font-medium">KYC Status</th>
                <th className="py-2.5 px-4 font-medium">Risk Tier</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    Loading customers...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    No matching customers found.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-slate-900">{c.full_name}</div>
                      <div className="text-slate-500">{c.email}</div>
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">
                      {c.home_city}, {c.home_country}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {c.account_count ?? 0}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                      {formatUsd(c.total_balance ?? 0)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                      {formatUsd(c.avg_tx_amount)}
                    </td>
                    <td className="py-2.5 px-4">
                      <select
                        value={c.kyc_status}
                        onChange={(e) => handleUpdateTier(c.id, e.target.value, c.risk_tier)}
                        className="px-2 py-1 text-xs bg-white border border-slate-200 rounded"
                      >
                        <option value="VERIFIED">VERIFIED</option>
                        <option value="PENDING">PENDING</option>
                        <option value="RESTRICTED">RESTRICTED</option>
                      </select>
                    </td>
                    <td className="py-2.5 px-4">
                      <select
                        value={c.risk_tier}
                        onChange={(e) => handleUpdateTier(c.id, c.kyc_status, e.target.value)}
                        className={`px-2 py-1 text-xs bg-white border border-slate-200 rounded font-medium ${
                          c.risk_tier === 'HIGH'
                            ? 'text-red-700'
                            : c.risk_tier === 'MEDIUM'
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                        }`}
                      >
                        <option value="LOW">LOW</option>
                        <option value="MEDIUM">MEDIUM</option>
                        <option value="HIGH">HIGH</option>
                      </select>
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

export function AccountsView({ token }: { token: string }) {
  const [accounts, setAccounts] = useState<BankAccountRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [customerId, setCustomerId] = useState<number>(0);
  const [accountType, setAccountType] = useState<'CHECKING' | 'SAVINGS' | 'CORPORATE'>('CHECKING');
  const [initialBalance, setInitialBalance] = useState('10000');
  const [loading, setLoading] = useState(true);

  async function loadAll() {
    const [accRes, custRes] = await Promise.all([
      apiRequest<{ accounts: BankAccountRecord[] }>('/api/accounts', { token }),
      apiRequest<{ customers: CustomerRecord[] }>('/api/customers', { token }),
    ]);
    setAccounts(accRes.accounts);
    setCustomers(custRes.customers);
    if (custRes.customers.length > 0 && customerId === 0) {
      setCustomerId(custRes.customers[0].id);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadAll();
  }, [token]);

  async function handleCreateAccount(e: FormEvent) {
    e.preventDefault();
    await apiRequest('/api/accounts', {
      method: 'POST',
      token,
      body: { customerId, accountType, initialBalance: Number(initialBalance) },
    });
    setShowCreate(false);
    await loadAll();
  }

  async function toggleFreeze(acc: BankAccountRecord) {
    const nextStatus = acc.status === 'ACTIVE' ? 'FROZEN' : 'ACTIVE';
    await apiRequest(`/api/accounts/${acc.id}/status`, {
      method: 'PATCH',
      token,
      body: { status: nextStatus },
    });
    await loadAll();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900">Bank Account Ledger</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage simulated checking, savings, and corporate accounts, balances, and protective account freezes
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-indigo-600 to-blue-600 rounded-lg hover:from-indigo-700 hover:to-blue-700 transition-all cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          Generate Demo Account
        </button>
      </div>

      {showCreate && (
        <form onSubmit={handleCreateAccount} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="font-display text-sm font-semibold text-slate-900">Open New Simulated Account</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Customer</label>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name} ({c.email})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Account Type</label>
              <select
                value={accountType}
                onChange={(e) => setAccountType(e.target.value as 'CHECKING' | 'SAVINGS' | 'CORPORATE')}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="CHECKING">Checking</option>
                <option value="SAVINGS">Savings</option>
                <option value="CORPORATE">Corporate</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Initial Balance (USD)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={initialBalance}
                onChange={(e) => setInitialBalance(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-3 py-1.5 text-xs text-slate-600 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-indigo-600 to-blue-600 rounded-lg cursor-pointer"
            >
              Create Account
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-indigo-100 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-2.5 px-4 font-medium">Account Number</th>
                <th className="py-2.5 px-4 font-medium">Owner</th>
                <th className="py-2.5 px-4 font-medium">Type</th>
                <th className="py-2.5 px-4 font-medium text-right">Simulated Balance</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                <th className="py-2.5 px-4 font-medium">Opened</th>
                <th className="py-2.5 px-4 font-medium text-right">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    Loading accounts...
                  </td>
                </tr>
              ) : (
                accounts.map((acc) => (
                  <tr key={acc.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono font-medium text-slate-900">{acc.account_number}</td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-slate-900">{acc.customer_name}</div>
                      <div className="text-slate-500">{acc.home_country}</div>
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">{acc.account_type}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatUsd(acc.balance)}
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`font-medium ${
                          acc.status === 'ACTIVE' ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {acc.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-500">{formatShortTime(acc.created_at)}</td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => toggleFreeze(acc)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-slate-200 rounded-md hover:bg-slate-100 text-slate-700 cursor-pointer"
                      >
                        {acc.status === 'ACTIVE' ? (
                          <>
                            <Lock className="w-3 h-3" /> Freeze
                          </>
                        ) : (
                          <>
                            <Unlock className="w-3 h-3" /> Unfreeze
                          </>
                        )}
                      </button>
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
