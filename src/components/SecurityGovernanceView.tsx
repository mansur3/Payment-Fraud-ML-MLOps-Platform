import React, { useState } from 'react';
import { CheckCircle2, Copy, Check, Shield } from 'lucide-react';
import type { EngineSnapshot, FirestoreAuditLogDoc } from '../types/fraud';

interface SecurityGovernanceViewProps {
  snapshot: EngineSnapshot;
  auditLogs: FirestoreAuditLogDoc[];
  userEmail: string;
  userRole: string;
}

export const SecurityGovernanceView: React.FC<SecurityGovernanceViewProps> = ({
  snapshot,
  auditLogs,
  userEmail,
  userRole,
}) => {
  const [copied, setCopied] = useState(false);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://your-production-host';
  const curlSnippet = `curl -X POST "${origin}/api/v1/score" \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: \${FRAUD_INGEST_API_KEY}" \\
  -H "X-Signature-256: sha256=\${HMAC_SIGNATURE}" \\
  -d '{
    "amount": 1840.00,
    "currency": "USD",
    "merchantName": "BitVault Global Exchange",
    "merchantCategory": "Crypto_Exchange",
    "cardToken": "tok_4242_8819",
    "cardBin": "424242",
    "country": "RO",
    "billingCountry": "US",
    "geoDistanceKm": 4120,
    "txCount1h": 5,
    "spend24hRatio": 4.2,
    "deviceTrustScore": 0.18,
    "ipRiskScore": 0.84,
    "cardPresent": false,
    "avsCvvMatch": false,
    "localHour": 2,
    "accountAgeDays": 11
  }'`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(curlSnippet);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard denial in restricted iframe
    }
  };

  const { securityStatus } = snapshot;

  return (
    <div className="space-y-6">
      {/* Security Posture Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 dark:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="bg-white dark:bg-slate-900 p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>API Authentication</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="text-sm font-semibold text-slate-900 dark:text-white">
            RS256 Firebase JWT + API Key
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Cryptographic x509 signature verification on all operational routes.
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>PCI-DSS Data Boundary</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="text-sm font-semibold text-slate-900 dark:text-white">
            Tokenized Card Inputs Only
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Raw PANs rejected by strict Zod schema; only BIN + vault tokens processed.
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Gateway Ingestion Secrets</span>
            <Shield className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="text-sm font-semibold text-slate-900 dark:text-white">
            {securityStatus.apiKeyConfigured ? 'API Key Configured' : 'Set FRAUD_INGEST_API_KEY'}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            HMAC webhook check: {securityStatus.hmacWebhookConfigured ? 'Active' : 'Optional via env secret'}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Active Session RBAC</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
            {userRole.toUpperCase()} · {userEmail}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Rate limit: {securityStatus.rateLimitPerMin} req/min · Firestore rules deployed
          </p>
        </div>
      </section>

      {/* Production Scoring API Integration Guide */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Production Payment Gateway Integration (POST /api/v1/score)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Configure FRAUD_INGEST_API_KEY and WEBHOOK_SIGNING_SECRET in server environment secrets for
              timing-safe server-to-server scoring.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy cURL'}</span>
          </button>
        </div>

        <pre className="p-4 rounded-md bg-slate-950 text-slate-200 text-xs font-mono overflow-x-auto leading-relaxed">
          <code>{curlSnippet}</code>
        </pre>
      </section>

      {/* Immutable Firestore Audit Log */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Immutable Compliance &amp; Governance Audit Log
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Append-only Firestore collection (updates and deletes blocked at security rules layer)
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {auditLogs.length} recorded events
          </span>
        </div>

        {auditLogs.length === 0 ? (
          <div className="p-10 text-center space-y-1">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No governance events recorded in this session yet
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Triage an alert, trigger a model retrain, promote a model, or update a policy to append an
              immutable audit record.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400 font-medium">
                  <th className="py-2.5 px-4">Action</th>
                  <th className="py-2.5 px-3">Actor</th>
                  <th className="py-2.5 px-3">Target ID</th>
                  <th className="py-2.5 px-3">Severity</th>
                  <th className="py-2.5 px-4">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {auditLogs.map((log) => (
                  <tr key={log.logId}>
                    <td className="py-2.5 px-4 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {log.actorEmail}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {log.targetId}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={
                          log.severity === 'CRITICAL'
                            ? 'text-red-600 dark:text-red-400 font-semibold'
                            : log.severity === 'WARNING'
                            ? 'text-amber-600 dark:text-amber-400 font-semibold'
                            : 'text-slate-600 dark:text-slate-400'
                        }
                      >
                        {log.severity}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">{log.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
