import React, { useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Play, Pause, Send, ChevronRight, SlidersHorizontal } from 'lucide-react';
import type {
  EngineSnapshot,
  ScoredTransaction,
  TrafficScenario,
  TransactionInput,
} from '../types/fraud';

interface OverviewStreamViewProps {
  snapshot: EngineSnapshot;
  onUpdateStream: (partial: { running?: boolean; ratePerSecond?: number; scenario?: TrafficScenario }) => Promise<void>;
  onScoreManual: (payload: TransactionInput) => Promise<ScoredTransaction>;
  onSelectForTriage: (tx: ScoredTransaction) => void;
}

const SCENARIO_LABELS: Record<TrafficScenario, string> = {
  normal_production: 'Normal Production Baseline',
  card_testing_wave: 'Card Testing Bot Wave',
  account_takeover_ring: 'Account Takeover Ring',
  concept_drift_shift: 'Concept Drift Shift (High PSI)',
};

const DEFAULT_PAYLOAD: TransactionInput = {
  amount: 2840,
  currency: 'USD',
  merchantName: 'BitVault Global Exchange',
  merchantCategory: 'Crypto_Exchange',
  cardToken: 'tok_4242_8819',
  cardBin: '424242',
  country: 'RO',
  billingCountry: 'US',
  geoDistanceKm: 4820,
  txCount1h: 6,
  spend24hRatio: 4.8,
  deviceTrustScore: 0.14,
  ipRiskScore: 0.86,
  cardPresent: false,
  avsCvvMatch: false,
  localHour: 3,
  accountAgeDays: 9,
};

export const OverviewStreamView: React.FC<OverviewStreamViewProps> = ({
  snapshot,
  onUpdateStream,
  onScoreManual,
  onSelectForTriage,
}) => {
  const [showScorer, setShowScorer] = useState(false);
  const [form, setForm] = useState<TransactionInput>(DEFAULT_PAYLOAD);
  const [scoring, setScoring] = useState(false);
  const [lastManualResult, setLastManualResult] = useState<ScoredTransaction | null>(null);
  const [scoreError, setScoreError] = useState<string | null>(null);

  const champion = snapshot.models.find((m) => m.stage === 'champion') || snapshot.models[0];
  const { stats, streamConfig } = snapshot;

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setScoring(true);
    setScoreError(null);
    try {
      const res = await onScoreManual(form);
      setLastManualResult(res);
    } catch (err) {
      setScoreError(err instanceof Error ? err.message : 'Failed to score transaction');
    } finally {
      setScoring(false);
    }
  };

  const decisionColor = (decision: ScoredTransaction['decision']) => {
    if (decision === 'BLOCK') return 'text-red-600 dark:text-red-400 font-semibold';
    if (decision === 'REVIEW') return 'text-amber-600 dark:text-amber-400 font-semibold';
    return 'text-emerald-600 dark:text-emerald-400 font-medium';
  };

  const driftStatusColor =
    stats.driftStatus === 'CRITICAL'
      ? 'text-red-600 dark:text-red-400'
      : stats.driftStatus === 'WARNING'
      ? 'text-amber-600 dark:text-amber-400'
      : 'text-emerald-600 dark:text-emerald-400';

  return (
    <div className="space-y-6">
      {/* KPI Strip — Flat single-elevation hairline grid */}
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-px bg-slate-200 dark:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="bg-white dark:bg-slate-900 p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Transactions Scored</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-white">
            {stats.totalScored.toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {stats.currentTps} tx/s · {stats.approvedCount} approved
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Fraud Block Rate</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-white">
            {stats.fraudBlockRate.toFixed(2)}%
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {stats.blockedCount} blocked · {stats.reviewCount} review
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Inference Latency (P95)</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-white">
            {stats.p95LatencyMs.toFixed(2)} ms
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            P50 {stats.p50LatencyMs.toFixed(2)} ms · SLA &lt; 25 ms
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Champion PR-AUC</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-white">
            {champion ? champion.metrics.prAuc.toFixed(3) : '—'}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
            {champion ? `${champion.versionId} · ROC ${champion.metrics.rocAuc.toFixed(3)}` : '—'}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 space-y-1 col-span-2 lg:col-span-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Max Feature PSI</div>
          <div className={`font-mono tabular-nums text-2xl font-semibold ${driftStatusColor}`}>
            {stats.maxFeaturePsi.toFixed(3)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Status: <span className={`font-medium ${driftStatusColor}`}>{stats.driftStatus}</span> · Threshold{' '}
            <span className="font-mono tabular-nums">{snapshot.policy.psiRetrainThreshold.toFixed(2)}</span>
          </div>
        </div>
      </section>

      {/* Live Stream Control Bar */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void onUpdateStream({ running: !streamConfig.running })}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0"
          >
            {streamConfig.running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{streamConfig.running ? 'Pause Stream' : 'Resume Stream'}</span>
          </button>

          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <label htmlFor="traffic-scenario" className="font-medium whitespace-nowrap">
              Traffic Pattern
            </label>
            <select
              id="traffic-scenario"
              value={streamConfig.scenario}
              onChange={(e) =>
                void onUpdateStream({ scenario: e.target.value as TrafficScenario })
              }
              className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {(Object.keys(SCENARIO_LABELS) as TrafficScenario[]).map((key) => (
                <option key={key} value={key}>
                  {SCENARIO_LABELS[key]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <label htmlFor="stream-tps" className="font-medium whitespace-nowrap">
              Rate
            </label>
            <select
              id="stream-tps"
              value={streamConfig.ratePerSecond}
              onChange={(e) => void onUpdateStream({ ratePerSecond: Number(e.target.value) })}
              className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1.5 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {[1, 2, 4, 6].map((r) => (
                <option key={r} value={r}>
                  {r} tx/s
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowScorer((v) => !v)}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>{showScorer ? 'Hide Live Scorer' : 'Score Custom Transaction'}</span>
        </button>
      </section>

      {/* Interactive Real-Time Payment Payload Scorer */}
      {showScorer && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Interactive Real-Time Inference Tester
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Submit a tokenized payment payload to POST /api/v1/score and inspect live feature attribution.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setForm(DEFAULT_PAYLOAD)}
                className="text-xs text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
              >
                Load High-Risk Preset
              </button>
              <span className="text-slate-300 dark:text-slate-700">·</span>
              <button
                type="button"
                onClick={() =>
                  setForm({
                    ...DEFAULT_PAYLOAD,
                    amount: 64.5,
                    merchantName: 'Whole Foods Market',
                    merchantCategory: 'Groceries',
                    country: 'US',
                    billingCountry: 'US',
                    geoDistanceKm: 12,
                    txCount1h: 1,
                    spend24hRatio: 0.9,
                    deviceTrustScore: 0.94,
                    ipRiskScore: 0.05,
                    cardPresent: true,
                    avsCvvMatch: true,
                    localHour: 15,
                    accountAgeDays: 420,
                  })
                }
                className="text-xs text-slate-600 dark:text-slate-400 hover:underline whitespace-nowrap"
              >
                Load Legitimate Preset
              </button>
            </div>
          </div>

          <form onSubmit={handleManualSubmit} className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
            <label className="space-y-1 text-xs">
              <span className="text-slate-600 dark:text-slate-400">Amount (USD)</span>
              <input
                type="number"
                step="0.01"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono tabular-nums text-xs text-slate-900 dark:text-white"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-slate-600 dark:text-slate-400">Merchant Category</span>
              <select
                value={form.merchantCategory}
                onChange={(e) => setForm({ ...form, merchantCategory: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
              >
                <option value="Crypto_Exchange">Crypto Exchange</option>
                <option value="Digital_Gift_Cards">Digital Gift Cards</option>
                <option value="Wire_Remittance">Wire Remittance</option>
                <option value="Consumer_Electronics">Consumer Electronics</option>
                <option value="Airlines_Travel">Airlines &amp; Travel</option>
                <option value="Groceries">Groceries</option>
                <option value="Utilities">Utilities</option>
              </select>
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-slate-600 dark:text-slate-400">Geo Distance (km)</span>
              <input
                type="number"
                value={form.geoDistanceKm}
                onChange={(e) => setForm({ ...form, geoDistanceKm: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono tabular-nums text-xs text-slate-900 dark:text-white"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-slate-600 dark:text-slate-400">1h Velocity</span>
              <input
                type="number"
                value={form.txCount1h}
                onChange={(e) => setForm({ ...form, txCount1h: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono tabular-nums text-xs text-slate-900 dark:text-white"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-slate-600 dark:text-slate-400">IP Risk (0–1)</span>
              <input
                type="number"
                step="0.05"
                min="0"
                max="1"
                value={form.ipRiskScore}
                onChange={(e) => setForm({ ...form, ipRiskScore: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono tabular-nums text-xs text-slate-900 dark:text-white"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-slate-600 dark:text-slate-400">Device Trust (0–1)</span>
              <input
                type="number"
                step="0.05"
                min="0"
                max="1"
                value={form.deviceTrustScore}
                onChange={(e) => setForm({ ...form, deviceTrustScore: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono tabular-nums text-xs text-slate-900 dark:text-white"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-slate-600 dark:text-slate-400">Tx Country</span>
              <input
                type="text"
                maxLength={2}
                value={form.country}
                onChange={(e) => setForm({ ...form, country: e.target.value.toUpperCase() })}
                className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono text-xs text-slate-900 dark:text-white"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-slate-600 dark:text-slate-400">Billing Country</span>
              <input
                type="text"
                maxLength={2}
                value={form.billingCountry}
                onChange={(e) => setForm({ ...form, billingCountry: e.target.value.toUpperCase() })}
                className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono text-xs text-slate-900 dark:text-white"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-slate-600 dark:text-slate-400">Account Age (days)</span>
              <input
                type="number"
                value={form.accountAgeDays}
                onChange={(e) => setForm({ ...form, accountAgeDays: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono tabular-nums text-xs text-slate-900 dark:text-white"
              />
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 pt-5">
              <input
                type="checkbox"
                checked={form.cardPresent}
                onChange={(e) => setForm({ ...form, cardPresent: e.target.checked })}
                className="rounded border-slate-300"
              />
              <span>Card Present</span>
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 pt-5">
              <input
                type="checkbox"
                checked={form.avsCvvMatch}
                onChange={(e) => setForm({ ...form, avsCvvMatch: e.target.checked })}
                className="rounded border-slate-300"
              />
              <span>AVS / CVV Match</span>
            </label>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={scoring}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{scoring ? 'Scoring...' : 'Run Inference'}</span>
              </button>
            </div>
          </form>

          {scoreError && (
            <div className="text-xs text-red-600 dark:text-red-400">{scoreError}</div>
          )}

          {lastManualResult && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-mono text-slate-500 dark:text-slate-400">
                  {lastManualResult.transactionId}
                </span>
                <span>·</span>
                <span className={`font-mono tabular-nums ${decisionColor(lastManualResult.decision)}`}>
                  {lastManualResult.decision} ({(lastManualResult.riskScore * 100).toFixed(1)}%)
                </span>
                <span>·</span>
                <span className="text-slate-600 dark:text-slate-300">
                  {lastManualResult.topReason}
                </span>
                <span>·</span>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {lastManualResult.latencyMs} ms ({lastManualResult.modelVersionId})
                </span>
              </div>
              <button
                type="button"
                onClick={() => onSelectForTriage(lastManualResult)}
                className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 font-medium hover:underline"
              >
                <span>Inspect Attribution</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </section>
      )}

      {/* Telemetry Charts Row */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Flagged Fraud Rate &amp; Feature Drift (PSI)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Sliding production window across active scoring stream
              </p>
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Retrain gate: PSI {snapshot.policy.psiRetrainThreshold.toFixed(2)}
            </div>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={snapshot.driftTimeline} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="timestamp" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis yAxisId="left" tick={{ fontSize: 11, fill: '#64748b' }} unit="%" />
                <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11, fill: '#64748b' }} domain={[0, 0.6]} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#1e293b',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                />
                <Area
                  yAxisId="left"
                  type="monotone"
                  dataKey="fraudRate"
                  name="Flagged Rate (%)"
                  stroke="#dc2626"
                  fill="#dc2626"
                  fillOpacity={0.12}
                  strokeWidth={2}
                />
                <Area
                  yAxisId="right"
                  type="monotone"
                  dataKey="maxPsi"
                  name="Max Feature PSI"
                  stroke="#2563eb"
                  fill="#2563eb"
                  fillOpacity={0.12}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Inference Latency (P95 ms)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Real-time scoring response time including Champion/Challenger routing
              </p>
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Canary split: {snapshot.policy.canaryTrafficPercent}%
            </div>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={snapshot.driftTimeline} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="timestamp" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} unit="ms" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#1e293b',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="p95LatencyMs"
                  name="P95 Latency (ms)"
                  stroke="#0f766e"
                  fill="#0f766e"
                  fillOpacity={0.14}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* High-Density Real-Time Scored Transaction Ledger */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Real-Time Payment Scoring Stream
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Select any transaction row to open full SHAP feature attribution and triage controls
            </p>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Showing latest {Math.min(20, snapshot.recentTransactions.length)} events
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4">Transaction ID</th>
                <th className="py-2.5 px-4">Merchant &amp; Category</th>
                <th className="py-2.5 px-4 text-right">Amount</th>
                <th className="py-2.5 px-4">Geo / Card</th>
                <th className="py-2.5 px-4 text-right">Risk Score</th>
                <th className="py-2.5 px-4">Decision</th>
                <th className="py-2.5 px-4">Primary Signal</th>
                <th className="py-2.5 px-4 text-right">Model · Latency</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {snapshot.recentTransactions.slice(0, 20).map((tx) => (
                <tr
                  key={tx.transactionId}
                  onClick={() => onSelectForTriage(tx)}
                  className="hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer transition-colors"
                >
                  <td className="py-2.5 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {tx.transactionId.slice(0, 18)}
                  </td>
                  <td className="py-2.5 px-4">
                    <div className="font-medium text-slate-900 dark:text-slate-100">
                      {tx.merchantName}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {tx.merchantCategory.replace(/_/g, ' ')}
                    </div>
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    ${tx.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                    {tx.country}/{tx.billingCountry} · {tx.cardToken.slice(-4)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {(tx.riskScore * 100).toFixed(1)}%
                  </td>
                  <td className={`py-2.5 px-4 whitespace-nowrap ${decisionColor(tx.decision)}`}>
                    {tx.decision}
                  </td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300 max-w-xs truncate">
                    {tx.topReason}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {tx.routedTo === 'challenger' ? 'Canary' : 'Champ'} · {tx.latencyMs.toFixed(1)} ms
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
