export type DecisionType = 'APPROVE' | 'REVIEW' | 'BLOCK';
export type TriageStatus = 'OPEN' | 'ESCALATED' | 'CONFIRMED_FRAUD' | 'FALSE_POSITIVE';
export type ModelStage = 'champion' | 'challenger' | 'staging' | 'archived';
export type RetrainTriggerType = 'DRIFT_THRESHOLD' | 'SCHEDULED' | 'MANUAL' | 'FEEDBACK_VOLUME';
export type RetrainStatus = 'RUNNING' | 'SUCCEEDED' | 'REJECTED_BY_GATE' | 'FAILED';
export type TrafficScenario =
  | 'normal_production'
  | 'card_testing_wave'
  | 'account_takeover_ring'
  | 'concept_drift_shift';

export interface FeatureVector {
  amountLogZ: number;
  velocity1h: number;
  velocity24hRatio: number;
  geoVelocityRisk: number;
  deviceNovelty: number;
  ipRiskScore: number;
  mccRiskScore: number;
  cardNotPresent: number;
  avsCvvFailure: number;
  circadianDeviation: number;
  accountAgeRisk: number;
  binCountryMismatch: number;
}

export type FeatureKey = keyof FeatureVector;

export interface FeatureContribution {
  feature: FeatureKey;
  label: string;
  rawValue: string;
  normalizedValue: number;
  contribution: number; // log-odds contribution
}

export interface TransactionInput {
  transactionId?: string;
  amount: number;
  currency: string;
  merchantName: string;
  merchantCategory: string;
  cardToken: string;
  cardBin: string;
  country: string;
  billingCountry: string;
  geoDistanceKm: number;
  txCount1h: number;
  spend24hRatio: number;
  deviceTrustScore: number;
  ipRiskScore: number;
  cardPresent: boolean;
  avsCvvMatch: boolean;
  localHour: number;
  accountAgeDays: number;
}

export interface ScoredTransaction {
  transactionId: string;
  timestamp: string;
  amount: number;
  currency: string;
  merchantName: string;
  merchantCategory: string;
  cardToken: string;
  cardBin: string;
  country: string;
  billingCountry: string;
  geoDistanceKm: number;
  txCount1h: number;
  deviceTrustScore: number;
  ipRiskScore: number;
  cardPresent: boolean;
  avsCvvMatch: boolean;
  accountAgeDays: number;
  features: FeatureVector;
  riskScore: number;
  supervisedScore: number;
  anomalyScore: number;
  challengerScore: number | null;
  decision: DecisionType;
  modelVersionId: string;
  routedTo: 'champion' | 'challenger';
  latencyMs: number;
  topReason: string;
  contributions: FeatureContribution[];
  triageStatus: TriageStatus;
  analystNotes?: string;
  triagedBy?: string;
  groundTruthLabel?: 0 | 1 | null;
}

export interface CurvePoint {
  x: number;
  y: number;
}

export interface ModelMetrics {
  rocAuc: number;
  prAuc: number;
  f1Score: number;
  precision: number;
  recall: number;
  falsePositiveRate: number;
  rocCurve: CurvePoint[];
  prCurve: CurvePoint[];
}

export interface RegisteredModel {
  versionId: string;
  name: string;
  algorithm: string;
  stage: ModelStage;
  createdAt: string;
  trainingSamples: number;
  featureSetHash: string;
  weights: Record<FeatureKey, number>;
  bias: number;
  metrics: ModelMetrics;
  scoredCount: number;
  avgLatencyMs: number;
}

export interface FeatureDriftMetric {
  feature: FeatureKey;
  label: string;
  psi: number;
  ksStatistic: number;
  baselineMean: number;
  liveMean: number;
  status: 'NOMINAL' | 'WARNING' | 'CRITICAL';
  baselineBins: number[];
  liveBins: number[];
}

export interface DriftTimelinePoint {
  timestamp: string;
  maxPsi: number;
  scorePsi: number;
  ksMax: number;
  fraudRate: number;
  p95LatencyMs: number;
  tps: number;
}

export interface PipelineStageResult {
  name: string;
  status: 'PASSED' | 'FAILED' | 'SKIPPED';
  durationMs: number;
  detail: string;
}

export interface RetrainingRunRecord {
  runId: string;
  triggerType: RetrainTriggerType;
  triggerReason: string;
  status: RetrainStatus;
  startedAt: string;
  completedAt: string;
  durationMs: number;
  candidateVersionId: string;
  psiAtTrigger: number;
  prAucBefore: number;
  prAucAfter: number;
  prAucDelta: number;
  fprAfter: number;
  promoted: boolean;
  stages: PipelineStageResult[];
}

export interface MlopsPolicyConfig {
  reviewThreshold: number;
  blockThreshold: number;
  psiRetrainThreshold: number;
  canaryTrafficPercent: number;
  minPrAucGate: number;
  maxFprGate: number;
  autoRetrainEnabled: boolean;
  autoPromoteEnabled: boolean;
}

export interface StreamConfig {
  running: boolean;
  ratePerSecond: number;
  scenario: TrafficScenario;
}

export interface EngineSnapshot {
  stats: {
    totalScored: number;
    approvedCount: number;
    reviewCount: number;
    blockedCount: number;
    fraudBlockRate: number;
    p50LatencyMs: number;
    p95LatencyMs: number;
    currentTps: number;
    labeledFeedbackCount: number;
    maxFeaturePsi: number;
    scorePsi: number;
    driftStatus: 'NOMINAL' | 'WARNING' | 'CRITICAL';
  };
  streamConfig: StreamConfig;
  policy: MlopsPolicyConfig;
  models: RegisteredModel[];
  recentTransactions: ScoredTransaction[];
  featureDrifts: FeatureDriftMetric[];
  driftTimeline: DriftTimelinePoint[];
  retrainingRuns: RetrainingRunRecord[];
  securityStatus: {
    firebaseJwtVerification: boolean;
    apiKeyConfigured: boolean;
    hmacWebhookConfigured: boolean;
    pciTokenizationEnforced: boolean;
    rateLimitPerMin: number;
  };
}

export interface FirestoreAlertDoc {
  alertId: string;
  ownerId: string;
  transactionId: string;
  amount: number;
  currency: string;
  merchantName: string;
  merchantCategory: string;
  cardToken: string;
  country: string;
  riskScore: number;
  decision: DecisionType;
  triageStatus: TriageStatus;
  modelVersionId: string;
  topReason: string;
  analystNotes: string;
  triagedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FirestoreAuditLogDoc {
  logId: string;
  ownerId: string;
  actorEmail: string;
  action: string;
  targetId: string;
  summary: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  createdAt?: unknown;
}
