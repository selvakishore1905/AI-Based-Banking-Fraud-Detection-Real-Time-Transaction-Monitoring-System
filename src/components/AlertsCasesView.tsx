import { useEffect, useState, type FormEvent } from 'react';
import { Check, FolderPlus, MessageSquarePlus } from 'lucide-react';
import { apiRequest } from '../api.ts';
import type { FraudAlertRecord, InvestigationCaseRecord, InvestigationNoteRecord } from '../types.ts';
import { formatShortTime, formatUsd } from './StatusText.tsx';

export function FraudAlertsView({
  token,
  liveTick,
  onNavigateInvestigations,
}: {
  token: string;
  liveTick: number;
  onNavigateInvestigations: () => void;
}) {
  const [alerts, setAlerts] = useState<FraudAlertRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState('');

  async function loadAlerts() {
    const qs = statusFilter ? `?status=${statusFilter}` : '';
    const res = await apiRequest<{ alerts: FraudAlertRecord[] }>(`/api/alerts${qs}`, { token });
    setAlerts(res.alerts);
    setLoading(false);
  }

  useEffect(() => {
    loadAlerts();
  }, [token, statusFilter, liveTick]);

  async function updateAlertStatus(id: number, status: 'UNREAD' | 'REVIEWED' | 'RESOLVED') {
    await apiRequest(`/api/alerts/${id}/status`, {
      method: 'PATCH',
      token,
      body: { status },
    });
    await loadAlerts();
  }

  async function escalateToCase(txId: number) {
    try {
      const res = await apiRequest<{ caseNumber: string }>('/api/cases', {
        method: 'POST',
        token,
        body: { transactionId: txId },
      });
      setFeedback(`Created investigation ${res.caseNumber}.`);
      onNavigateInvestigations();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Investigation case already exists for this transaction.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900">Fraud Alert Queue</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time notifications triggered by medium, high, and critical risk detections
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-indigo-50 rounded-lg">
          {[
            { label: 'All', val: '' },
            { label: 'Unread', val: 'UNREAD' },
            { label: 'Reviewed', val: 'REVIEWED' },
            { label: 'Resolved', val: 'RESOLVED' },
          ].map((tab) => (
            <button
              key={tab.label}
              type="button"
              onClick={() => setStatusFilter(tab.val)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                statusFilter === tab.val ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:text-indigo-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div className="px-4 py-2.5 bg-indigo-600 text-white rounded-xl text-xs">{feedback}</div>
      )}

      <div className="bg-white border border-indigo-100 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-2.5 px-4 font-medium">Alert Details</th>
                <th className="py-2.5 px-4 font-medium">Customer & Ref</th>
                <th className="py-2.5 px-4 font-medium">Severity</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                <th className="py-2.5 px-4 font-medium">Created</th>
                <th className="py-2.5 px-4 font-medium text-right">Workflow Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    Loading alerts...
                  </td>
                </tr>
              ) : alerts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    No alerts in this queue.
                  </td>
                </tr>
              ) : (
                alerts.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{a.title}</div>
                      <div className="text-slate-500 mt-0.5">{a.summary}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{a.customer_name}</div>
                      <div className="font-mono text-slate-500">{a.reference_code}</div>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-semibold ${
                          a.severity === 'CRITICAL' || a.severity === 'HIGH'
                            ? 'text-red-700'
                            : a.severity === 'MEDIUM'
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                        }`}
                      >
                        {a.severity}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-700">{a.status}</td>
                    <td className="py-3 px-4 font-mono text-slate-500 whitespace-nowrap">
                      {formatShortTime(a.created_at)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {a.status === 'UNREAD' && (
                          <button
                            type="button"
                            onClick={() => updateAlertStatus(a.id, 'REVIEWED')}
                            className="px-2.5 py-1 text-xs font-medium border border-slate-200 rounded hover:bg-slate-100 text-slate-700 cursor-pointer"
                          >
                            Mark Reviewed
                          </button>
                        )}
                        {a.status !== 'RESOLVED' && (
                          <button
                            type="button"
                            onClick={() => updateAlertStatus(a.id, 'RESOLVED')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-emerald-200 bg-emerald-50 text-emerald-800 rounded hover:bg-emerald-100 cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                            Resolve
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => escalateToCase(a.transaction_id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-indigo-600 text-white rounded hover:bg-indigo-700 cursor-pointer"
                        >
                          <FolderPlus className="w-3 h-3" />
                          Case
                        </button>
                      </div>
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

export function InvestigationsView({ token, liveTick }: { token: string; liveTick: number }) {
  const [cases, setCases] = useState<InvestigationCaseRecord[]>([]);
  const [selectedCase, setSelectedCase] = useState<InvestigationCaseRecord | null>(null);
  const [notes, setNotes] = useState<InvestigationNoteRecord[]>([]);
  const [noteInput, setNoteInput] = useState('');
  const [resolutionInput, setResolutionInput] = useState('');
  const [loading, setLoading] = useState(true);

  async function loadCases() {
    const res = await apiRequest<{ cases: InvestigationCaseRecord[] }>('/api/cases', { token });
    setCases(res.cases);
    if (res.cases.length > 0) {
      const target = selectedCase ? res.cases.find((c) => c.id === selectedCase.id) ?? res.cases[0] : res.cases[0];
      setSelectedCase(target);
      setResolutionInput(target.resolution_summary ?? '');
    }
    setLoading(false);
  }

  async function loadNotes(caseId: number) {
    const res = await apiRequest<{ notes: InvestigationNoteRecord[] }>(`/api/cases/${caseId}/notes`, { token });
    setNotes(res.notes);
  }

  useEffect(() => {
    loadCases();
  }, [token, liveTick]);

  useEffect(() => {
    if (selectedCase) {
      loadNotes(selectedCase.id);
      setResolutionInput(selectedCase.resolution_summary ?? '');
    }
  }, [selectedCase?.id]);

  async function handleStatusChange(status: InvestigationCaseRecord['status']) {
    if (!selectedCase) return;
    await apiRequest(`/api/cases/${selectedCase.id}`, {
      method: 'PATCH',
      token,
      body: { status, resolutionSummary: resolutionInput || null },
    });
    await loadCases();
    await loadNotes(selectedCase.id);
  }

  async function handleAddNote(e: FormEvent) {
    e.preventDefault();
    if (!selectedCase || !noteInput.trim()) return;
    await apiRequest(`/api/cases/${selectedCase.id}/notes`, {
      method: 'POST',
      token,
      body: { noteText: noteInput.trim() },
    });
    setNoteInput('');
    await loadNotes(selectedCase.id);
    await loadCases();
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-semibold text-slate-900">Fraud Investigation & Case Management</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Review flagged transactions, record analyst evidence notes, and issue final fraud dispositions
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Case Queue */}
        <div className="lg:col-span-5 bg-white border border-indigo-100 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-indigo-100 bg-indigo-50/40 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-900">Active & Historical Cases</span>
            <span className="font-mono tabular-nums text-indigo-700">{cases.length} cases</span>
          </div>
          <div className="divide-y divide-slate-100 max-h-[600px] overflow-y-auto">
            {loading ? (
              <div className="p-6 text-center text-xs text-slate-500">Loading cases...</div>
            ) : cases.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">No investigation cases opened yet.</div>
            ) : (
              cases.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedCase(c)}
                  className={`w-full text-left p-4 transition-colors cursor-pointer ${
                    selectedCase?.id === c.id ? 'bg-indigo-50' : 'hover:bg-indigo-50/40'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-semibold text-slate-900">{c.case_number}</span>
                    <span
                      className={`font-medium ${
                        c.status === 'CONFIRMED_FRAUD'
                          ? 'text-red-700'
                          : c.status === 'FALSE_POSITIVE'
                            ? 'text-emerald-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {c.status.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="mt-1 text-xs font-medium text-slate-800">
                    {c.customer_name} · {formatUsd(c.amount ?? 0)}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    {c.reference_code} · Score {c.risk_score}/100 · {c.note_count ?? 0} notes
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Case Workspace */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          {selectedCase ? (
            <>
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <div className="font-mono text-xs text-slate-500">
                    {selectedCase.case_number} · Priority {selectedCase.priority}
                  </div>
                  <h3 className="font-display text-lg font-semibold text-slate-900 mt-0.5">
                    {selectedCase.customer_name} — {formatUsd(selectedCase.amount ?? 0)} ({selectedCase.tx_type})
                  </h3>
                  <div className="text-xs text-slate-500 mt-1">
                    Ref {selectedCase.reference_code} · Origin {selectedCase.location_city},{' '}
                    {selectedCase.location_country} · Device {selectedCase.device_id}
                  </div>
                </div>
                <div className="text-xs font-mono tabular-nums font-semibold text-red-700 whitespace-nowrap">
                  Risk {selectedCase.risk_score}/100
                </div>
              </div>

              <div className="space-y-3">
                <label className="block text-xs font-semibold text-slate-800">
                  Resolution Summary & Analyst Disposition
                </label>
                <textarea
                  rows={2}
                  value={resolutionInput}
                  onChange={(e) => setResolutionInput(e.target.value)}
                  placeholder="Document customer verification result, block rationale, or false-positive confirmation..."
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleStatusChange('INVESTIGATING')}
                    className="px-3 py-1.5 text-xs font-medium bg-blue-50 text-blue-800 border border-blue-200 rounded-lg hover:bg-blue-100 cursor-pointer"
                  >
                    Mark Investigating
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStatusChange('CONFIRMED_FRAUD')}
                    className="px-3 py-1.5 text-xs font-medium bg-red-600 text-white rounded-lg hover:bg-red-700 cursor-pointer"
                  >
                    Confirm Fraud (Block Tx)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStatusChange('FALSE_POSITIVE')}
                    className="px-3 py-1.5 text-xs font-medium bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 cursor-pointer"
                  >
                    Mark False Positive (Approve)
                  </button>
                </div>
              </div>

              <div className="border-t border-slate-100 pt-4 space-y-3">
                <div className="text-xs font-semibold text-slate-900">Investigation Notes & Timeline</div>
                <form onSubmit={handleAddNote} className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder="Add analyst note to case history..."
                    className="flex-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-indigo-600 to-blue-600 rounded-lg hover:from-indigo-700 hover:to-blue-700 cursor-pointer whitespace-nowrap"
                  >
                    <MessageSquarePlus className="w-3.5 h-3.5" />
                    Add Note
                  </button>
                </form>

                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg max-h-60 overflow-y-auto">
                  {notes.length === 0 ? (
                    <div className="p-4 text-xs text-slate-500">No notes added yet.</div>
                  ) : (
                    notes.map((n) => (
                      <div key={n.id} className="p-3 text-xs">
                        <div className="flex items-center justify-between text-slate-500">
                          <span className="font-medium text-slate-900">{n.author_name}</span>
                          <span className="font-mono">{formatShortTime(n.created_at)}</span>
                        </div>
                        <p className="mt-1 text-slate-700">{n.note_text}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="py-12 text-center text-xs text-slate-500">Select a case from the left queue to inspect.</div>
          )}
        </div>
      </div>
    </div>
  );
}
