import React, { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RefreshCw, Zap } from 'lucide-react';
import type { EngineSnapshot, FeatureKey, TrafficScenario } from '../types/fraud';

interface DriftMonitoringViewProps {
  snapshot: EngineSnapshot;
  onSetScenario: (scenario: TrafficScenario) => Promise<void>;
  onTriggerRetrain: (reason: string) => Promise<void>;
  retraining: boolean;
}

export const DriftMonitoringView: React.FC<DriftMonitoringViewProps> = ({
  snapshot,
  onSetScenario,
  onTriggerRetrain,
  retraining,
}) => {
  const [selectedFeature, setSelectedFeature] = useState<FeatureKey>(
    snapshot.featureDrifts[0]?.feature || 'amountLogZ'
  );

  const activeFeature =
    snapshot.featureDrifts.find((f) => f.feature === selectedFeature) || snapshot.featureDrifts[0];

  const histogramData = activeFeature
    ? activeFeature.baselineBins.map((baseVal, idx) => ({
        bucket: `B${idx + 1}`,
        baseline: Number((baseVal * 100).toFixed(1)),
        live: Number(((activeFeature.liveBins[idx] || 0) * 100).toFixed(1)),
      }))
    : [];

  const isDriftScenario = snapshot.streamConfig.scenario === 'concept_drift_shift';
  const maxKs = snapshot.featureDrifts.reduce((m, f) => Math.max(m, f.ksStatistic), 0);

  const statusTextClass = (status: 'NOMINAL' | 'WARNING' | 'CRITICAL') => {
    if (status === 'CRITICAL') return 'text-red-600 dark:text-red-400 font-semibold';
    if (status === 'WARNING') return 'text-amber-600 dark:text-amber-400 font-semibold';
    return 'text-emerald-600 dark:text-emerald-400 font-medium';
  };

  return (
    <div className="space-y-6">
      {/* Drift Summary Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 dark:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="bg-white dark:bg-slate-900 p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Max Feature PSI</div>
          <div className={`font-mono tabular-nums text-2xl font-semibold ${statusTextClass(snapshot.stats.driftStatus)}`}>
            {snapshot.stats.maxFeaturePsi.toFixed(3)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Status: <span className={statusTextClass(snapshot.stats.driftStatus)}>{snapshot.stats.driftStatus}</span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Prediction Score PSI</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-white">
            {snapshot.stats.scorePsi.toFixed(3)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Output risk score stability
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Max KS Statistic</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-white">
            {maxKs.toFixed(3)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Cumulative distribution distance
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Automated Retraining Gate</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-white">
            PSI &ge; {snapshot.policy.psiRetrainThreshold.toFixed(2)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Auto-Retrain: {snapshot.policy.autoRetrainEnabled ? 'Armed' : 'Manual only'}
          </div>
        </div>
      </section>

      {/* Drift Stress Test Toolbar */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-0.5">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Drift Detection &amp; Auto-Retraining Validation
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Inject a production covariate shift to watch PSI climb past {snapshot.policy.psiRetrainThreshold.toFixed(2)} and trigger automated retraining.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() =>
              void onSetScenario(isDriftScenario ? 'normal_production' : 'concept_drift_shift')
            }
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              isDriftScenario
                ? 'bg-amber-600 hover:bg-amber-500 text-white'
                : 'border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>{isDriftScenario ? 'Restore Baseline Traffic' : 'Simulate Concept Drift'}</span>
          </button>

          <button
            type="button"
            disabled={retraining}
            onClick={() =>
              void onTriggerRetrain(
                `Drift remediation retrain (Max PSI ${snapshot.stats.maxFeaturePsi.toFixed(3)})`
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${retraining ? 'animate-spin' : ''}`} />
            <span>{retraining ? 'Retraining...' : 'Retrain on Latest Window'}</span>
          </button>
        </div>
      </section>

      {/* Charts Row: PSI Timeline + Baseline vs Live Feature Histogram */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Population Stability Index (PSI) &amp; KS Timeline
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Dashed threshold line marks the automated retraining gate
            </p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={snapshot.driftTimeline} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="timestamp" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} domain={[0, 'auto']} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#1e293b',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <ReferenceLine
                  y={snapshot.policy.psiRetrainThreshold}
                  stroke="#dc2626"
                  strokeDasharray="4 4"
                  label={{ value: 'Retrain Gate', fill: '#dc2626', fontSize: 11, position: 'insideTopRight' }}
                />
                <Line
                  type="monotone"
                  dataKey="maxPsi"
                  name="Max Feature PSI"
                  stroke="#2563eb"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="scorePsi"
                  name="Score PSI"
                  stroke="#d97706"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="ksMax"
                  name="Max KS"
                  stroke="#0f766e"
                  strokeWidth={1.75}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Distribution Shift: {activeFeature?.label || 'Feature'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                PSI {activeFeature?.psi.toFixed(4)} · KS {activeFeature?.ksStatistic.toFixed(4)} ·
                Mean {activeFeature?.baselineMean} &rarr; {activeFeature?.liveMean}
              </p>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={histogramData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="bucket" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} unit="%" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#1e293b',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="baseline" name="Training Baseline (%)" fill="#94a3b8" radius={[3, 3, 0, 0]} />
                <Bar dataKey="live" name="Live Window (%)" fill="#2563eb" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* All 12 Features Drift Matrix */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Feature-Level Covariate Drift Matrix (12 Real-Time Features)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Click any feature row to compare its training baseline and live bucket distributions above
            </p>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            PSI &lt; 0.10 Nominal · 0.10–0.25 Warning · &ge; 0.25 Critical
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4">Feature</th>
                <th className="py-2.5 px-4 text-right">PSI</th>
                <th className="py-2.5 px-4 text-right">KS Statistic</th>
                <th className="py-2.5 px-4 text-right">Baseline Mean</th>
                <th className="py-2.5 px-4 text-right">Live Mean</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 w-48">PSI Magnitude</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {snapshot.featureDrifts.map((fd) => {
                const isSelected = activeFeature?.feature === fd.feature;
                const barPct = Math.min(100, (fd.psi / 0.5) * 100);
                return (
                  <tr
                    key={fd.feature}
                    onClick={() => setSelectedFeature(fd.feature)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-blue-50/70 dark:bg-blue-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{fd.label}</div>
                      <div className="font-mono text-[11px] text-slate-400">{fd.feature}</div>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {fd.psi.toFixed(4)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {fd.ksStatistic.toFixed(4)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {fd.baselineMean.toFixed(3)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {fd.liveMean.toFixed(3)}
                    </td>
                    <td className={`py-2.5 px-4 whitespace-nowrap ${statusTextClass(fd.status)}`}>
                      {fd.status}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden">
                        <div
                          className={`h-full rounded-sm ${
                            fd.status === 'CRITICAL'
                              ? 'bg-red-500'
                              : fd.status === 'WARNING'
                              ? 'bg-amber-500'
                              : 'bg-emerald-500'
                          }`}
                          style={{ width: `${Math.max(4, barPct)}%` }}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
