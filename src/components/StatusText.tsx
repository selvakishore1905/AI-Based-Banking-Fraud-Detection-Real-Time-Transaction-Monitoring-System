import { AlertTriangle, CheckCircle2, Clock, ShieldAlert } from 'lucide-react';

export function RiskLevelLabel({ level, score }: { level: 'LOW' | 'MEDIUM' | 'HIGH'; score?: number }) {
  const styles =
    level === 'HIGH'
      ? 'text-rose-700'
      : level === 'MEDIUM'
        ? 'text-amber-700'
        : 'text-emerald-700';

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${styles}`}>
      {level === 'HIGH' && <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-rose-600" />}
      {level === 'MEDIUM' && <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600" />}
      {level === 'LOW' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600" />}
      <span>{level} RISK</span>
      {score !== undefined && <span className="font-mono tabular-nums text-slate-600">({score}/100)</span>}
    </span>
  );
}

export function TxStatusLabel({ status }: { status: string }) {
  if (status === 'APPROVED') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
        Approved
      </span>
    );
  }
  if (status === 'BLOCKED') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 whitespace-nowrap">
        <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-rose-600" />
        Blocked
      </span>
    );
  }
  if (status === 'UNDER_REVIEW') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0 text-indigo-600" />
        Under Review
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap">
      <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
      Flagged
    </span>
  );
}

export function formatUsd(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatShortTime(ts: string): string {
  if (!ts) return '—';
  return ts.replace('T', ' ').slice(0, 19);
}
