import React from 'react';
import { ShieldCheck, Activity, GitBranch, Lock, ArrowRight } from 'lucide-react';

interface AuthGateProps {
  onSignIn: () => Promise<void>;
  signingIn: boolean;
  error: string | null;
}

export const AuthGate: React.FC<AuthGateProps> = ({ onSignIn, signingIn, error }) => {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/80">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
            Veridian Risk
          </span>
          <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
            Payment Fraud ML &amp; MLOps Platform
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="max-w-5xl w-full grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-between space-y-8">
            <div className="space-y-4">
              <p className="text-xs font-medium tracking-wide text-blue-700 dark:text-blue-400">
                Production Fraud Intelligence
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight [text-wrap:balance]">
                Real-time payment fraud detection with automated MLOps governance
              </h1>
              <p className="text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
                Score payment streams in milliseconds using an explainable machine learning ensemble,
                detect covariate and score drift with PSI and KS telemetry, and trigger automated
                champion-challenger retraining with verified analyst feedback.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t border-slate-200 dark:border-slate-800">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Activity className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>Sub-5ms Ensemble Scoring</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  12 real-time behavioral, velocity, device, and geo features with per-transaction additive
                  attribution.
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <GitBranch className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>Automated Continuous Training</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  PSI drift triggers, PR-AUC and FPR quality gates, canary routing, and instant model rollback.
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>Analyst Feedback Loop</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Triage alerts in Firestore to feed verified fraud and false-positive labels into retraining.
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Lock className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>Zero-Trust Production Controls</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Cryptographic JWT verification, tokenized card identifiers, RBAC rules, and immutable audit logs.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 flex flex-col justify-between space-y-6">
            <div className="space-y-2">
              <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
                Operator Sign-In
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Authenticate with your verified Google workspace account to access live scoring streams,
                triage queues, and model deployment controls.
              </p>
            </div>

            <div className="space-y-4">
              {error && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
                >
                  {error}
                </div>
              )}

              <button
                type="button"
                onClick={() => void onSignIn()}
                disabled={signingIn}
                className="w-full flex items-center justify-center gap-2.5 px-4 py-3 text-sm font-semibold text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
              >
                <span>{signingIn ? 'Verifying credentials...' : 'Sign in with Google'}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 space-y-1">
              <p>Protected by server-side RS256 token verification and Firestore RBAC rules.</p>
              <p>All model promotions and triage decisions are recorded in an immutable audit log.</p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
