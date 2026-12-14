import { auth } from './firebase';
import type {
  EngineSnapshot,
  MlopsPolicyConfig,
  RegisteredModel,
  RetrainingRunRecord,
  RetrainTriggerType,
  ScoredTransaction,
  StreamConfig,
  TransactionInput,
  TriageStatus,
} from '../types/fraud';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Authentication required');
  }
  const idToken = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${idToken}`,
  };
}

async function apiRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = await getAuthHeaders();
  const res = await fetch(url, {
    ...options,
    headers: {
      ...headers,
      ...(options.headers || {}),
    },
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(errBody.error || `Request failed (${res.status})`);
  }
  return (await res.json()) as T;
}

export function fetchEngineSnapshot(): Promise<EngineSnapshot> {
  return apiRequest<EngineSnapshot>('/api/v1/state');
}

export function scorePaymentTransaction(payload: TransactionInput): Promise<ScoredTransaction> {
  return apiRequest<ScoredTransaction>('/api/v1/score', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function submitAnalystTriage(
  transactionId: string,
  triageStatus: TriageStatus,
  analystNotes: string
): Promise<ScoredTransaction> {
  return apiRequest<ScoredTransaction>('/api/v1/triage', {
    method: 'POST',
    body: JSON.stringify({ transactionId, triageStatus, analystNotes }),
  });
}

export function triggerRetrainingPipeline(
  triggerType: RetrainTriggerType,
  triggerReason: string
): Promise<{ run: RetrainingRunRecord; candidateModel: RegisteredModel }> {
  return apiRequest<{ run: RetrainingRunRecord; candidateModel: RegisteredModel }>('/api/v1/retrain', {
    method: 'POST',
    body: JSON.stringify({ triggerType, triggerReason }),
  });
}

export function promoteModelVersion(versionId: string): Promise<RegisteredModel> {
  return apiRequest<RegisteredModel>(`/api/v1/models/${encodeURIComponent(versionId)}/promote`, {
    method: 'POST',
  });
}

export function setChallengerVersion(versionId: string): Promise<RegisteredModel> {
  return apiRequest<RegisteredModel>(`/api/v1/models/${encodeURIComponent(versionId)}/challenger`, {
    method: 'POST',
  });
}

export function updateEnginePolicy(
  partial: Partial<MlopsPolicyConfig>
): Promise<MlopsPolicyConfig> {
  return apiRequest<MlopsPolicyConfig>('/api/v1/policy', {
    method: 'PATCH',
    body: JSON.stringify(partial),
  });
}

export function updateStreamConfiguration(
  partial: Partial<StreamConfig>
): Promise<StreamConfig> {
  return apiRequest<StreamConfig>('/api/v1/stream/config', {
    method: 'PATCH',
    body: JSON.stringify(partial),
  });
}
