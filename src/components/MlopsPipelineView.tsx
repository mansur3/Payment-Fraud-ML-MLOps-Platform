import React, { useEffect, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CheckCircle2, XCircle, RefreshCw, ArrowUpRight, Save } from 'lucide-react';
import type { EngineSnapshot, MlopsPolicyConfig } from '../types/fraud';

interface MlopsPipelineViewProps {
  snapshot: EngineSnapshot;
  onTriggerRetrain: (reason: string) => Promise<void>;
  onPromoteModel: (versionId: string) => Promise<void>;
  onSetChallenger: (versionId: string) => Promise<void>;
  onSavePolicy: (policy: MlopsPolicyConfig) => Promise<void>;
  retraining: boolean;
}

export const MlopsPipelineView: React.FC<MlopsPipelineViewProps> = ({
  snapshot,
  onTriggerRetrain,
  onPromoteModel,
  onSetChallenger,
  onSavePolicy,
  retraining,
}) => {
  const [policyDraft, setPolicyDraft] = useState<MlopsPolicyConfig>(snapshot.policy);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [policyStatus, setPolicyStatus] = useState<string | null>(null);
  const [busyModelId, setBusyModelId] = useState<string | null>(null);

  useEffect(() => {
    setPolicyDraft(snapshot.policy);
  }, [snapshot.policy]);

  const champion = snapshot.models.find((m) => m.stage === 'champion') || snapshot.models[0];
  const challenger = snapshot.models.find((m) => m.stage === 'challenger') || snapshot.models[1];
  const latestRun = snapshot.retrainingRuns[0] || null;

  // Build ROC curve comparison dataset
  const rocComparison = champion
    ? champion.metrics.rocCurve.map((pt, i) => ({
        fpr: pt.x,
        championTpr: pt.y,
        challengerTpr: challenger?.metrics.rocCurve[i]?.y ?? pt.y,
        baseline: pt.x,
      }))
    : [];

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPolicy(true);
    setPolicyStatus(null);
    try {
      await onSavePolicy(policyDraft);
      setPolicyStatus('Governance policy saved to engine and persisted to Firestore.');
    } catch (err) {
      setPolicyStatus(err instanceof Error ? err.message : 'Unable to save policy');
    } finally {
      setSavingPolicy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Latest Automated Retraining Pipeline DAG */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Continuous Training (CT) Pipeline Execution
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {latestRun
                ? `Run ${latestRun.runId} · Trigger: ${latestRun.triggerType} · Candidate: ${latestRun.candidateVersionId} · Duration: ${(latestRun.durationMs / 1000).toFixed(2)}s`
                : 'No pipeline runs recorded yet'}
            </p>
          </div>
          <button
            type="button"
            disabled={retraining}
            onClick={() =>
              void onTriggerRetrain('Manual MLOps continuous training run with verified analyst labels')
            }
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${retraining ? 'animate-spin' : ''}`} />
            <span>{retraining ? 'Running Pipeline...' : 'Run Retraining Pipeline'}</span>
          </button>
        </div>

        {latestRun && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {latestRun.stages.map((stage, idx) => (
              <div
                key={stage.name}
                className="p-3.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-col justify-between space-y-2"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      0{idx + 1}. {stage.durationMs}ms
                    </span>
                    {stage.status === 'PASSED' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                    )}
                  </div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                    {stage.name}
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  {stage.detail}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Model Registry Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Model Registry &amp; Champion / Challenger Routing
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Active canary traffic split: {snapshot.policy.canaryTrafficPercent}% routed to Challenger ·
              Verified feedback labels in corpus: {snapshot.stats.labeledFeedbackCount}
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4">Version &amp; Algorithm</th>
                <th className="py-2.5 px-3">Stage</th>
                <th className="py-2.5 px-3 text-right">PR-AUC</th>
                <th className="py-2.5 px-3 text-right">ROC-AUC</th>
                <th className="py-2.5 px-3 text-right">F1</th>
                <th className="py-2.5 px-3 text-right">FPR</th>
                <th className="py-2.5 px-3 text-right">Scored</th>
                <th className="py-2.5 px-4 text-right">Lifecycle Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {snapshot.models.map((m) => (
                <tr key={m.versionId} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-900 dark:text-slate-100">{m.name}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                      {m.versionId} · {m.trainingSamples.toLocaleString()} rows · {m.featureSetHash}
                    </div>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <span
                      className={
                        m.stage === 'champion'
                          ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                          : m.stage === 'challenger'
                          ? 'text-blue-600 dark:text-blue-400 font-semibold'
                          : 'text-slate-500 dark:text-slate-400'
                      }
                    >
                      {m.stage.charAt(0).toUpperCase() + m.stage.slice(1)}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                    {m.metrics.prAuc.toFixed(3)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {m.metrics.rocAuc.toFixed(3)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {m.metrics.f1Score.toFixed(3)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {(m.metrics.falsePositiveRate * 100).toFixed(2)}%
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {m.scoredCount.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    {m.stage === 'champion' ? (
                      <span className="text-xs text-slate-400 dark:text-slate-500">Active Production</span>
                    ) : (
                      <div className="inline-flex items-center gap-3">
                        {m.stage !== 'challenger' && (
                          <button
                            type="button"
                            disabled={busyModelId === m.versionId}
                            onClick={async () => {
                              setBusyModelId(m.versionId);
                              try {
                                await onSetChallenger(m.versionId);
                              } finally {
                                setBusyModelId(null);
                              }
                            }}
                            className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                          >
                            Set Canary
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyModelId === m.versionId}
                          onClick={async () => {
                            setBusyModelId(m.versionId);
                            try {
                              await onPromoteModel(m.versionId);
                            } finally {
                              setBusyModelId(null);
                            }
                          }}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                        >
                          <span>{m.stage === 'archived' ? 'Rollback' : 'Promote'}</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bottom Split: Champion vs Challenger ROC Curve + Governance Policy Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Champion vs. Challenger ROC Validation Curve
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {champion?.versionId} (AUC {champion?.metrics.rocAuc.toFixed(3)}) vs.{' '}
              {challenger?.versionId || 'None'} (AUC {challenger?.metrics.rocAuc.toFixed(3) ?? '—'})
            </p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={rocComparison} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="fpr" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} domain={[0, 1]} />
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
                <Line
                  type="monotone"
                  dataKey="championTpr"
                  name={`Champion (${champion?.versionId})`}
                  stroke="#16a34a"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="challengerTpr"
                  name={`Challenger (${challenger?.versionId || 'RC'})`}
                  stroke="#2563eb"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  type="linear"
                  dataKey="baseline"
                  name="Random Baseline"
                  stroke="#94a3b8"
                  strokeDasharray="4 4"
                  strokeWidth={1}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
          <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              MLOps Governance &amp; Auto-Retraining Policy
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Thresholds apply live to production scoring, drift alerts, and deployment gates
            </p>
          </div>

          <form onSubmit={handleSavePolicy} className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-slate-600 dark:text-slate-400">Review Threshold</span>
                <input
                  type="number"
                  step="0.02"
                  min="0.05"
                  max="0.90"
                  value={policyDraft.reviewThreshold}
                  onChange={(e) =>
                    setPolicyDraft({ ...policyDraft, reviewThreshold: Number(e.target.value) })
                  }
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono tabular-nums text-slate-900 dark:text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600 dark:text-slate-400">Block Threshold</span>
                <input
                  type="number"
                  step="0.02"
                  min="0.15"
                  max="0.99"
                  value={policyDraft.blockThreshold}
                  onChange={(e) =>
                    setPolicyDraft({ ...policyDraft, blockThreshold: Number(e.target.value) })
                  }
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono tabular-nums text-slate-900 dark:text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600 dark:text-slate-400">PSI Retrain Gate</span>
                <input
                  type="number"
                  step="0.05"
                  min="0.05"
                  max="1.0"
                  value={policyDraft.psiRetrainThreshold}
                  onChange={(e) =>
                    setPolicyDraft({ ...policyDraft, psiRetrainThreshold: Number(e.target.value) })
                  }
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono tabular-nums text-slate-900 dark:text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600 dark:text-slate-400">Canary Split (%)</span>
                <input
                  type="number"
                  step="5"
                  min="0"
                  max="50"
                  value={policyDraft.canaryTrafficPercent}
                  onChange={(e) =>
                    setPolicyDraft({ ...policyDraft, canaryTrafficPercent: Number(e.target.value) })
                  }
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono tabular-nums text-slate-900 dark:text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600 dark:text-slate-400">Min PR-AUC Gate</span>
                <input
                  type="number"
                  step="0.02"
                  min="0.50"
                  max="0.99"
                  value={policyDraft.minPrAucGate}
                  onChange={(e) =>
                    setPolicyDraft({ ...policyDraft, minPrAucGate: Number(e.target.value) })
                  }
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono tabular-nums text-slate-900 dark:text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600 dark:text-slate-400">Max FPR Cap</span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max="0.25"
                  value={policyDraft.maxFprGate}
                  onChange={(e) =>
                    setPolicyDraft({ ...policyDraft, maxFprGate: Number(e.target.value) })
                  }
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono tabular-nums text-slate-900 dark:text-white"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-6 text-xs text-slate-700 dark:text-slate-300">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={policyDraft.autoRetrainEnabled}
                  onChange={(e) =>
                    setPolicyDraft({ ...policyDraft, autoRetrainEnabled: e.target.checked })
                  }
                  className="rounded border-slate-300"
                />
                <span>Enable Auto-Retraining on PSI Breach</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={policyDraft.autoPromoteEnabled}
                  onChange={(e) =>
                    setPolicyDraft({ ...policyDraft, autoPromoteEnabled: e.target.checked })
                  }
                  className="rounded border-slate-300"
                />
                <span>Auto-Promote Candidate When Quality Gate Passes</span>
              </label>
            </div>

            <div className="flex items-center justify-between gap-4 pt-2">
              <div className="text-xs text-blue-700 dark:text-blue-400">
                {policyStatus || ''}
              </div>
              <button
                type="submit"
                disabled={savingPolicy}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingPolicy ? 'Saving...' : 'Save Policy'}</span>
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Retraining Run History */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Retraining Run History
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400 font-medium">
                <th className="py-2.5 px-4">Run ID</th>
                <th className="py-2.5 px-3">Trigger</th>
                <th className="py-2.5 px-3">Candidate</th>
                <th className="py-2.5 px-3 text-right">PSI at Trigger</th>
                <th className="py-2.5 px-3 text-right">PR-AUC &Delta;</th>
                <th className="py-2.5 px-3">Outcome</th>
                <th className="py-2.5 px-4">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {snapshot.retrainingRuns.map((r) => (
                <tr key={r.runId}>
                  <td className="py-2.5 px-4 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {r.runId}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                    {r.triggerType.replace('_', ' ')}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {r.candidateVersionId}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {r.psiAtTrigger.toFixed(3)}
                  </td>
                  <td
                    className={`py-2.5 px-3 text-right font-mono tabular-nums font-medium ${
                      r.prAucDelta >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {r.prAucDelta >= 0 ? '+' : ''}
                    {r.prAucDelta.toFixed(4)}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span
                      className={
                        r.status === 'SUCCEEDED'
                          ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                          : 'text-red-600 dark:text-red-400 font-semibold'
                      }
                    >
                      {r.promoted ? 'Promoted' : r.status.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400 max-w-md truncate">
                    {r.triggerReason}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
