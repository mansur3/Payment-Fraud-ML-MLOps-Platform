import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';
import type {
  FirestoreAlertDoc,
  FirestoreAuditLogDoc,
  MlopsPolicyConfig,
  RegisteredModel,
  RetrainingRunRecord,
  ScoredTransaction,
  TriageStatus,
} from '../types/fraud';

function sanitizeId(raw: string, maxLen = 128): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : `id_${Date.now()}`;
}

function clampString(val: string, maxLen: number, fallback = ''): string {
  const trimmed = (val ?? fallback).trim();
  return trimmed.slice(0, maxLen);
}

export async function ensureUserProfile(user: User): Promise<{ role: string }> {
  const uid = sanitizeId(user.uid, 128);
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return { role: typeof data.role === 'string' ? data.role : 'analyst' };
    }
    const isAdminEmail =
      user.emailVerified && user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
    const role = isAdminEmail ? 'admin' : 'analyst';
    await setDoc(ref, {
      uid,
      displayName: clampString(user.displayName || user.email || 'Analyst', 100, 'Analyst'),
      email: clampString(user.email || 'user@veridian.local', 200),
      role,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { role };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveTriageAlertToFirestore(
  user: User,
  tx: ScoredTransaction,
  triageStatus: TriageStatus,
  analystNotes: string
): Promise<void> {
  const uid = sanitizeId(user.uid, 128);
  const alertId = sanitizeId(`al_${tx.transactionId}`, 128);
  const path = `fraud_alerts/${alertId}`;
  const ref = doc(db, 'fraud_alerts', alertId);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        triageStatus,
        analystNotes: clampString(analystNotes, 500),
        triagedBy: clampString(user.email || uid, 128),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        alertId,
        ownerId: uid,
        transactionId: sanitizeId(tx.transactionId, 128),
        amount: Math.max(0, Math.min(10_000_000, Number(tx.amount) || 0)),
        currency: /^[A-Z]{3}$/.test(tx.currency) ? tx.currency : 'USD',
        merchantName: clampString(tx.merchantName, 120, 'Unknown Merchant'),
        merchantCategory: clampString(tx.merchantCategory, 64, 'General'),
        cardToken: clampString(tx.cardToken, 64, 'tok_masked'),
        country: clampString(tx.country, 3, 'US'),
        riskScore: Math.max(0, Math.min(1, Number(tx.riskScore) || 0)),
        decision: tx.decision,
        triageStatus,
        modelVersionId: sanitizeId(tx.modelVersionId, 64),
        topReason: clampString(tx.topReason, 200, 'Model threshold exceeded'),
        analystNotes: clampString(analystNotes, 500),
        triagedBy: clampString(user.email || uid, 128),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadSavedAlerts(uid: string): Promise<FirestoreAlertDoc[]> {
  const path = 'fraud_alerts';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', sanitizeId(uid, 128)),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as FirestoreAlertDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveModelVersionToFirestore(
  user: User,
  model: RegisteredModel
): Promise<void> {
  const uid = sanitizeId(user.uid, 128);
  const versionId = sanitizeId(model.versionId, 64);
  const path = `model_versions/${versionId}`;
  const ref = doc(db, 'model_versions', versionId);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        stage: model.stage,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        versionId,
        ownerId: uid,
        name: clampString(model.name, 100, versionId),
        algorithm: clampString(model.algorithm, 80, 'Weighted SGD'),
        stage: model.stage,
        rocAuc: Math.max(0, Math.min(1, model.metrics.rocAuc)),
        prAuc: Math.max(0, Math.min(1, model.metrics.prAuc)),
        f1Score: Math.max(0, Math.min(1, model.metrics.f1Score)),
        precision: Math.max(0, Math.min(1, model.metrics.precision)),
        recall: Math.max(0, Math.min(1, model.metrics.recall)),
        falsePositiveRate: Math.max(0, Math.min(1, model.metrics.falsePositiveRate)),
        trainingSamples: Math.max(0, Math.min(100_000_000, model.trainingSamples)),
        featureSetHash: sanitizeId(model.featureSetHash, 64),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveRetrainingRunToFirestore(
  user: User,
  run: RetrainingRunRecord
): Promise<void> {
  const uid = sanitizeId(user.uid, 128);
  const runId = sanitizeId(run.runId, 64);
  const path = `retraining_runs/${runId}`;
  const ref = doc(db, 'retraining_runs', runId);

  try {
    await setDoc(ref, {
      runId,
      ownerId: uid,
      triggerReason: clampString(run.triggerReason, 200, 'Manual retraining'),
      triggerType: run.triggerType,
      status: run.status,
      candidateVersionId: sanitizeId(run.candidateVersionId, 64),
      psiAtTrigger: Math.max(0, Math.min(10, run.psiAtTrigger)),
      prAucDelta: Math.max(-1, Math.min(1, run.prAucDelta)),
      durationMs: Math.max(0, Math.min(86_400_000, run.durationMs)),
      promoted: Boolean(run.promoted),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function savePolicyToFirestore(
  user: User,
  policy: MlopsPolicyConfig
): Promise<void> {
  const uid = sanitizeId(user.uid, 128);
  const policyId = sanitizeId(`policy_${uid}`, 128);
  const path = `mlops_policies/${policyId}`;
  const ref = doc(db, 'mlops_policies', policyId);

  try {
    const snap = await getDoc(ref);
    const payload = {
      reviewThreshold: Math.max(0.05, Math.min(0.95, policy.reviewThreshold)),
      blockThreshold: Math.max(policy.reviewThreshold + 0.02, Math.min(0.99, policy.blockThreshold)),
      psiRetrainThreshold: Math.max(0.05, Math.min(1.0, policy.psiRetrainThreshold)),
      canaryTrafficPercent: Math.max(0, Math.min(50, Math.round(policy.canaryTrafficPercent))),
      minPrAucGate: Math.max(0.5, Math.min(0.99, policy.minPrAucGate)),
      maxFprGate: Math.max(0.001, Math.min(0.25, policy.maxFprGate)),
      autoRetrainEnabled: Boolean(policy.autoRetrainEnabled),
      autoPromoteEnabled: Boolean(policy.autoPromoteEnabled),
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadPolicyFromFirestore(uid: string): Promise<MlopsPolicyConfig | null> {
  const policyId = sanitizeId(`policy_${sanitizeId(uid, 128)}`, 128);
  const path = `mlops_policies/${policyId}`;
  try {
    const snap = await getDoc(doc(db, 'mlops_policies', policyId));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      reviewThreshold: Number(d.reviewThreshold),
      blockThreshold: Number(d.blockThreshold),
      psiRetrainThreshold: Number(d.psiRetrainThreshold),
      canaryTrafficPercent: Number(d.canaryTrafficPercent),
      minPrAucGate: Number(d.minPrAucGate),
      maxFprGate: Number(d.maxFprGate),
      autoRetrainEnabled: Boolean(d.autoRetrainEnabled),
      autoPromoteEnabled: Boolean(d.autoPromoteEnabled),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function appendAuditLog(
  user: User,
  action: string,
  targetId: string,
  summary: string,
  severity: 'INFO' | 'WARNING' | 'CRITICAL' = 'INFO'
): Promise<FirestoreAuditLogDoc> {
  const uid = sanitizeId(user.uid, 128);
  const logId = sanitizeId(`log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, 128);
  const path = `audit_logs/${logId}`;
  const docPayload: FirestoreAuditLogDoc = {
    logId,
    ownerId: uid,
    actorEmail: clampString(user.email || 'user@veridian.local', 200),
    action: clampString(action, 80, 'ACTION'),
    targetId: sanitizeId(targetId, 128),
    summary: clampString(summary, 300, 'Governance event recorded'),
    severity,
  };

  try {
    await setDoc(doc(db, 'audit_logs', logId), {
      ...docPayload,
      createdAt: serverTimestamp(),
    });
    return docPayload;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadAuditLogs(uid: string): Promise<FirestoreAuditLogDoc[]> {
  const path = 'audit_logs';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', sanitizeId(uid, 128)),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as FirestoreAuditLogDoc).reverse();
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
