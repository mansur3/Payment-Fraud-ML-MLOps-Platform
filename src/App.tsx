import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  Activity,
  AlertOctagon,
  GitBranch,
  LineChart,
  ShieldCheck,
  Sun,
  Moon,
  LogOut,
  RefreshCw,
  Menu,
  X,
} from 'lucide-react';
import { auth, googleProvider } from './lib/firebase';
import {
  appendAuditLog,
  ensureUserProfile,
  loadAuditLogs,
  loadPolicyFromFirestore,
  loadSavedAlerts,
  saveModelVersionToFirestore,
  savePolicyToFirestore,
  saveRetrainingRunToFirestore,
  saveTriageAlertToFirestore,
} from './lib/firestoreRepo';
import {
  fetchEngineSnapshot,
  promoteModelVersion,
  scorePaymentTransaction,
  setChallengerVersion,
  submitAnalystTriage,
  triggerRetrainingPipeline,
  updateEnginePolicy,
  updateStreamConfiguration,
} from './lib/apiClient';
import type {
  EngineSnapshot,
  FirestoreAlertDoc,
  FirestoreAuditLogDoc,
  MlopsPolicyConfig,
  ScoredTransaction,
  TrafficScenario,
  TransactionInput,
  TriageStatus,
} from './types/fraud';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { OverviewStreamView } from './components/OverviewStreamView';
import { AlertsTriageView } from './components/AlertsTriageView';
import { DriftMonitoringView } from './components/DriftMonitoringView';
import { MlopsPipelineView } from './components/MlopsPipelineView';
import { SecurityGovernanceView } from './components/SecurityGovernanceView';

type TabKey = 'overview' | 'alerts' | 'drift' | 'mlops' | 'security';

const NAV_ITEMS: { key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'overview', label: 'Overview & Stream', icon: Activity },
  { key: 'alerts', label: 'Alerts & Triage', icon: AlertOctagon },
  { key: 'drift', label: 'Model Drift', icon: LineChart },
  { key: 'mlops', label: 'MLOps & Retraining', icon: GitBranch },
  { key: 'security', label: 'Security & API', icon: ShieldCheck },
];

function RiskConsoleApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [userRole, setUserRole] = useState<string>('analyst');

  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('veridian_theme') === 'dark';
  });

  const [snapshot, setSnapshot] = useState<EngineSnapshot | null>(null);
  const [loadingEngine, setLoadingEngine] = useState(false);
  const [engineError, setEngineError] = useState<string | null>(null);
  const [retraining, setRetraining] = useState(false);

  const [savedAlerts, setSavedAlerts] = useState<FirestoreAlertDoc[]>([]);
  const [auditLogs, setAuditLogs] = useState<FirestoreAuditLogDoc[]>([]);
  const [selectedTx, setSelectedTx] = useState<ScoredTransaction | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      localStorage.setItem('veridian_theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('veridian_theme', 'light');
    }
  }, [darkMode]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const refreshSnapshot = useCallback(async () => {
    try {
      const data = await fetchEngineSnapshot();
      setSnapshot(data);
      setEngineError(null);
    } catch (err) {
      setEngineError(err instanceof Error ? err.message : 'Unable to reach scoring engine');
    }
  }, []);

  // Bootstrap Firestore profile, persisted policy, alerts, and audit logs on verified sign-in
  useEffect(() => {
    if (!authReady || !user) {
      setSnapshot(null);
      return;
    }

    let cancelled = false;
    setLoadingEngine(true);

    const init = async () => {
      try {
        const profile = await ensureUserProfile(user);
        if (!cancelled) setUserRole(profile.role);

        const [persistedPolicy, alerts, logs] = await Promise.all([
          loadPolicyFromFirestore(user.uid),
          loadSavedAlerts(user.uid),
          loadAuditLogs(user.uid),
        ]);

        if (persistedPolicy) {
          await updateEnginePolicy(persistedPolicy);
        }

        if (!cancelled) {
          setSavedAlerts(alerts);
          setAuditLogs(logs);
        }

        await refreshSnapshot();
      } catch (err) {
        if (!cancelled) {
          setEngineError(err instanceof Error ? err.message : 'Initialization failed');
        }
      } finally {
        if (!cancelled) setLoadingEngine(false);
      }
    };

    void init();

    const interval = setInterval(() => {
      void refreshSnapshot();
    }, 2000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [authReady, user, refreshSnapshot]);

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in failed');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setSnapshot(null);
    setSavedAlerts([]);
    setAuditLogs([]);
  };

  const recordAudit = async (
    action: string,
    targetId: string,
    summary: string,
    severity: 'INFO' | 'WARNING' | 'CRITICAL' = 'INFO'
  ) => {
    if (!user) return;
    const entry = await appendAuditLog(user, action, targetId, summary, severity);
    setAuditLogs((prev) => [entry, ...prev].slice(0, 40));
  };

  const handleUpdateStream = async (partial: {
    running?: boolean;
    ratePerSecond?: number;
    scenario?: TrafficScenario;
  }) => {
    await updateStreamConfiguration(partial);
    await refreshSnapshot();
  };

  const handleScoreManual = async (payload: TransactionInput): Promise<ScoredTransaction> => {
    const res = await scorePaymentTransaction(payload);
    await refreshSnapshot();
    return res;
  };

  const handleSubmitTriage = async (
    tx: ScoredTransaction,
    status: TriageStatus,
    notes: string
  ) => {
    if (!user) return;
    await submitAnalystTriage(tx.transactionId, status, notes);
    await saveTriageAlertToFirestore(user, tx, status, notes);
    await recordAudit(
      'ALERT_TRIAGED',
      tx.transactionId,
      `Marked ${tx.merchantName} ($${tx.amount.toFixed(2)}) as ${status}`,
      status === 'CONFIRMED_FRAUD' ? 'WARNING' : 'INFO'
    );
    const updatedAlerts = await loadSavedAlerts(user.uid);
    setSavedAlerts(updatedAlerts);
    await refreshSnapshot();
  };

  const handleTriggerRetrain = async (reason: string) => {
    if (!user) return;
    setRetraining(true);
    try {
      const { run, candidateModel } = await triggerRetrainingPipeline('MANUAL', reason);
      await Promise.all([
        saveRetrainingRunToFirestore(user, run),
        saveModelVersionToFirestore(user, candidateModel),
      ]);
      await recordAudit(
        'PIPELINE_RETRAIN',
        run.runId,
        `Trained ${candidateModel.versionId} (PR-AUC ${candidateModel.metrics.prAuc.toFixed(3)}, promoted=${run.promoted})`,
        run.status === 'SUCCEEDED' ? 'INFO' : 'WARNING'
      );
      await refreshSnapshot();
    } finally {
      setRetraining(false);
    }
  };

  const handlePromoteModel = async (versionId: string) => {
    if (!user) return;
    const promoted = await promoteModelVersion(versionId);
    await saveModelVersionToFirestore(user, promoted);
    await recordAudit(
      'MODEL_PROMOTED',
      versionId,
      `Promoted ${promoted.name} (${versionId}) to active Champion`,
      'WARNING'
    );
    await refreshSnapshot();
  };

  const handleSetChallenger = async (versionId: string) => {
    if (!user) return;
    const updated = await setChallengerVersion(versionId);
    await saveModelVersionToFirestore(user, updated);
    await recordAudit(
      'CANARY_ASSIGNED',
      versionId,
      `Assigned ${updated.name} (${versionId}) as Canary Challenger`,
      'INFO'
    );
    await refreshSnapshot();
  };

  const handleSavePolicy = async (policy: MlopsPolicyConfig) => {
    if (!user) return;
    const updated = await updateEnginePolicy(policy);
    await savePolicyToFirestore(user, updated);
    await recordAudit(
      'POLICY_UPDATED',
      `policy_${user.uid.slice(0, 12)}`,
      `Review=${updated.reviewThreshold}, Block=${updated.blockThreshold}, PSI Gate=${updated.psiRetrainThreshold}, AutoRetrain=${updated.autoRetrainEnabled}`,
      'WARNING'
    );
    await refreshSnapshot();
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] flex items-center justify-center">
        <div className="text-xs text-slate-500 dark:text-slate-400">
          Initializing security context...
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthGate onSignIn={handleSignIn} signingIn={signingIn} error={authError} />;
  }

  const currentNav = NAV_ITEMS.find((n) => n.key === activeTab) || NAV_ITEMS[0];
  const openAlertsCount =
    snapshot?.recentTransactions.filter(
      (t) => t.decision !== 'APPROVE' && t.triageStatus === 'OPEN'
    ).length ?? 0;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar (256px) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
        <div className="h-14 px-5 flex items-center border-b border-slate-200 dark:border-slate-800">
          <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
            Veridian Risk
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`w-full flex items-center justify-between px-3 py-2.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-blue-600 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-900 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.key === 'alerts' && openAlertsCount > 0 && (
                  <span
                    className={`font-mono tabular-nums text-[11px] ${
                      active ? 'text-white/90' : 'text-red-600 dark:text-red-400 font-semibold'
                    }`}
                  >
                    {openAlertsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="space-y-0.5">
            <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
              {user.displayName || user.email}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {userRole} · {user.email}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900 transition-colors whitespace-nowrap"
            >
              {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{darkMode ? 'Light' : 'Dark'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900 transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-white dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800 flex flex-col z-10">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <span className="font-display text-base font-bold text-slate-900 dark:text-white">
                Veridian Risk
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.key);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-xs font-medium rounded-md ${
                      active
                        ? 'bg-slate-900 text-white dark:bg-blue-600'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                className="flex-1 px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-800"
              >
                {darkMode ? 'Light Mode' : 'Dark Mode'}
              </button>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="flex-1 px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-800"
              >
                Sign out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Contextual Top Bar */}
        <header className="h-14 px-4 sm:px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 dark:text-slate-300"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-sm truncate">
              <span className="text-slate-500 dark:text-slate-400 hidden sm:inline">
                Veridian Risk
              </span>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>
              <h1 className="font-display font-semibold text-slate-900 dark:text-white truncate">
                {currentNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              disabled={retraining || !snapshot}
              onClick={() =>
                void handleTriggerRetrain('Manual retraining triggered from top console bar')
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${retraining ? 'animate-spin' : ''}`} />
              <span>{retraining ? 'Retraining...' : 'Trigger Retrain'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {engineError && (
            <div
              role="alert"
              className="mb-5 p-3.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-4"
            >
              <span>{engineError}</span>
              <button
                type="button"
                onClick={() => void refreshSnapshot()}
                className="font-semibold underline whitespace-nowrap"
              >
                Retry
              </button>
            </div>
          )}

          {loadingEngine && !snapshot ? (
            <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 animate-pulse">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-24 rounded-lg bg-slate-200/70 dark:bg-slate-800/70"
                />
              ))}
            </div>
          ) : snapshot ? (
            <>
              {activeTab === 'overview' && (
                <OverviewStreamView
                  snapshot={snapshot}
                  onUpdateStream={handleUpdateStream}
                  onScoreManual={handleScoreManual}
                  onSelectForTriage={(tx) => {
                    setSelectedTx(tx);
                    setActiveTab('alerts');
                  }}
                />
              )}

              {activeTab === 'alerts' && (
                <AlertsTriageView
                  transactions={snapshot.recentTransactions}
                  savedAlerts={savedAlerts}
                  selectedTx={selectedTx}
                  onSelectTx={setSelectedTx}
                  onSubmitTriage={handleSubmitTriage}
                />
              )}

              {activeTab === 'drift' && (
                <DriftMonitoringView
                  snapshot={snapshot}
                  onSetScenario={(scenario) => handleUpdateStream({ scenario })}
                  onTriggerRetrain={handleTriggerRetrain}
                  retraining={retraining}
                />
              )}

              {activeTab === 'mlops' && (
                <MlopsPipelineView
                  snapshot={snapshot}
                  onTriggerRetrain={handleTriggerRetrain}
                  onPromoteModel={handlePromoteModel}
                  onSetChallenger={handleSetChallenger}
                  onSavePolicy={handleSavePolicy}
                  retraining={retraining}
                />
              )}

              {activeTab === 'security' && (
                <SecurityGovernanceView
                  snapshot={snapshot}
                  auditLogs={auditLogs}
                  userEmail={user.email || ''}
                  userRole={userRole}
                />
              )}
            </>
          ) : null}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <RiskConsoleApp />
    </ErrorBoundary>
  );
}
