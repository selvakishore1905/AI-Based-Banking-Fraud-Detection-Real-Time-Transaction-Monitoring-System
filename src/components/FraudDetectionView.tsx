import { useEffect, useState } from 'react';
import { Info } from 'lucide-react';
import { apiRequest } from '../api.ts';
import type { FeatureContribution, ModelMetrics } from '../types.ts';
import { formatShortTime, formatUsd, RiskLevelLabel, TxStatusLabel } from './StatusText.tsx';

interface PredictionRow {
  id: number;
  transaction_id: number;
  rule_score: number;
  ml_probability: number;
  combined_risk_score: number;
  risk_level: 'LOW' | 'MEDIUM' | 'HIGH';
  triggered_rules_json: string;
  feature_contributions_json: string;
  model_version: string;
  disclaimer_note: string;
  created_at: string;
  reference_code: string;
  amount: number;
  tx_type: string;
  tx_status: string;
  location_city: string;
  location_country: string;
  device_id: string;
  merchant_or_channel: string;
  customer_name: string;
  account_number: string;
}

const FEATURE_COLORS = ['#4f46e5', '#0d9488', '#d97706', '#e11d48', '#7c3aed', '#0284c7'];

export function FraudDetectionView({ token, liveTick }: { token: string; liveTick: number }) {
  const [predictions, setPredictions] = useState<PredictionRow[]>([]);
  const [metrics, setMetrics] = useState<ModelMetrics | null>(null);
  const [selected, setSelected] = useState<PredictionRow | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<{ predictions: PredictionRow[]; metrics: ModelMetrics }>('/api/fraud/results', { token })
      .then((res) => {
        setPredictions(res.predictions);
        setMetrics(res.metrics);
        if (!selected && res.predictions.length > 0) {
          setSelected(res.predictions[0]);
        }
      })
      .finally(() => setLoading(false));
  }, [token, liveTick]);

  if (loading && !metrics) {
    return <div className="h-64 bg-white border border-indigo-100 rounded-xl animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-slate-900">AI/ML & Rule-Based Fraud Detection Results</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Ensemble Isolation Forest anomaly probabilities combined with configurable banking rules
        </p>
      </div>

      <div className="bg-gradient-to-r from-indigo-950 via-blue-900 to-indigo-900 text-slate-100 rounded-xl p-4 flex items-start gap-3 text-xs">
        <Info className="w-4 h-4 text-cyan-300 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-semibold text-white">Model Prediction vs. Confirmed Fraud Distinction</div>
          <p className="text-indigo-100 leading-relaxed">
            Risk scores (0–100) and Isolation Forest probabilities indicate statistical deviation from synthetic
            baseline distributions. A high risk score flags an event for analyst investigation and does not by itself
            constitute confirmed fraud.
          </p>
        </div>
      </div>

      {metrics && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-indigo-100 rounded-xl p-5 space-y-4">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900">{metrics.modelName}</h3>
              <p className="text-xs text-indigo-600 font-mono">
                {metrics.modelVersion} · {metrics.treeCount} trees · {metrics.trainingSamples} synthetic training samples
              </p>
            </div>

            <div className="grid grid-cols-4 gap-2 py-3 border-y border-slate-100 text-center">
              <div className="bg-indigo-50 rounded-lg py-2">
                <div className="font-mono tabular-nums text-base font-bold text-indigo-700">
                  {(metrics.accuracy * 100).toFixed(1)}%
                </div>
                <div className="text-[11px] text-indigo-700/80">Accuracy</div>
              </div>
              <div className="bg-teal-50 rounded-lg py-2">
                <div className="font-mono tabular-nums text-base font-bold text-teal-700">
                  {(metrics.precision * 100).toFixed(1)}%
                </div>
                <div className="text-[11px] text-teal-700/80">Precision</div>
              </div>
              <div className="bg-violet-50 rounded-lg py-2">
                <div className="font-mono tabular-nums text-base font-bold text-violet-700">
                  {(metrics.recall * 100).toFixed(1)}%
                </div>
                <div className="text-[11px] text-violet-700/80">Recall</div>
              </div>
              <div className="bg-blue-50 rounded-lg py-2">
                <div className="font-mono tabular-nums text-base font-bold text-blue-700">
                  {(metrics.f1Score * 100).toFixed(1)}%
                </div>
                <div className="text-[11px] text-blue-700/80">F1 Score</div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-900">
                Synthetic Validation Confusion Matrix (n={metrics.validationSamples})
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg">
                  <div className="text-emerald-700 font-medium">True Negatives (Normal)</div>
                  <div className="font-mono tabular-nums text-base font-bold text-emerald-900">
                    {metrics.confusionMatrix.tn}
                  </div>
                </div>
                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg">
                  <div className="text-amber-700 font-medium">False Positives</div>
                  <div className="font-mono tabular-nums text-base font-bold text-amber-900">
                    {metrics.confusionMatrix.fp}
                  </div>
                </div>
                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg">
                  <div className="text-rose-700 font-medium">False Negatives</div>
                  <div className="font-mono tabular-nums text-base font-bold text-rose-900">
                    {metrics.confusionMatrix.fn}
                  </div>
                </div>
                <div className="p-2.5 bg-indigo-50 border border-indigo-200 rounded-lg">
                  <div className="text-indigo-700 font-medium">True Positives (Anomaly)</div>
                  <div className="font-mono tabular-nums text-base font-bold text-indigo-900">
                    {metrics.confusionMatrix.tp}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-indigo-100 rounded-xl p-5 space-y-4">
            <h3 className="font-display text-sm font-semibold text-slate-900">Feature Engineering & Model Limitations</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {metrics.features.map((f, idx) => (
                <div key={f.name} className="p-3 bg-indigo-50/40 border border-indigo-100 rounded-lg">
                  <div className="font-semibold" style={{ color: FEATURE_COLORS[idx % FEATURE_COLORS.length] }}>
                    {f.name}
                  </div>
                  <p className="text-slate-600 mt-1 leading-relaxed">{f.description}</p>
                </div>
              ))}
            </div>
            <div className="pt-2 border-t border-slate-100">
              <div className="text-xs font-semibold text-slate-900 mb-1.5">Documented Limitations</div>
              <ul className="space-y-1 text-xs text-slate-600 list-disc pl-4">
                {metrics.limitations.map((lim, i) => (
                  <li key={i}>{lim}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white border border-indigo-100 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-indigo-100 bg-indigo-50/40 flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-slate-900">Scored Transactions (Highest Risk First)</h3>
            <span className="text-xs text-indigo-700 font-mono tabular-nums">{predictions.length} records</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-2.5 px-4 font-medium">Transaction</th>
                  <th className="py-2.5 px-4 font-medium text-right">Amount</th>
                  <th className="py-2.5 px-4 font-medium text-right">Rule Score</th>
                  <th className="py-2.5 px-4 font-medium text-right">ML Prob.</th>
                  <th className="py-2.5 px-4 font-medium">Risk Level</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {predictions.map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => setSelected(p)}
                    className={`cursor-pointer ${
                      selected?.id === p.id ? 'bg-indigo-50' : 'hover:bg-indigo-50/30'
                    }`}
                  >
                    <td className="py-2.5 px-4">
                      <div className="font-mono font-medium text-slate-900">{p.reference_code}</div>
                      <div className="text-slate-500">
                        {p.customer_name} · {p.location_city}, {p.location_country}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatUsd(p.amount)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-indigo-700 font-medium">
                      {p.rule_score}/100
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-violet-700 font-medium">
                      {(p.ml_probability * 100).toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-4">
                      <RiskLevelLabel level={p.risk_level} score={p.combined_risk_score} />
                    </td>
                    <td className="py-2.5 px-4">
                      <TxStatusLabel status={p.tx_status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-indigo-100 rounded-xl p-5 space-y-4">
          <h3 className="font-display text-sm font-semibold text-slate-900">Explainability Breakdown</h3>
          {selected ? (
            <div className="space-y-4 text-xs">
              <div className="pb-3 border-b border-slate-100">
                <div className="font-mono font-semibold text-indigo-700">{selected.reference_code}</div>
                <div className="text-slate-600 mt-0.5">
                  {selected.customer_name} · {formatUsd(selected.amount)} · {formatShortTime(selected.created_at)}
                </div>
              </div>

              <div>
                <div className="font-semibold text-slate-800 mb-1.5">Triggered Rules</div>
                <div className="text-slate-700 bg-amber-50/60 border border-amber-200 rounded-lg p-2.5 font-mono">
                  {(() => {
                    try {
                      const arr = JSON.parse(selected.triggered_rules_json) as string[];
                      return arr.length > 0 ? arr.join(', ') : 'None';
                    } catch {
                      return 'None';
                    }
                  })()}
                </div>
              </div>

              <div>
                <div className="font-semibold text-slate-800 mb-1.5">Feature Attribution</div>
                <div className="space-y-2.5">
                  {(() => {
                    try {
                      const feats = JSON.parse(selected.feature_contributions_json) as FeatureContribution[];
                      return feats.map((f, idx) => (
                        <div key={idx} className="space-y-1">
                          <div className="flex justify-between text-slate-700">
                            <span>{f.feature}</span>
                            <span className="font-mono tabular-nums font-semibold">
                              +{(f.contribution * 100).toFixed(0)}%
                            </span>
                          </div>
                          <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.min(100, f.contribution * 220)}%`,
                                backgroundColor: FEATURE_COLORS[idx % FEATURE_COLORS.length],
                              }}
                            />
                          </div>
                        </div>
                      ));
                    } catch {
                      return null;
                    }
                  })()}
                </div>
              </div>
            </div>
          ) : (
            <div className="text-xs text-slate-500">Select a prediction row to inspect feature contributions.</div>
          )}
        </div>
      </div>
    </div>
  );
}
