import React, { useMemo, useState } from 'react';
import { Search, ShieldAlert, CheckCircle2, AlertTriangle } from 'lucide-react';
import type {
  FirestoreAlertDoc,
  ScoredTransaction,
  TriageStatus,
} from '../types/fraud';

interface AlertsTriageViewProps {
  transactions: ScoredTransaction[];
  savedAlerts: FirestoreAlertDoc[];
  selectedTx: ScoredTransaction | null;
  onSelectTx: (tx: ScoredTransaction) => void;
  onSubmitTriage: (
    tx: ScoredTransaction,
    status: TriageStatus,
    notes: string
  ) => Promise<void>;
}

type FilterMode = 'ALL_FLAGGED' | 'OPEN' | 'BLOCK' | 'CONFIRMED_FRAUD' | 'FALSE_POSITIVE';

export const AlertsTriageView: React.FC<AlertsTriageViewProps> = ({
  transactions,
  savedAlerts,
  selectedTx,
  onSelectTx,
  onSubmitTriage,
}) => {
  const [filter, setFilter] = useState<FilterMode>('ALL_FLAGGED');
  const [search, setSearch] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  // Merge Firestore persisted triage status onto live transactions
  const savedByTxId = useMemo(() => {
    const map = new Map<string, FirestoreAlertDoc>();
    for (const a of savedAlerts) {
      map.set(a.transactionId, a);
    }
    return map;
  }, [savedAlerts]);

  const enrichedTransactions = useMemo(() => {
    return transactions.map((tx) => {
      const saved = savedByTxId.get(tx.transactionId);
      if (!saved) return tx;
      return {
        ...tx,
        triageStatus: saved.triageStatus,
        analystNotes: saved.analystNotes,
        triagedBy: saved.triagedBy,
      };
    });
  }, [transactions, savedByTxId]);

  const flaggedQueue = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedTransactions.filter((tx) => {
      const isFlagged = tx.decision !== 'APPROVE' || tx.triageStatus !== 'OPEN';
      if (!isFlagged && tx.transactionId !== selectedTx?.transactionId) return false;

      if (filter === 'OPEN' && tx.triageStatus !== 'OPEN' && tx.triageStatus !== 'ESCALATED') {
        return false;
      }
      if (filter === 'BLOCK' && tx.decision !== 'BLOCK') return false;
      if (filter === 'CONFIRMED_FRAUD' && tx.triageStatus !== 'CONFIRMED_FRAUD') return false;
      if (filter === 'FALSE_POSITIVE' && tx.triageStatus !== 'FALSE_POSITIVE') return false;

      if (q) {
        const hay = `${tx.transactionId} ${tx.merchantName} ${tx.merchantCategory} ${tx.cardToken} ${tx.topReason}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [enrichedTransactions, filter, search, selectedTx]);

  const activeTx = useMemo(() => {
    if (selectedTx) {
      return enrichedTransactions.find((t) => t.transactionId === selectedTx.transactionId) || selectedTx;
    }
    return flaggedQueue[0] || enrichedTransactions[0] || null;
  }, [selectedTx, enrichedTransactions, flaggedQueue]);

  const handleTriage = async (status: TriageStatus) => {
    if (!activeTx) return;
    setSaving(true);
    setFeedbackMsg(null);
    try {
      await onSubmitTriage(activeTx, status, notes || activeTx.analystNotes || '');
      setNotes('');
      setFeedbackMsg(
        `Saved ${status.replace('_', ' ')} to Firestore and queued ground-truth label for retraining.`
      );
    } catch (err) {
      setFeedbackMsg(err instanceof Error ? err.message : 'Failed to save triage decision');
    } finally {
      setSaving(false);
    }
  };

  const maxAbsContrib = activeTx
    ? Math.max(0.25, ...activeTx.contributions.map((c) => Math.abs(c.contribution)))
    : 1;

  return (
    <div className="space-y-6">
      {/* Toolbar: Search + Interactive Segmented Filter Controls */}
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg">
          {(
            [
              ['ALL_FLAGGED', 'All Flagged'],
              ['OPEN', 'Open Queue'],
              ['BLOCK', 'Blocked'],
              ['CONFIRMED_FRAUD', 'Confirmed Fraud'],
              ['FALSE_POSITIVE', 'False Positive'],
            ] as [FilterMode, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === key
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tx ID, merchant, card..."
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </section>

      {/* Split Workspace: Alert Queue + SHAP Attribution & Analyst Triage Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Flagged Alerts Table */}
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Alert Triage Queue
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {flaggedQueue.length} active · {savedAlerts.length} persisted in Firestore
            </span>
          </div>

          {flaggedQueue.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No transactions match this filter
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Switch to All Flagged or trigger a simulated attack wave in the Overview tab.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[640px] overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-2.5 px-4">Merchant / ID</th>
                    <th className="py-2.5 px-3 text-right">Amount</th>
                    <th className="py-2.5 px-3 text-right">Score</th>
                    <th className="py-2.5 px-3">Decision</th>
                    <th className="py-2.5 px-3">Triage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                  {flaggedQueue.map((tx) => {
                    const isSelected = activeTx?.transactionId === tx.transactionId;
                    return (
                      <tr
                        key={tx.transactionId}
                        onClick={() => {
                          onSelectTx(tx);
                          setFeedbackMsg(null);
                        }}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-blue-50/70 dark:bg-blue-950/30'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <td className="py-2.5 px-4">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {tx.merchantName}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {tx.transactionId.slice(0, 16)} · {tx.country}/{tx.billingCountry}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          ${tx.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                          {(tx.riskScore * 100).toFixed(1)}%
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={
                              tx.decision === 'BLOCK'
                                ? 'text-red-600 dark:text-red-400 font-semibold'
                                : tx.decision === 'REVIEW'
                                ? 'text-amber-600 dark:text-amber-400 font-semibold'
                                : 'text-emerald-600 dark:text-emerald-400 font-medium'
                            }
                          >
                            {tx.decision}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                          {tx.triageStatus.replace('_', ' ')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Right: Feature Attribution Inspector + Analyst Triage Controls */}
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5">
          {!activeTx ? (
            <div className="py-16 text-center text-xs text-slate-500 dark:text-slate-400">
              Select a transaction to inspect model attribution and submit analyst triage.
            </div>
          ) : (
            <>
              <div className="space-y-1 border-b border-slate-200 dark:border-slate-800 pb-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                      {activeTx.merchantName}
                    </h3>
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                      {activeTx.transactionId} · {activeTx.cardToken}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono tabular-nums text-xl font-bold text-slate-900 dark:text-white">
                      {(activeTx.riskScore * 100).toFixed(1)}%
                    </div>
                    <div
                      className={`text-xs font-semibold ${
                        activeTx.decision === 'BLOCK'
                          ? 'text-red-600 dark:text-red-400'
                          : activeTx.decision === 'REVIEW'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {activeTx.decision} · {activeTx.triageStatus.replace('_', ' ')}
                    </div>
                  </div>
                </div>

                <div className="pt-2 grid grid-cols-3 gap-3 text-xs">
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Supervised Prob</div>
                    <div className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {(activeTx.supervisedScore * 100).toFixed(1)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Anomaly Outlier</div>
                    <div className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {(activeTx.anomalyScore * 100).toFixed(1)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Challenger Shadow</div>
                    <div className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {activeTx.challengerScore !== null
                        ? `${(activeTx.challengerScore * 100).toFixed(1)}%`
                        : '—'}
                    </div>
                  </div>
                </div>
              </div>

              {/* SHAP-style Additive Feature Contributions */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Additive Feature Attribution (Log-Odds Impact)
                  </h4>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Red = increases risk · Green = lowers risk
                  </span>
                </div>

                <div className="space-y-2">
                  {activeTx.contributions.slice(0, 7).map((c) => {
                    const widthPct = Math.min(100, (Math.abs(c.contribution) / maxAbsContrib) * 100);
                    const isPositive = c.contribution >= 0;
                    return (
                      <div key={c.feature} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-700 dark:text-slate-300 truncate pr-2">
                            {c.label}{' '}
                            <span className="text-slate-400 dark:text-slate-500 font-mono">
                              ({c.rawValue})
                            </span>
                          </span>
                          <span
                            className={`font-mono tabular-nums font-medium shrink-0 ${
                              isPositive
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {isPositive ? '+' : ''}
                            {c.contribution.toFixed(3)}
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden">
                          <div
                            className={`h-full rounded-sm ${
                              isPositive ? 'bg-red-500' : 'bg-emerald-500'
                            }`}
                            style={{ width: `${Math.max(4, widthPct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Persistent Analyst Triage Form */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <label className="block space-y-1 text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    Analyst Investigation Notes (Persisted to Firestore)
                  </span>
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={
                      activeTx.analystNotes ||
                      'Document issuer verification, cardholder call outcome, or BIN ring link...'
                    }
                    className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </label>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleTriage('CONFIRMED_FRAUD')}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-500 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap"
                  >
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    <span>Confirm Fraud</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleTriage('FALSE_POSITIVE')}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Legitimate</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleTriage('ESCALATED')}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-amber-100 dark:bg-amber-900/50 hover:bg-amber-200 dark:hover:bg-amber-900/80 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>Escalate</span>
                  </button>
                </div>

                {feedbackMsg && (
                  <p className="text-xs text-blue-700 dark:text-blue-400">{feedbackMsg}</p>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
};
